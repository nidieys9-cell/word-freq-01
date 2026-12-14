# Build log

Competition: Fastest Top-10 Word Frequency Sprint in Node
(`u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636`).
Hidden cases are 0.8–4 MB, 1.5 s per case including Node startup; lowest
total CPU wins. The practice file (1.37 MB) has 209,644 words, 20,001 distinct,
average word length 5.3, max length 12, Zipf-like frequencies (top word
21,959 occurrences), whitespace = space/tab/CR/LF, plus a planted frequent
word `constructor`.

Timing note: this machine is CPU-throttled/shared, so absolute wall times are
inflated and noisy (bare `node -e 1` ≈ 110 ms wall). Relative comparisons
within a run are what matter. In-process numbers exclude Node startup and file
I/O; spawn numbers (`bench.mjs`, median of 9 after 2 warmups) include both.

## Round 1 — straightforward correct version

`readFileSync(..., 'utf8')` + `split(/\s+/)` + `Map` counting + full sort of
all distinct entries, slice top 10.

Correctness: `node test.mjs` — 79/79 pass (4 kit examples byte-exact vs
reference, 15 boundary cases, 60 seeded fuzz cases vs a naive reference).

Spawn benchmark (median wall, incl. startup):

| dataset | median |
|---|---|
| practice 1.37 MB | 262.4 ms |
| synth 0.8 MB, vocab 20k | 202.3 ms |
| synth 4 MB, vocab 20k | 377.8 ms |
| synth 4 MB, vocab 100 | 323.4 ms |
| synth 4 MB, vocab 200k | 585.2 ms |

## Exploration — counting strategies (in-process, median)

Variants run back-to-back on the same buffers (30 iters for ≤1.37 MB,
15 for 4 MB):

| strategy | practice | 0.8 MB v20k | 4 MB v20k | 4 MB v100 | 4 MB v200k |
|---|---|---|---|---|---|
| split + Map (round 1 core) | 69.7 | 39.6 | 155.9 | 86.1 | 357.0 |
| Buffer scan + string slice + Map | 71.2 | 42.4 | 156.0 | 102.1 | 354.1 |
| Buffer scan + string slice + null-proto object | 77.2 | 49.8 | 163.0 | 105.6 | 412.7 |
| Buffer scan + base-32 numeric key + Map | 40.0 | 29.7 | 91.7 | 45.6 | 278.6 |
| custom open-addressing table, FNV-1a hash, cap 64k | 27.4 | 20.2 | 47.5 | 24.0 | 208.8 |
| custom table, h=h*31+c (imul), cap 64k | 26.8 | 20.1 | 46.9 | 23.6 | 205.1 |
| custom table, h=h*33^c, cap 64k | 27.7 | 20.2 | 47.7 | 24.1 | 203.8 |
| custom table, h=h*31+c (float mul), cap 64k | 27.1 | 20.9 | 46.7 | 23.8 | 200.8 |
| custom table h*31, cap 16k (grows) | 28.2 | 21.3 | 48.7 | 23.4 | 204.0 |
| custom table h*31, cap 32k (grows) | 27.6 | 20.3 | 47.5 | 23.4 | 198.2 |
| custom table h*31, cap 128k | 27.4 | 20.9 | 48.6 | 23.8 | 208.1 |

(ms; all variants verified to produce identical output on every dataset.)

Takeaways:
- Avoiding per-word string allocation is the big win: custom hash table over
  the raw Buffer (store start/length/count, compare bytes on probe hits)
  is ~2.6x the naive version on practice, ~3.3x at 4 MB.
- Hash flavour barely matters; `h = imul(h,31) + c` with a final xor-shift/
  multiply mix is as good as any and safe for long words (float `h*31`
  overflows to Infinity on very long words, so not used).
- Initial capacity 64k suits the expected distinct counts (~20k); smaller
  starts pay a rehash, 128k wastes cache. Table doubles when load > 1/2.
- These variants still built a string for every distinct word and fully
  sorted them for the top 10 — round 2 removes that too.

## Round 2 — custom hash table + threshold top-10 selection

`main.ts` rewritten around the winning strategy, plus two refinements the
exploration variants did not have:

- Top-10 by count threshold instead of materialising/sorting every distinct
  word: one pass finds the 10th-largest count, a second collects slots above
  it and slots tied at it; ties at the boundary are resolved with a bounded
  max-heap keeping the lexicographically smallest `need` words (byte-wise
  compare in the Buffer). Strings are created only for the final ≤10 words.
  This also handles the pathological all-counts-equal case (e.g. 200k
  distinct words seen once) without sorting all of them.
- Initial capacity scales with input size (1k, doubling while `cap*16 < n`,
  capped at 64k) so tiny inputs do not zero a 1 MB table; the table still
  doubles at load > 1/2, so correctness never depends on the guess.
- Output directory is only created on `ENOENT` (no `mkdir` syscall on the
  normal path).

Correctness: `node test.mjs` — 79/79 pass again (examples byte-exact,
boundary + fuzz vs naive reference, incl. tie-across-top-10-boundary and
5,000-char word cases).

Spawn benchmark (median wall, incl. startup, same method as round 1):

| dataset | round 1 | round 2 |
|---|---|---|
| practice 1.37 MB | 262.4 ms | 187.3 ms |
| synth 0.8 MB, vocab 20k | 202.3 ms | 184.9 ms |
| synth 4 MB, vocab 20k | 377.8 ms | 212.3 ms |
| synth 4 MB, vocab 100 | 323.4 ms | 206.9 ms |
| synth 4 MB, vocab 200k | 585.2 ms | 275.4 ms |

(Wall times include ~110 ms of throttled Node startup on this machine, which
compresses the ratios; in-process the counting core went 69.7 → ~27 ms on
practice before the threshold-selection saving.)

## Round 3 — packed base-32 key (exact identity, no byte compare on hits)

Idea: pack each word into a base-32 number (digits 1..26 for a..z) during the
scan. For words up to 10 chars the key is an exact integer < 2^50 and
uniquely identifies the word (no zero digit, so length is implicit), so a
table hit needs only `keys[idx] === key && lens[idx] === len` — no byte-by-
byte comparison, which round 2 paid on every repeat occurrence. Longer words
keep a deterministic prefix key and are disambiguated by byte comparison.

In-process medians (round-robin timing, same buffers; ms):

| variant | practice | 0.8 MB v20k | 4 MB v20k | 4 MB v100 | 4 MB v200k | 4 MB longwords |
|---|---|---|---|---|---|---|
| round 2 (h*31 table + byte compare) | 14.4 | 7.9 | 36.3 | 27.5 | 64.9 | — |
| packed key, first-10 only (counter) | 12.1 | 6.9 | 29.5 | 24.0 | 67.2 | 25.9 |
| packed key, pack-while-key<2^50, 1-imul hash, Uint8 view, cached byte | 11.7 | 6.9 | 29.2 | 23.3 | 66.0 | 26.5 |
| two 32-bit fingerprints, no compare (probabilistic, rejected) | 11.4 | 5.9 | 23.4 | 19.4 | 55.1 | — |

Other things measured and rejected: interleaved table layout (no consistent
gain), float/shift hash updates (wash), two-phase scan-then-hash (slower),
cap 32k/128k (worse), grow-at-70% (wash), pointer-bounded first-10 packing
(faster on long words, ~7% slower on practice-like short words).

Important correctness trap found by the long-word dataset: packing without a
cap makes the key a huge float whose low 32 bits are all zero, so every long
word hashes to the same bucket (190–2,900 ms on 4 MB longwords vs ~26 ms
capped). The shipped version stops packing once `key >= 2^50`, which keeps
≤10-char keys exact and long-word keys well distributed. The dual-fingerprint
variant is faster still but only probabilistically correct; not shipped.

Correctness: `node test.mjs` — 82/82 pass (added long-word same-prefix,
300-char-prefix, and 10/11/12-char boundary cases).

Spawn benchmark, median of 15 (wall, incl. startup; this machine's throttled
Node startup is a ~160 ms floor, so these mostly show the floor — in-process
core time on practice is ~11.7 ms vs round 1's ~69.7 ms):

| dataset | median | min |
|---|---|---|
| practice 1.37 MB | 203.1 ms | 170.4 ms |
| synth 0.8 MB, vocab 20k | 197.2 ms | 165.3 ms |
| synth 4 MB, vocab 20k | 211.6 ms | 195.2 ms |
| synth 4 MB, vocab 100 | 200.3 ms | 190.1 ms |
| synth 4 MB, vocab 200k | 272.7 ms | 260.7 ms |
| synth 4 MB, long words (15–25 chars) | 205.2 ms | 189.9 ms |

All comfortably inside the 1.5 s/case limit even under local throttling.

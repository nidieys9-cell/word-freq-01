import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// Fastest Top-10 Word Frequency Sprint in Node.
//
// Reads the single .in file in /input (lowercase a-z words separated by
// whitespace), writes the at-most-10 most frequent words to the same-named
// .out file in /output: "<word> <count>" per line, count descending, ties in
// lexicographic order. WF_INPUT_DIR / WF_OUTPUT_DIR override the directories
// for local testing; the defaults are exactly /input and /output.
//
// Approach (see BUILD_LOG.md for measurements): scan the raw Buffer once,
// hashing each word in place (h = h*31 + byte) into a custom open-addressing
// table that stores only start/length/count per distinct word — no string is
// allocated per word occurrence. The top 10 are then selected by count
// threshold, materialising strings only for the final (at most) 10 words.
const inDir = process.env.WF_INPUT_DIR || '/input';
const outDir = process.env.WF_OUTPUT_DIR || '/output';

const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
if (name) {
  const buf = readFileSync(inDir + '/' + name);
  const n = buf.length;

  // Hash table sized for the expected distinct count (~20k at these input
  // sizes); doubles whenever the load factor passes 1/2.
  let cap = 1024;
  while (cap < 65536 && cap * 16 < n) cap <<= 1;
  let mask = cap - 1;
  let distinct = 0;
  let hashes = new Int32Array(cap);
  let starts = new Int32Array(cap);
  let lens = new Int32Array(cap); // 0 marks an empty slot (words have len >= 1)
  let counts = new Int32Array(cap);

  const grow = () => {
    const oh = hashes, os = starts, ol = lens, oc = counts;
    cap <<= 1;
    mask = cap - 1;
    hashes = new Int32Array(cap);
    starts = new Int32Array(cap);
    lens = new Int32Array(cap);
    counts = new Int32Array(cap);
    for (let j = 0; j < ol.length; j++) {
      if (ol[j]) {
        let idx = oh[j] & mask;
        while (lens[idx]) idx = (idx + 1) & mask;
        hashes[idx] = oh[j];
        starts[idx] = os[j];
        lens[idx] = ol[j];
        counts[idx] = oc[j];
      }
    }
  };

  let i = 0;
  while (i < n) {
    if (buf[i] <= 32) { i++; continue; } // whitespace separator
    const s = i;
    let h = 0;
    while (i < n && buf[i] > 32) {
      h = (Math.imul(h, 31) + buf[i]) | 0;
      i++;
    }
    const len = i - s;
    // Final mix so short/similar words spread across the table.
    let x = h ^ (h >>> 16);
    x = Math.imul(x, 0x45d9f3b);
    x ^= x >>> 16;
    let idx = x & mask;
    for (;;) {
      const l = lens[idx];
      if (l === 0) {
        hashes[idx] = x;
        starts[idx] = s;
        lens[idx] = len;
        counts[idx] = 1;
        if (++distinct > cap >> 1) grow();
        break;
      }
      if (l === len && hashes[idx] === x) {
        const st = starts[idx];
        let k = 0;
        while (k < len && buf[st + k] === buf[s + k]) k++;
        if (k === len) { counts[idx]++; break; }
      }
      idx = (idx + 1) & mask;
    }
  }

  // Threshold = 10th largest count (0 when fewer than 10 distinct words).
  const topCounts = [];
  for (let j = 0; j < cap; j++) {
    if (!lens[j]) continue;
    const c = counts[j];
    if (topCounts.length < 10 || c > topCounts[9]) {
      let p = topCounts.length < 10 ? topCounts.length : 9;
      while (p > 0 && topCounts[p - 1] < c) { topCounts[p] = topCounts[p - 1]; p--; }
      topCounts[p] = c;
    }
  }
  const thr = distinct >= 10 ? topCounts[9] : 0;

  const greater = [];
  const equal = [];
  for (let j = 0; j < cap; j++) {
    if (!lens[j]) continue;
    const c = counts[j];
    if (c > thr) greater.push(j);
    else if (c === thr) equal.push(j);
  }

  // From the words tied at the threshold count, keep the lexicographically
  // smallest `need` (bounded max-heap over slot indices, byte-wise compare).
  const need = 10 - greater.length;
  let tied = equal;
  if (equal.length > need) {
    const cmpWord = (a, b) => {
      const sa = starts[a], sb = starts[b];
      const la = lens[a], lb = lens[b];
      const m = la < lb ? la : lb;
      for (let k = 0; k < m; k++) {
        const d = buf[sa + k] - buf[sb + k];
        if (d) return d;
      }
      return la - lb;
    };
    const heap = [];
    for (const slot of equal) {
      if (heap.length < need) {
        heap.push(slot);
        let p = heap.length - 1;
        while (p > 0) {
          const parent = (p - 1) >> 1;
          if (cmpWord(heap[p], heap[parent]) <= 0) break;
          const t = heap[p]; heap[p] = heap[parent]; heap[parent] = t;
          p = parent;
        }
      } else if (cmpWord(slot, heap[0]) < 0) {
        heap[0] = slot;
        let p = 0;
        for (;;) {
          const l = p * 2 + 1, r = l + 1;
          let big = p;
          if (l < heap.length && cmpWord(heap[l], heap[big]) > 0) big = l;
          if (r < heap.length && cmpWord(heap[r], heap[big]) > 0) big = r;
          if (big === p) break;
          const t = heap[p]; heap[p] = heap[big]; heap[big] = t;
          p = big;
        }
      }
    }
    tied = heap;
  }

  const out = greater.concat(tied)
    .map((j) => [buf.toString('latin1', starts[j], starts[j] + lens[j]), counts[j]])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([w, c]) => w + ' ' + c + '\n')
    .join('');

  const outPath = outDir + '/' + name.slice(0, -3) + '.out';
  try {
    writeFileSync(outPath, out);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outPath, out);
  }
}

# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun · Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/nidieys9-cell/word-freq-01/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/nidieys9-cell/word-freq-01/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun competition "Fastest Top-10 Word Frequency Sprint in Node".

`main.ts` (plain JavaScript with ESM imports, run directly by Node 22+) reads the
single `.in` file in `/input` — lowercase `a-z` words separated by whitespace —
and writes the at-most-10 most frequent words to the same-named `.out` file in
`/output`, one `<word> <count>` per line, count descending and ties broken by
lexicographic order. Standard library only.

For local testing, `WF_INPUT_DIR` / `WF_OUTPUT_DIR` override the directories:

```sh
WF_INPUT_DIR=./input WF_OUTPUT_DIR=./output node main.ts
node test.mjs   # examples + fuzz/boundary tests vs a naive reference
node bench.mjs  # spawn-per-run timing incl. Node startup
```

See `BUILD_LOG.md` for the iteration history and benchmark numbers.

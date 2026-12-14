import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// Round 1: straightforward correct implementation.
// Reads the single .in file in /input, writes top-10 word frequencies
// to the same-named .out file in /output.
// WF_INPUT_DIR / WF_OUTPUT_DIR override the directories for local testing.
const inDir = process.env.WF_INPUT_DIR || '/input';
const outDir = process.env.WF_OUTPUT_DIR || '/output';

const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
if (!name) process.exit(0);

const text = readFileSync(inDir + '/' + name, 'utf8');
const counts = new Map();
for (const word of text.split(/\s+/)) {
  if (word) counts.set(word, (counts.get(word) || 0) + 1);
}

const top = [...counts.entries()]
  .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  .slice(0, 10);

mkdirSync(outDir, { recursive: true });
writeFileSync(
  outDir + '/' + name.slice(0, -3) + '.out',
  top.map(([w, c]) => w + ' ' + c + '\n').join('')
);

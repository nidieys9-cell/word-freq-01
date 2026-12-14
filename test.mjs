// Correctness tests: kit examples (byte-exact vs reference) + fuzz/boundary
// cases compared against a naive reference implementation.
// Usage: node test.mjs [examplesDir]
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const examplesDir = process.argv[2] ||
  join(here, '..', 'word-freq-01-kit',
    'u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636-kit', 'examples');

function runMain(inputBuf) {
  const base = mkdtempSync(join(tmpdir(), 'wf-test-'));
  const inDir = join(base, 'input'), outDir = join(base, 'output');
  mkdirSync(inDir); mkdirSync(outDir);
  writeFileSync(join(inDir, 'case.in'), inputBuf);
  const r = spawnSync(process.execPath, [join(here, 'main.ts')], {
    env: { ...process.env, WF_INPUT_DIR: inDir, WF_OUTPUT_DIR: outDir },
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error('main failed: ' + r.stderr);
  return readFileSync(join(outDir, 'case.out'));
}

function reference(inputBuf) {
  const counts = new Map();
  for (const w of inputBuf.toString('utf8').split(/\s+/))
    if (w) counts.set(w, (counts.get(w) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 10)
    .map(([w, c]) => w + ' ' + c + '\n').join('');
}

let pass = 0, fail = 0;
function check(label, inputBuf, expectedBuf) {
  const got = runMain(inputBuf);
  if (got.equals(expectedBuf)) { pass++; }
  else {
    fail++;
    console.log('FAIL', label);
    console.log(' expected:', JSON.stringify(expectedBuf.toString()));
    console.log(' got:     ', JSON.stringify(got.toString()));
  }
}

// 1. Kit examples, byte-exact.
for (const f of readdirSync(join(examplesDir, 'input')).sort()) {
  const input = readFileSync(join(examplesDir, 'input', f));
  const expected = readFileSync(join(examplesDir, 'reference', f.replace(/\.in$/, '.out')));
  check('example ' + f, input, expected);
}

// 2. Boundary cases.
const cases = [
  '', ' ', '\n\t\r\n  ', 'a', 'a ', ' a', 'zzz', 'a a a a',
  'b a', 'a b c d e f g h i j k l', // 12 distinct, all count 1: lex order, cut at 10
  'constructor constructor tostring valueof hasownproperty constructor',
  'x'.repeat(5000) + ' ' + 'x'.repeat(5000) + ' y',
  'ab\t\tcd\r\nab\rcd\n\nab   cd',
  // tie exactly across the top-10 boundary: 9 clear winners, then 5 tied for 10th
  [...Array(9)].map((_, i) => ('w' + 'abcdefghi'[i] + ' ').repeat(10)).join('') +
    'zz zz yy yy xx xx ww ww vv vv',
  // counts descending with internal ties
  'm m m n n n o o p p q r s t u v w',
  // long words sharing a >10-char prefix (packed key must not merge them)
  'abcdefghijka abcdefghijkb abcdefghijka abcdefghijkc abcdefghijkb abcdefghijka',
  // very long distinct words sharing a 300-char prefix
  ('a'.repeat(300) + 'b ').repeat(3) + ('a'.repeat(300) + 'c ').repeat(2) +
    'a'.repeat(300) + 'd',
  // 10/11/12-char words (packed-key exactness boundary)
  'abcdefghij abcdefghijk abcdefghijkl abcdefghij abcdefghijk abcdefghij',
];
for (let i = 0; i < cases.length; i++)
  check('boundary ' + i, Buffer.from(cases[i]), Buffer.from(reference(Buffer.from(cases[i]))));

// 3. Seeded fuzz: random vocab sizes, Zipf-ish and uniform, random whitespace.
let seed = 123456789;
const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
const seps = [' ', '  ', '\n', '\t', '\r\n', ' \t ', '\r'];
for (let t = 0; t < 60; t++) {
  const vocabSize = [1, 2, 5, 9, 10, 11, 30, 300][t % 8];
  const vocab = [];
  for (let i = 0; i < vocabSize; i++) {
    const len = 1 + Math.floor(rnd() * (t % 3 === 0 ? 20 : 8));
    let w = '';
    for (let j = 0; j < len; j++) w += 'abcdefghijklmnopqrstuvwxyz'[Math.floor(rnd() * 26)];
    vocab.push(w);
  }
  const n = Math.floor(rnd() * 3000);
  let s = rnd() < 0.5 ? seps[Math.floor(rnd() * seps.length)] : '';
  for (let i = 0; i < n; i++) {
    // skew toward low indices half the time to force ties near the top
    const idx = t % 2 === 0
      ? Math.min(vocabSize - 1, Math.floor(Math.pow(rnd(), 2) * vocabSize))
      : Math.floor(rnd() * vocabSize);
    s += vocab[idx] + seps[Math.floor(rnd() * seps.length)];
  }
  const buf = Buffer.from(s);
  check('fuzz ' + t, buf, Buffer.from(reference(buf)));
}

console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);

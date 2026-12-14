// Benchmark: spawn `node main.ts` per run (includes Node startup, as scored),
// report median wall time. Datasets are generated in /tmp, never committed.
// Usage: node bench.mjs [runs] [mainPath]
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const runs = Number(process.argv[2] || 15);
const mainPath = process.argv[3] || join(here, 'main.ts');
const examplesDir = join(here, '..', 'word-freq-01-kit',
  'u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636-kit', 'examples');

let seed = 987654321;
const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;

function makeVocab(n, maxLen = 12, minLen = 2) {
  const v = new Set();
  while (v.size < n) {
    const len = minLen + Math.floor(rnd() * (maxLen - minLen + 1));
    let w = '';
    for (let i = 0; i < len; i++) w += 'abcdefghijklmnopqrstuvwxyz'[Math.floor(rnd() * 26)];
    v.add(w);
  }
  return [...v];
}
// Zipf-ish like the practice file: rank r picked with prob ~ 1/(r+k).
function synth(bytes, vocab) {
  const parts = [];
  let size = 0;
  while (size < bytes) {
    const r = Math.floor(vocab.length * Math.pow(rnd(), 3));
    const w = vocab[Math.min(vocab.length - 1, r)];
    const sep = rnd() < 0.12 ? '\n' : rnd() < 0.1 ? '\t' : rnd() < 0.05 ? '  ' : ' ';
    parts.push(w, sep);
    size += w.length + sep.length;
  }
  return Buffer.from(parts.join(''));
}

const vocab20k = makeVocab(20000);
const datasets = [
  ['practice-1.37MB', readFileSync(join(examplesDir, 'input', 'p1-practice.in'))],
  ['synth-0.8MB-v20k', synth(0.8e6, vocab20k)],
  ['synth-4MB-v20k', synth(4e6, vocab20k)],
  ['synth-4MB-v100', synth(4e6, makeVocab(100))],
  ['synth-4MB-v200k', synth(4e6, makeVocab(200000))],
  ['synth-4MB-longwords', synth(4e6, makeVocab(20000, 25, 15))],
];

for (const [label, data] of datasets) {
  const base = mkdtempSync(join(tmpdir(), 'wf-bench-'));
  const inDir = join(base, 'input'), outDir = join(base, 'output');
  mkdirSync(inDir); mkdirSync(outDir);
  writeFileSync(join(inDir, 'case.in'), data);
  const env = { ...process.env, WF_INPUT_DIR: inDir, WF_OUTPUT_DIR: outDir };
  const times = [];
  for (let i = 0; i < runs + 2; i++) {
    const t0 = process.hrtime.bigint();
    const r = spawnSync(process.execPath, [mainPath], { env, encoding: 'utf8' });
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (r.status !== 0) { console.log(label, 'FAILED', r.stderr); break; }
    if (i >= 2) times.push(ms); // drop warmups
  }
  times.sort((a, b) => a - b);
  const med = times[Math.floor(times.length / 2)];
  console.log(`${label}: median ${med.toFixed(1)}ms  min ${times[0].toFixed(1)}ms  (n=${times.length}, ${(data.length / 1e6).toFixed(2)}MB)`);
}

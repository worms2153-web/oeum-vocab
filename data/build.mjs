// 단어 txt 파일들을 words.js 하나로 묶는다. 실행: node data/build.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const decks = { daily: [], toeic: [], suneung: [] };
const files = readdirSync(here).filter(f => f.endsWith('.txt')).sort();
const issues = [];

for (const deck of Object.keys(decks)) {
  const seen = new Set();
  for (const f of files.filter(f => f.startsWith(deck))) {
    readFileSync(join(here, f), 'utf8').split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const parts = line.split('|').map(s => s.trim());
      if (parts.length !== 3 || parts.some(p => !p)) { issues.push(`${f}:${i + 1} ${line}`); return; }
      const key = parts[0].toLowerCase();
      if (seen.has(key)) return;            // 같은 분야 안 중복은 처음 것만
      seen.add(key);
      decks[deck].push(parts);
    });
  }
}

if (issues.length) { console.error('형식 오류:\n' + issues.join('\n')); process.exit(1); }
const out = `// 자동 생성 파일 — data/*.txt 를 고친 뒤 node data/build.mjs 로 다시 만든다\nself.VOCAB=${JSON.stringify(decks)};\n`;
writeFileSync(join(here, '..', 'words.js'), out);
const all = new Set(Object.values(decks).flat().map(e => e[0].toLowerCase()));
console.log(Object.entries(decks).map(([k, v]) => `${k} ${v.length}`).join(' · '), `· 전체(겹침 제외) ${all.size}`);

import fs from 'node:fs';
import path from 'node:path';
import config from '../config.js';
import { toSpeakable } from './contentText.js';

/**
 * Reads the curated interview Q&A that ships with the roadmap data
 * (src/data/question-groups/<roadmap>/<roadmap>.md).
 *
 * The file is YAML-like; this tiny parser only understands the shape those files use:
 *   questions:
 *     - question: ...
 *       answer: text   |  answer: |  (block)  |  answer: some-file.md  (see content/ folder)
 *       topics:
 *         - 'Core'
 *         - 'Beginner'
 */
const unquote = (v) => {
  const s = v.trim();
  if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1);
  return s;
};

export function parseQuestionGroup(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => /^questions:\s*$/.test(l));
  if (start === -1) return [];
  const out = [];
  let cur = null;
  let field = null; // 'answer' | 'topics' | null
  let block = false;
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break; // next top-level key
    let m = /^ {2}- question:\s*(.*)$/.exec(line);
    if (m) {
      cur = { question: unquote(m[1]), answer: '', topics: [] };
      out.push(cur);
      field = null;
      block = false;
      continue;
    }
    if (!cur) continue;
    m = /^ {4}answer:\s*(.*)$/.exec(line);
    if (m) {
      field = 'answer';
      const v = m[1].trim();
      block = v === '|' || v === '>' || v === '|-' || v === '>-';
      cur.answer = block ? '' : unquote(v);
      continue;
    }
    if (/^ {4}topics:\s*$/.test(line)) {
      field = 'topics';
      continue;
    }
    if (/^ {4}\S/.test(line)) {
      field = null;
      continue;
    }
    if (field === 'topics') {
      m = /^ {6}-\s*(.+)$/.exec(line);
      if (m) cur.topics.push(unquote(m[1]));
    } else if (field === 'answer' && block && line.trim()) {
      cur.answer = cur.answer ? `${cur.answer} ${line.trim()}` : line.trim();
    }
  }
  return out;
}

function levelOf(topics) {
  if (topics.includes('Advanced')) return 'mid';
  if (topics.includes('Intermediate')) return 'junior';
  return 'fresher';
}

/** answer: "some-file.md" -> the text of <group>/content/some-file.md */
function resolveAnswer(group, answer) {
  if (!/^[\w./-]+\.md$/i.test(answer)) return answer;
  const file = path.join(config.questionGroupsDir, group, 'content', path.basename(answer));
  try {
    return fs.readFileSync(file, 'utf8').replace(/^---[\s\S]*?---\s*/, '');
  } catch {
    return '';
  }
}

/** @returns {{ roadmap:string, question:string, answer:string, level:string }[]} */
export function loadQuestionGroups() {
  const dir = config.questionGroupsDir;
  if (!fs.existsSync(dir)) return [];
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(dir, entry.name, `${entry.name}.md`);
    if (!fs.existsSync(file)) continue;
    for (const q of parseQuestionGroup(fs.readFileSync(file, 'utf8'))) {
      const answer = toSpeakable(resolveAnswer(entry.name, q.answer)).slice(0, 900);
      const question = toSpeakable(q.question);
      if (question && answer.length >= 30) {
        result.push({ roadmap: entry.name, question, answer, level: levelOf(q.topics) });
      }
    }
  }
  return result;
}

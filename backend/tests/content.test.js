import { beforeAll, describe, expect, it } from 'vitest';
import { setupTestApp, seedContentFixture } from './helpers.js';
import { query } from '../src/db/index.js';
import { parseQuestionGroup } from '../src/lib/questionGroups.js';
import { splitSentences, isUsableSentence, seededRandom } from '../src/lib/contentText.js';
import { generateAllContent, generateMcqs } from '../src/services/contentGenerator.js';

describe('content helpers', () => {
  it('splits sentences without breaking "e.g." or decimals', () => {
    expect(splitSentences('Use tools, e.g. Git or npm. Version 3.5 is stable. Done!')).toEqual([
      'Use tools, e.g. Git or npm.',
      'Version 3.5 is stable.',
      'Done!',
    ]);
  });

  it('only accepts complete, clean sentences', () => {
    expect(isUsableSentence('HTML stands for HyperText Markup Language and structures every page.')).toBe(true);
    expect(isUsableSentence('Too short.')).toBe(false);
    expect(isUsableSentence('See [this link](https://example.com) for more details about the topic here.')).toBe(false);
  });

  it('the seeded random generator is repeatable', () => {
    const a = seededRandom('x');
    const b = seededRandom('x');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('parses the question-group format (inline and block answers, topics)', () => {
    const md = `---
title: x
questions:
  - question: What is a closure?
    answer: |
      A function that remembers its scope. It is useful.
    topics:
      - 'Core'
      - 'Advanced'
  - question: 'What is "this"?'
    answer: It depends on how a function is called.
    topics:
      - 'Beginner'
---
`;
    expect(parseQuestionGroup(md)).toEqual([
      { question: 'What is a closure?', answer: 'A function that remembers its scope. It is useful.', topics: ['Core', 'Advanced'] },
      { question: 'What is "this"?', answer: 'It depends on how a function is called.', topics: ['Beginner'] },
    ]);
  });
});

describe('content generator', () => {
  let slug;
  beforeAll(() => {
    setupTestApp();
    slug = seedContentFixture();
  });

  it('builds well-formed MCQs from the topic text', () => {
    const { created } = generateMcqs(slug);
    expect(created).toBeGreaterThan(5);
    const rows = query.all('SELECT * FROM mcq_bank WHERE roadmap_slug = ?', slug);
    for (const r of rows) {
      const options = JSON.parse(r.options_json);
      expect(options).toHaveLength(4);
      expect(new Set(options.map((o) => o.toLowerCase())).size).toBe(4);
      expect(options[r.correct_index]).toBe(r.topic_label);
      if (r.kind === 'cloze') {
        expect(r.question_text).toContain('_____');
        expect(r.question_text.toLowerCase()).not.toContain(` ${r.topic_label.toLowerCase()} `);
      }
      expect(r.explanation).toContain(r.topic_label);
    }
  });

  it('is repeatable and idempotent (running again adds nothing)', () => {
    const before = query.get('SELECT COUNT(*) AS n FROM mcq_bank').n;
    const again = generateAllContent({ roadmap: slug });
    expect(again.mcq).toBe(0);
    expect(query.get('SELECT COUNT(*) AS n FROM mcq_bank').n).toBe(before);
  });

  it('builds interview questions with a model answer from the topic text', () => {
    const rows = query.all('SELECT * FROM interview_questions WHERE roadmap_slug = ?', slug);
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(rows.every((r) => r.model_answer.length >= 60 && r.source === 'topic')).toBe(true);
  });

  it('never brings back a question an admin hid', () => {
    const row = query.get('SELECT id FROM mcq_bank WHERE roadmap_slug = ? LIMIT 1', slug);
    query.run('UPDATE mcq_bank SET is_active = 0 WHERE id = ?', row.id);
    generateAllContent({ roadmap: slug });
    expect(query.get('SELECT is_active FROM mcq_bank WHERE id = ?', row.id).is_active).toBe(0);
  });
});

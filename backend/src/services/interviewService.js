import crypto from 'node:crypto';
import { query } from '../db/index.js';
import { ApiError } from '../middleware/error.js';
import { buildIdf, scoreAnswer } from '../lib/textMatch.js';

/**
 * Mock interview without AI.
 *   questions -> picked from the interview_questions table (real Q&A + questions from the topic text)
 *   review    -> each answer is compared with the stored model answer (lib/textMatch.js: TF-IDF)
 * Stateless: the browser sends the questions answered so far with every request.
 */
export const SKIPPED = '(skipped)';
export const MIN_QUESTIONS = 8; // a roadmap needs at least this many questions to be offered

// which levels to draw from, in order of preference
const LEVEL_ORDER = {
  fresher: ['fresher', 'junior'],
  junior: ['junior', 'fresher', 'mid'],
  mid: ['mid', 'junior'],
};

let idfCache = null;
export function resetInterviewCache() {
  idfCache = null;
}
function idf() {
  if (!idfCache) {
    idfCache = buildIdf(query.all('SELECT model_answer FROM interview_questions WHERE is_active = 1').map((r) => r.model_answer));
  }
  return idfCache;
}

const randomInt = (n) => crypto.randomInt(n);

/** Roadmaps that have enough questions for an interview: [{ slug, name, questions }]. */
export function interviewRoadmaps() {
  return query.all(
    `SELECT r.slug, r.title AS name, COUNT(*) AS questions
       FROM interview_questions q JOIN roadmaps r ON r.slug = q.roadmap_slug
      WHERE q.is_active = 1
      GROUP BY r.slug HAVING COUNT(*) >= ?
      ORDER BY r.title`,
    MIN_QUESTIONS,
  );
}

export function nextQuestion({ roadmap, level, total, askedTexts = [] }) {
  const rows = query.all(
    'SELECT question_text, level FROM interview_questions WHERE roadmap_slug = ? AND is_active = 1',
    roadmap,
  );
  if (rows.length < total) {
    throw ApiError.unprocessable(
      'not_enough_questions',
      `This roadmap has only ${rows.length} interview questions. Choose fewer questions or another roadmap.`,
    );
  }
  const asked = new Set(askedTexts);
  const fresh = rows.filter((r) => !asked.has(r.question_text));
  if (!fresh.length) throw ApiError.badRequest('interview_finished', 'This interview already has all its questions');
  for (const lv of LEVEL_ORDER[level]) {
    const pool = fresh.filter((r) => r.level === lv);
    if (pool.length) return pool[randomInt(pool.length)].question_text;
  }
  return fresh[randomInt(fresh.length)].question_text;
}

/** Throws 400 unless the question belongs to the roadmap (the browser sends the text back, so check it). */
export function assertKnownQuestion(roadmap, question) {
  const row = query.get(
    'SELECT 1 AS ok FROM interview_questions WHERE roadmap_slug = ? AND question_text = ?',
    roadmap,
    question,
  );
  if (!row) throw ApiError.badRequest('unknown_question', 'This question does not belong to the selected roadmap');
}

const band = (n) => (n >= 8 ? 'excellent' : n >= 6 ? 'good' : n >= 4 ? 'fair' : 'low');
const VERDICTS = {
  excellent: 'Excellent. Your answers covered most of the key points.',
  good: 'Good effort. You know the basics, and a few key points were missing.',
  fair: 'A decent start. Revise the topics below and try again.',
  low: 'You are at the beginning of this topic. Study the model answers below, then try again.',
};
const short = (text, max = 90) => (text.length > max ? `${text.slice(0, max - 1).trim()}…` : text);

/** @param {{ question:string, answer:string }[]} turns */
export function reviewInterview({ roadmap, turns }) {
  const find = query.get.bind(query);
  const scored = turns.map((turn) => {
    const row = find(
      'SELECT model_answer FROM interview_questions WHERE roadmap_slug = ? AND question_text = ?',
      roadmap,
      turn.question,
    );
    if (!row) throw ApiError.badRequest('unknown_question', 'This question does not belong to the selected roadmap');
    const skipped = turn.answer === SKIPPED;
    const result = skipped
      ? { score: 0, matched: [], missing: [] }
      : scoreAnswer(turn.answer, row.model_answer, idf());
    return { turn, skipped, model: row.model_answer, ...result };
  });

  const overall = Math.round(scored.reduce((s, q) => s + q.score, 0) / (scored.length || 1));
  const skippedCount = scored.filter((q) => q.skipped).length;
  const strong = scored.filter((q) => q.score >= 7);
  const weak = scored.filter((q) => q.score < 5 && !q.skipped);
  const terms = [...new Set(scored.flatMap((q) => q.matched))].slice(0, 6);

  const strengths = [
    ...strong.slice(0, 3).map((q) => `Strong answer to: ${short(q.turn.question)}`),
    ...(terms.length ? [`You used key terms such as ${terms.join(', ')}.`] : []),
  ];
  const improvements = [
    ...weak.slice(0, 3).map((q) => `Revise: ${short(q.turn.question)}${q.missing.length ? ` (missing ideas: ${q.missing.slice(0, 4).join(', ')})` : ''}`),
    ...(skippedCount ? [`You skipped ${skippedCount} ${skippedCount === 1 ? 'question' : 'questions'}.`] : []),
  ];
  const tips = ['Answer in 2 to 4 sentences: what it is, why it is used, and one small example.'];
  if (skippedCount) tips.push('Attempt every question. A partial answer still earns marks.');
  if (overall < 6) tips.push('Read the model answers below, then try the same interview again.');

  return {
    score: overall,
    verdict: VERDICTS[band(overall)],
    strengths,
    improvements,
    tips,
    questions: scored.map((q) => ({
      score: q.score,
      feedback: q.skipped
        ? 'You skipped this question.'
        : [
            q.matched.length ? `You covered: ${q.matched.slice(0, 5).join(', ')}.` : 'None of the key ideas were found in your answer.',
            q.missing.length ? `Missing: ${q.missing.slice(0, 5).join(', ')}.` : '',
          ]
            .filter(Boolean)
            .join(' '),
      better_answer: q.model.slice(0, 500),
    })),
  };
}

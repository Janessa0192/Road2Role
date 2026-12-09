import { query } from '../db/index.js';
import { ApiError } from '../middleware/error.js';
import { shuffled } from '../lib/contentText.js';

/**
 * Practice quizzes served from the mcq_bank table (built from the roadmap content, see contentGenerator.js).
 *
 *   start -> random questions WITHOUT the correct answer
 *            - one topic: that topic's questions first, then questions of related topics
 *            - whole roadmap: topics the learner studied first, then the rest of the roadmap
 *   check -> reveals the right option + explanation for ONE question and remembers the answer,
 *            which feeds the "weak topics" view
 */
const COLUMNS = 'id, topic_key, topic_label, question_text, options_json';

function roadmapOrThrow(slug) {
  if (!query.get('SELECT 1 AS ok FROM roadmaps WHERE slug = ?', slug)) {
    throw ApiError.notFound('roadmap_not_found', 'Roadmap not found');
  }
}

function studiedTopicKeys(slug, userId) {
  if (!userId) return [];
  return query
    .all(
      `SELECT topic_key FROM user_progress
        WHERE user_id = ? AND roadmap_slug = ? AND status IN ('completed', 'in_progress')
        ORDER BY last_accessed_at DESC`,
      userId,
      slug,
    )
    .map((r) => r.topic_key);
}

const byRoadmap = (slug) =>
  query.all(`SELECT ${COLUMNS} FROM mcq_bank WHERE roadmap_slug = ? AND is_active = 1`, slug);

function present(row) {
  const options = JSON.parse(row.options_json).map((text, index) => ({ id: index, option_text: text }));
  return { id: row.id, topic_label: row.topic_label, question_text: row.question_text, options: shuffled(options) };
}

/** @returns {{ source: 'topic'|'progress'|'roadmap', available: number, questions: object[] }} */
export function startQuiz({ slug, topic, count, userId }) {
  roadmapOrThrow(slug);
  let rows = [];
  let source;

  if (topic) {
    if (!query.get('SELECT 1 AS ok FROM roadmap_topics WHERE roadmap_slug = ? AND topic_key = ?', slug, topic)) {
      throw ApiError.notFound('topic_not_found', 'Topic not found on this roadmap');
    }
    source = 'topic';
    const own = shuffled(
      query.all(`SELECT ${COLUMNS} FROM mcq_bank WHERE roadmap_slug = ? AND topic_key = ? AND is_active = 1`, slug, topic),
    );
    rows = own;
    if (rows.length < count) {
      // a topic only has a few questions of its own: add questions of neighbouring topics (same section)
      const section = topic.split(':')[0];
      const used = new Set(rows.map((r) => r.id));
      const all = byRoadmap(slug).filter((r) => !used.has(r.id));
      const related = shuffled(all.filter((r) => r.topic_key.split(':')[0] === section));
      const others = shuffled(all.filter((r) => r.topic_key.split(':')[0] !== section));
      rows = [...rows, ...related, ...others].slice(0, count);
    }
  } else {
    const all = byRoadmap(slug);
    const studied = new Set(studiedTopicKeys(slug, userId));
    const mine = shuffled(all.filter((r) => studied.has(r.topic_key)));
    const rest = shuffled(all.filter((r) => !studied.has(r.topic_key)));
    source = mine.length ? 'progress' : 'roadmap';
    rows = [...mine, ...rest].slice(0, count);
  }

  if (!rows.length) {
    throw ApiError.notFound('no_questions', 'There are no practice questions for this roadmap yet.');
  }
  return { source, available: rows.length, questions: shuffled(rows.slice(0, count)).map(present) };
}

export function checkAnswer(userId, questionId, optionId) {
  const row = query.get(
    'SELECT roadmap_slug, topic_key, topic_label, options_json, correct_index, explanation FROM mcq_bank WHERE id = ?',
    questionId,
  );
  if (!row) throw ApiError.notFound('question_not_found', 'Question not found');
  const options = JSON.parse(row.options_json);
  if (!Number.isInteger(optionId) || optionId < 0 || optionId >= options.length) {
    throw ApiError.badRequest('invalid_option', 'That option does not belong to this question');
  }
  const correct = optionId === row.correct_index;
  query.run(
    `INSERT INTO mcq_answers (user_id, question_id, roadmap_slug, topic_key, topic_label, is_correct)
     VALUES (?, ?, ?, ?, ?, ?)`,
    userId,
    questionId,
    row.roadmap_slug,
    row.topic_key,
    row.topic_label,
    correct ? 1 : 0,
  );
  return {
    correct,
    correctOptionId: row.correct_index,
    correctOptionText: options[row.correct_index],
    explanation: row.explanation || '',
  };
}

/** Topics where the learner answers worst (needs at least `minAnswers` answers per topic). */
export function weakTopics(userId, { roadmap, limit = 10, minAnswers = 2 } = {}) {
  const params = [userId];
  let where = 'a.user_id = ?';
  if (roadmap) {
    where += ' AND a.roadmap_slug = ?';
    params.push(roadmap);
  }
  const topics = query.all(
    `SELECT a.roadmap_slug AS roadmapSlug, r.title AS roadmapTitle, a.topic_key AS topicKey,
            COALESCE(MAX(a.topic_label), a.topic_key) AS topicLabel,
            COUNT(*) AS answered, SUM(a.is_correct) AS correct,
            CAST(ROUND(100.0 * SUM(a.is_correct) / COUNT(*)) AS INTEGER) AS accuracy
       FROM mcq_answers a JOIN roadmaps r ON r.slug = a.roadmap_slug
      WHERE ${where}
      GROUP BY a.roadmap_slug, a.topic_key
     HAVING COUNT(*) >= ?
      ORDER BY accuracy ASC, answered DESC
      LIMIT ?`,
    ...params,
    minAnswers,
    limit,
  );
  const totals = query.get(
    `SELECT COUNT(*) AS answered, COALESCE(SUM(is_correct), 0) AS correct FROM mcq_answers a WHERE ${where}`,
    ...params,
  );
  return {
    answered: totals.answered,
    accuracy: totals.answered ? Math.round((100 * totals.correct) / totals.answered) : null,
    topics,
  };
}

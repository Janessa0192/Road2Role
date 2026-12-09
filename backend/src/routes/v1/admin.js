import { Router } from 'express';
import Joi from 'joi';
import { query } from '../../db/index.js';
import { ApiError } from '../../middleware/error.js';
import { validate, common } from '../../middleware/validate.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { generateAllContent } from '../../services/contentGenerator.js';
import { resetInterviewCache } from '../../services/interviewService.js';
import { clearRetrievalIndex } from '../../services/retrieval.js';

/**
 * Admin content management (admin role only).
 *
 *   GET    /api/v1/admin/stats
 *   GET    /api/v1/admin/mcq                    ?roadmap=&topic=&search=&status=&page=&limit=
 *   PATCH  /api/v1/admin/mcq/:id                edit a question, or hide / restore it
 *   DELETE /api/v1/admin/mcq/:id                hides it (?permanent=true removes the row)
 *   GET    /api/v1/admin/interview-questions    same filters
 *   PATCH  /api/v1/admin/interview-questions/:id
 *   DELETE /api/v1/admin/interview-questions/:id
 *   POST   /api/v1/admin/content/generate       { roadmap? } adds questions that are still missing
 *
 * Deleting a whole roadmap uses DELETE /api/v1/roadmaps/:slug (its questions go with it).
 * A hidden question stays in the table, so re-running the generator never brings it back.
 */
const router = Router();
router.use(requireAuth, requireRole('admin'));

const idParams = Joi.object({ id: Joi.number().integer().positive().required() });
const listQuery = Joi.object({
  roadmap: common.slug,
  topic: Joi.string().trim().max(300),
  search: Joi.string().trim().max(100),
  status: Joi.string().valid('active', 'hidden', 'all').default('active'),
  page: common.page,
  limit: Joi.number().integer().min(1).max(100).default(20),
});
const deleteQuery = Joi.object({ permanent: Joi.boolean().default(false) });

function filters(q, extraSearchColumn) {
  const where = [];
  const params = [];
  if (q.roadmap) (where.push('roadmap_slug = ?'), params.push(q.roadmap));
  if (q.topic) (where.push('topic_key = ?'), params.push(q.topic));
  if (q.status !== 'all') (where.push('is_active = ?'), params.push(q.status === 'active' ? 1 : 0));
  if (q.search) {
    where.push(`(question_text LIKE ? ESCAPE '\\' OR ${extraSearchColumn} LIKE ? ESCAPE '\\')`);
    const like = `%${q.search.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    params.push(like, like);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

/* ------------------------------------------------------------------ stats -- */
router.get('/stats', (_req, res) => {
  const one = (sql) => query.get(sql).n;
  const perRoadmap = query.all(
    `SELECT r.slug, r.title,
            (SELECT COUNT(*) FROM roadmap_topics t WHERE t.roadmap_slug = r.slug) AS topics,
            (SELECT COUNT(*) FROM mcq_bank m WHERE m.roadmap_slug = r.slug AND m.is_active = 1) AS mcq,
            (SELECT COUNT(*) FROM interview_questions i WHERE i.roadmap_slug = r.slug AND i.is_active = 1) AS interview
       FROM roadmaps r ORDER BY r.title`,
  );
  res.json({
    data: {
      roadmaps: one('SELECT COUNT(*) AS n FROM roadmaps'),
      topics: one('SELECT COUNT(*) AS n FROM roadmap_topics'),
      mcq: one('SELECT COUNT(*) AS n FROM mcq_bank WHERE is_active = 1'),
      interview: one('SELECT COUNT(*) AS n FROM interview_questions WHERE is_active = 1'),
      users: one('SELECT COUNT(*) AS n FROM users'),
      perRoadmap,
    },
  });
});

/* -------------------------------------------------------------------- MCQ -- */
const mcqOut = (r) => ({
  id: r.id,
  roadmapSlug: r.roadmap_slug,
  topicKey: r.topic_key,
  topicLabel: r.topic_label,
  kind: r.kind,
  question: r.question_text,
  options: JSON.parse(r.options_json),
  correctIndex: r.correct_index,
  explanation: r.explanation || '',
  isActive: Boolean(r.is_active),
});

router.get('/mcq', validate({ query: listQuery }), (req, res) => {
  const q = res.locals.validatedQuery;
  const { sql, params } = filters(q, 'topic_label');
  const total = query.get(`SELECT COUNT(*) AS n FROM mcq_bank ${sql}`, ...params).n;
  const rows = query.all(
    `SELECT * FROM mcq_bank ${sql} ORDER BY roadmap_slug, topic_key, id LIMIT ? OFFSET ?`,
    ...params,
    q.limit,
    (q.page - 1) * q.limit,
  );
  res.json({ data: rows.map(mcqOut), meta: { page: q.page, limit: q.limit, total } });
});

const mcqPatch = Joi.object({
  question: Joi.string().trim().min(5).max(500),
  options: Joi.array().items(Joi.string().trim().min(1).max(200)).length(4),
  correctIndex: Joi.number().integer().min(0).max(3),
  explanation: Joi.string().trim().allow('').max(500),
  isActive: Joi.boolean(),
}).min(1);

router.patch('/mcq/:id', validate({ params: idParams, body: mcqPatch }), (req, res, next) => {
  try {
    const row = query.get('SELECT * FROM mcq_bank WHERE id = ?', req.params.id);
    if (!row) throw ApiError.notFound('question_not_found', 'Question not found');
    const b = req.body;
    const options = b.options ?? JSON.parse(row.options_json);
    if (new Set(options.map((o) => o.toLowerCase())).size !== 4) {
      throw ApiError.badRequest('duplicate_options', 'The four options must be different');
    }
    query.run(
      `UPDATE mcq_bank SET question_text = ?, options_json = ?, correct_index = ?, explanation = ?, is_active = ? WHERE id = ?`,
      b.question ?? row.question_text,
      JSON.stringify(options),
      b.correctIndex ?? row.correct_index,
      b.explanation ?? row.explanation,
      b.isActive === undefined ? row.is_active : b.isActive ? 1 : 0,
      row.id,
    );
    res.json({ data: mcqOut(query.get('SELECT * FROM mcq_bank WHERE id = ?', row.id)) });
  } catch (err) {
    next(err);
  }
});

router.delete('/mcq/:id', validate({ params: idParams, query: deleteQuery }), (req, res, next) => {
  try {
    const id = req.params.id;
    const permanent = res.locals.validatedQuery.permanent;
    const { changes } = permanent
      ? query.run('DELETE FROM mcq_bank WHERE id = ?', id)
      : query.run('UPDATE mcq_bank SET is_active = 0 WHERE id = ?', id);
    if (!changes) throw ApiError.notFound('question_not_found', 'Question not found');
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------- interview questions -- */
const interviewOut = (r) => ({
  id: r.id,
  roadmapSlug: r.roadmap_slug,
  topicKey: r.topic_key,
  level: r.level,
  question: r.question_text,
  modelAnswer: r.model_answer,
  source: r.source,
  isActive: Boolean(r.is_active),
});

router.get('/interview-questions', validate({ query: listQuery }), (req, res) => {
  const q = res.locals.validatedQuery;
  const { sql, params } = filters(q, 'model_answer');
  const total = query.get(`SELECT COUNT(*) AS n FROM interview_questions ${sql}`, ...params).n;
  const rows = query.all(
    `SELECT * FROM interview_questions ${sql} ORDER BY roadmap_slug, id LIMIT ? OFFSET ?`,
    ...params,
    q.limit,
    (q.page - 1) * q.limit,
  );
  res.json({ data: rows.map(interviewOut), meta: { page: q.page, limit: q.limit, total } });
});

const interviewPatch = Joi.object({
  question: Joi.string().trim().min(5).max(500),
  modelAnswer: Joi.string().trim().min(20).max(1500),
  level: Joi.string().valid('fresher', 'junior', 'mid'),
  isActive: Joi.boolean(),
}).min(1);

router.patch('/interview-questions/:id', validate({ params: idParams, body: interviewPatch }), (req, res, next) => {
  try {
    const row = query.get('SELECT * FROM interview_questions WHERE id = ?', req.params.id);
    if (!row) throw ApiError.notFound('question_not_found', 'Question not found');
    const b = req.body;
    query.run(
      `UPDATE interview_questions SET question_text = ?, model_answer = ?, level = ?, is_active = ? WHERE id = ?`,
      b.question ?? row.question_text,
      b.modelAnswer ?? row.model_answer,
      b.level ?? row.level,
      b.isActive === undefined ? row.is_active : b.isActive ? 1 : 0,
      row.id,
    );
    resetInterviewCache();
    res.json({ data: interviewOut(query.get('SELECT * FROM interview_questions WHERE id = ?', row.id)) });
  } catch (err) {
    next(err);
  }
});

router.delete('/interview-questions/:id', validate({ params: idParams, query: deleteQuery }), (req, res, next) => {
  try {
    const id = req.params.id;
    const permanent = res.locals.validatedQuery.permanent;
    const { changes } = permanent
      ? query.run('DELETE FROM interview_questions WHERE id = ?', id)
      : query.run('UPDATE interview_questions SET is_active = 0 WHERE id = ?', id);
    if (!changes) throw ApiError.notFound('question_not_found', 'Question not found');
    resetInterviewCache();
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/* ---------------------------------------------------------- (re)generate -- */
router.post('/content/generate', validate({ body: Joi.object({ roadmap: common.slug }) }), (req, res, next) => {
  try {
    const { roadmap } = req.body;
    if (roadmap && !query.get('SELECT 1 AS ok FROM roadmaps WHERE slug = ?', roadmap)) {
      throw ApiError.notFound('roadmap_not_found', 'Roadmap not found');
    }
    const result = generateAllContent({ roadmap });
    resetInterviewCache();
    clearRetrievalIndex(roadmap);
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

export default router;

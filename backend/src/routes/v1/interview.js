import { Router } from 'express';
import Joi from 'joi';
import config from '../../config.js';
import { validate, common } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { assertKnownQuestion, interviewRoadmaps, nextQuestion, reviewInterview } from '../../services/interviewService.js';
import { ApiError } from '../../middleware/error.js';

/**
 * Mock interview API. Questions come from the interview_questions table (built from the roadmap
 * content), answers are compared with the stored model answer. Stateless: the browser sends the
 * questions answered so far each time. Practice mode: nothing is stored.
 *
 *   GET  /api/v1/interview/roadmaps    -> roadmaps that have enough questions  [{ slug, name, questions }]
 *   POST /api/v1/interview/start       { roadmap, level, total }
 *        -> { question, index: 1, total }
 *   POST /api/v1/interview/answer      { roadmap, level, total, turns: [{question, answer}], question, answer }
 *        -> { done: false, question, index, total }       next question
 *        -> { done: true, review: { score, verdict, strengths, improvements, tips, questions[] } }
 */
const router = Router();

if (!config.isTest) {
  router.use(createRateLimiter({ windowMs: 60_000, max: Number(process.env.INTERVIEW_RATE_LIMIT_MAX || 60), name: 'interview' }));
}

const base = {
  roadmap: common.slug.required(),
  level: Joi.string().valid('fresher', 'junior', 'mid').default('fresher'),
  total: Joi.number().integer().min(3).max(10).default(5),
};

const startSchema = Joi.object(base);

const answerSchema = Joi.object({
  ...base,
  turns: Joi.array()
    .items(
      Joi.object({
        question: Joi.string().trim().min(1).max(600).required(),
        answer: Joi.string().trim().min(1).max(2000).required(),
      }),
    )
    .max(9)
    .default([]),
  question: Joi.string().trim().min(1).max(600).required(),
  answer: Joi.string().trim().min(1).max(2000).required(),
});

router.get('/roadmaps', (_req, res) => {
  res.json({ data: interviewRoadmaps() });
});

router.post('/start', requireAuth, validate({ body: startSchema }), (req, res, next) => {
  try {
    const { roadmap, level, total } = req.body;
    const question = nextQuestion({ roadmap, level, total });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ question, index: 1, total });
  } catch (err) {
    next(err);
  }
});

router.post('/answer', requireAuth, validate({ body: answerSchema }), (req, res, next) => {
  try {
    const { roadmap, level, total, question, answer } = req.body;
    if (req.body.turns.length >= total) {
      throw ApiError.badRequest('interview_finished', 'This interview already has all its questions');
    }
    assertKnownQuestion(roadmap, question);
    const turns = [...req.body.turns, { question, answer }];
    res.setHeader('Cache-Control', 'no-store');
    if (turns.length >= total) {
      res.json({ done: true, review: reviewInterview({ roadmap, turns }) });
      return;
    }
    const next_ = nextQuestion({ roadmap, level, total, askedTexts: turns.map((t) => t.question) });
    res.json({ done: false, question: next_, index: turns.length + 1, total });
  } catch (err) {
    next(err);
  }
});

export default router;

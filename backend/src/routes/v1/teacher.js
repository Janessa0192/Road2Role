import { Router } from 'express';
import Joi from 'joi';
import config from '../../config.js';
import { loadTopic } from '../../lib/topicLookup.js';
import { toSegments } from '../../lib/contentText.js';
import { validate, common } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { getLesson } from '../../services/lessons.js';
import { findAnswer } from '../../services/retrieval.js';

/**
 * Voice teacher API. The content comes from the roadmap's own text stored in the database.
 *
 *   GET  /api/v1/teacher/status                      -> { source: 'roadmap-content', ai: false }
 *   GET  /api/v1/teacher/lesson?roadmap=&topic=      -> the lesson, split into short spoken segments
 *   POST /api/v1/teacher/ask                         -> answer to a learner's doubt (needs login)
 *
 * The browser does the actual speaking (Web Speech API); the server only decides WHAT to say.
 * With ?stream=true / stream:true the segments are sent as newline-delimited JSON events.
 */
const router = Router();

if (!config.isTest) {
  router.use(createRateLimiter({ windowMs: 60_000, max: config.teacherRateLimitMax, name: 'teacher' }));
}

const topicKeySchema = Joi.string().trim().max(300).required();

const lessonQuery = Joi.object({
  roadmap: common.slug.required(),
  topic: topicKeySchema,
  lang: Joi.string().valid('en').default('en'), // English only
  stream: Joi.boolean().default(false),
});

const askBody = Joi.object({
  roadmap: common.slug.required(),
  topic: topicKeySchema,
  question: Joi.string().trim().min(2).max(500).required(),
  lang: Joi.string().valid('en').default('en'),
  history: Joi.array().items(Joi.object({ role: Joi.string(), content: Joi.string().max(1500) })).max(6).default([]), // accepted, not needed
  stream: Joi.boolean().default(false),
});

function writeEvent(res, event) {
  if (!res.destroyed && !res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
}

function sendStream(res, meta, segments, doneExtra = {}) {
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  if (meta) writeEvent(res, { type: 'meta', lesson: { ...meta, segments: [] } });
  for (const text of segments) writeEvent(res, { type: 'segment', text });
  writeEvent(res, { type: 'done', ...doneExtra });
  res.end();
}

router.get('/status', (_req, res) => {
  res.json({ data: { ai: false, source: 'roadmap-content' } });
});

router.get('/lesson', validate({ query: lessonQuery }), (req, res, next) => {
  try {
    const { roadmap, topic, stream } = res.locals.validatedQuery;
    const lesson = getLesson(roadmap, topic);
    if (stream) {
      const { segments, ...meta } = lesson;
      sendStream(res, meta, segments);
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ data: lesson });
  } catch (err) {
    next(err);
  }
});

const NOT_FOUND_ANSWER = (roadmapTitle) =>
  `I could not find that in the ${roadmapTitle} notes. Try asking with the topic name, or open the free resources below this topic.`;

router.post('/ask', requireAuth, validate({ body: askBody }), (req, res, next) => {
  try {
    const { roadmap, topic, question, stream } = req.body;
    const t = loadTopic(roadmap, topic); // 404s for an unknown roadmap/topic
    const found = findAnswer(roadmap, question, topic);
    const answer = found
      ? `Here is what the roadmap says about ${found.title}. ${found.text}`
      : NOT_FOUND_ANSWER(t.roadmapTitle);
    if (stream) {
      sendStream(res, null, toSegments(answer, 6), { answer });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ data: { answer, topic: found ? { key: found.key, title: found.title } : null } });
  } catch (err) {
    next(err);
  }
});

export default router;

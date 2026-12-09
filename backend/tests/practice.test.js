import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { setupTestApp, seedContentFixture, signedInUser } from './helpers.js';
import { generateAllContent } from '../src/services/contentGenerator.js';

describe('practice quiz API (questions from the database, no AI)', () => {
  let app;
  let user;
  const slug = 'webbasics';

  beforeAll(async () => {
    app = setupTestApp();
    seedContentFixture(slug);
    generateAllContent({ roadmap: slug });
    user = await signedInUser(app, 'quizzer');
  });

  it('needs a signed-in learner', async () => {
    await request(app).post('/api/v1/quizzes/practice/start').send({ roadmap: slug }).expect(401);
  });

  it('starts a roadmap quiz without leaking the correct answers', async () => {
    const res = await user.post('/api/v1/quizzes/practice/start').send({ roadmap: slug, count: 5 }).expect(200);
    expect(res.body.source).toBe('roadmap');
    expect(res.body.questions).toHaveLength(5);
    const q = res.body.questions[0];
    expect(q.options).toHaveLength(4);
    expect(JSON.stringify(res.body)).not.toMatch(/correct|explanation/i);
  });

  it('a topic quiz uses that topic first and fills up with related questions', async () => {
    const res = await user.post('/api/v1/quizzes/practice/start').send({ roadmap: slug, topic: '100-html', count: 5 }).expect(200);
    expect(res.body.source).toBe('topic');
    expect(res.body.questions).toHaveLength(5);
    expect(res.body.questions.some((q) => q.topic_label === 'HTML')).toBe(true);
  });

  it('returns 404 for unknown roadmaps and topics', async () => {
    await user.post('/api/v1/quizzes/practice/start').send({ roadmap: 'nope' }).expect(404);
    await user.post('/api/v1/quizzes/practice/start').send({ roadmap: slug, topic: 'nope' }).expect(404);
  });

  it('checks an answer, explains it and records it for the weak-topics view', async () => {
    const start = await user.post('/api/v1/quizzes/practice/start').send({ roadmap: slug, topic: '101-css', count: 3 }).expect(200);
    const q = start.body.questions.find((x) => x.topic_label === 'CSS') || start.body.questions[0];
    const wrong = await user.post('/api/v1/quizzes/practice/check').send({ questionId: q.id, optionId: q.options[0].id }).expect(200);
    const right = await user.post('/api/v1/quizzes/practice/check').send({ questionId: q.id, optionId: wrong.body.correctOptionId }).expect(200);
    expect(right.body.correct).toBe(true);
    expect(right.body.explanation).toContain(right.body.correctOptionText);

    // answer the same topic wrongly twice more -> shows up as weak
    for (let i = 0; i < 2; i += 1) {
      const bad = q.options.find((o) => o.id !== wrong.body.correctOptionId);
      await user.post('/api/v1/quizzes/practice/check').send({ questionId: q.id, optionId: bad.id }).expect(200);
    }
    const weak = await user.get('/api/v1/me/weak-topics').expect(200);
    expect(weak.body.data.answered).toBeGreaterThanOrEqual(4);
    const topic = weak.body.data.topics.find((t) => t.topicKey === q.topic_key || t.topicLabel === q.topic_label);
    expect(topic).toBeTruthy();
    expect(topic.accuracy).toBeLessThan(100);
  });

  it('rejects an option that does not belong to the question', async () => {
    const start = await user.post('/api/v1/quizzes/practice/start').send({ roadmap: slug, count: 1 }).expect(200);
    await user.post('/api/v1/quizzes/practice/check').send({ questionId: start.body.questions[0].id, optionId: 9 }).expect(400);
  });
});

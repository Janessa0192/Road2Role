import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { setupTestApp, seedContentFixture, signedInUser } from './helpers.js';
import { query } from '../src/db/index.js';
import { generateAllContent } from '../src/services/contentGenerator.js';
import { SKIPPED } from '../src/services/interviewService.js';

describe('Interview API (questions + model answers from the database, no AI)', () => {
  let app;
  let user;
  const slug = 'webbasics';

  beforeAll(async () => {
    app = setupTestApp();
    seedContentFixture(slug);
    generateAllContent({ roadmap: slug });
    user = await signedInUser(app, 'candidate');
  });

  const modelOf = (q) => query.get('SELECT model_answer FROM interview_questions WHERE roadmap_slug = ? AND question_text = ?', slug, q).model_answer;

  it('lists the roadmaps that have enough questions', async () => {
    const res = await request(app).get('/api/v1/interview/roadmaps').expect(200);
    expect(res.body.data.map((r) => r.slug)).toContain(slug);
    expect(res.body.data.every((r) => r.questions >= 8)).toBe(true);
  });

  it('needs a signed-in learner', async () => {
    await request(app).post('/api/v1/interview/start').send({ roadmap: slug }).expect(401);
  });

  it('runs a full interview and reviews it against the model answers', async () => {
    const total = 3;
    const body = { roadmap: slug, level: 'fresher', total };
    let res = await user.post('/api/v1/interview/start').send(body).expect(200);
    expect(res.body).toMatchObject({ index: 1, total });
    const turns = [];
    let question = res.body.question;
    for (let i = 0; i < total; i += 1) {
      const answer = modelOf(question); // a perfect answer
      res = await user.post('/api/v1/interview/answer').send({ ...body, turns, question, answer }).expect(200);
      turns.push({ question, answer });
      if (i < total - 1) {
        expect(res.body.done).toBe(false);
        expect(turns.map((t) => t.question)).not.toContain(res.body.question); // never repeats
        question = res.body.question;
      }
    }
    expect(res.body.done).toBe(true);
    const review = res.body.review;
    expect(review.score).toBeGreaterThanOrEqual(8);
    expect(review.questions).toHaveLength(total);
    expect(review.questions[0].better_answer.length).toBeGreaterThan(20);
  });

  it('scores a wrong or skipped answer low', async () => {
    const body = { roadmap: slug, level: 'fresher', total: 3 };
    const { question } = (await user.post('/api/v1/interview/start').send(body).expect(200)).body;
    const turns = [{ question, answer: SKIPPED }];
    const second = (await user.post('/api/v1/interview/answer').send({ ...body, turns: [], question, answer: SKIPPED }).expect(200)).body.question;
    turns.push({ question: second, answer: 'banana pizza guitar holiday weather' });
    const third = (await user.post('/api/v1/interview/answer').send({ ...body, turns: [turns[0]], question: second, answer: turns[1].answer }).expect(200)).body.question;
    const done = await user.post('/api/v1/interview/answer').send({ ...body, turns, question: third, answer: SKIPPED }).expect(200);
    expect(done.body.review.score).toBeLessThanOrEqual(2);
    expect(done.body.review.questions[0].feedback).toMatch(/skipped/i);
    expect(done.body.review.improvements.join(' ')).toMatch(/skipped/i);
  });

  it('rejects questions that are not on the roadmap and too many questions', async () => {
    const body = { roadmap: slug, level: 'fresher', total: 3 };
    await user.post('/api/v1/interview/answer').send({ ...body, turns: [], question: 'Made up?', answer: 'x y z' }).expect(400);
    await user.post('/api/v1/interview/start').send({ ...body, roadmap: 'frontend', total: 10 }).expect(422);
  });
});

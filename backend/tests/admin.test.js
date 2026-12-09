import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { setupTestApp, seedContentFixture, signedInUser, client, adminCreds } from './helpers.js';
import { query } from '../src/db/index.js';
import { generateAllContent } from '../src/services/contentGenerator.js';

describe('admin content management', () => {
  let app;
  let admin;
  let learner;
  const slug = 'webbasics';

  beforeAll(async () => {
    app = setupTestApp();
    seedContentFixture(slug);
    generateAllContent({ roadmap: slug });
    admin = client(app);
    await admin.post('/api/v1/auth/login').send(adminCreds).expect(200);
    learner = await signedInUser(app, 'notadmin');
  });

  it('is closed to guests and normal learners', async () => {
    await request(app).get('/api/v1/admin/stats').expect(401);
    await learner.get('/api/v1/admin/stats').expect(403);
    await learner.delete('/api/v1/admin/mcq/1').expect(403);
  });

  it('shows counts per roadmap', async () => {
    const res = await admin.get('/api/v1/admin/stats').expect(200);
    expect(res.body.data.mcq).toBeGreaterThan(0);
    expect(res.body.data.perRoadmap.find((r) => r.slug === slug).interview).toBeGreaterThanOrEqual(6);
  });

  it('lists, searches, edits and hides MCQs', async () => {
    const list = await admin.get('/api/v1/admin/mcq').query({ roadmap: slug, limit: 5 }).expect(200);
    expect(list.body.data).toHaveLength(5);
    expect(list.body.meta.total).toBeGreaterThan(5);
    const q = list.body.data[0];

    const edited = await admin.patch(`/api/v1/admin/mcq/${q.id}`).send({ explanation: 'Edited by admin.' }).expect(200);
    expect(edited.body.data.explanation).toBe('Edited by admin.');
    await admin.patch(`/api/v1/admin/mcq/${q.id}`).send({ options: ['a', 'a', 'b', 'c'] }).expect(400);
    await admin.patch(`/api/v1/admin/mcq/${q.id}`).send({}).expect(400);

    await admin.delete(`/api/v1/admin/mcq/${q.id}`).expect(204);
    const active = await admin.get('/api/v1/admin/mcq').query({ roadmap: slug, search: 'Edited', status: 'active' }).expect(200);
    expect(active.body.data.find((x) => x.id === q.id)).toBeUndefined();
    const hidden = await admin.get('/api/v1/admin/mcq').query({ roadmap: slug, status: 'hidden' }).expect(200);
    expect(hidden.body.data.map((x) => x.id)).toContain(q.id);
    await admin.delete('/api/v1/admin/mcq/999999').expect(404);

    // a hidden question is never served in a quiz
    const user = await signedInUser(app, 'tester2');
    const quiz = await user.post('/api/v1/quizzes/practice/start').send({ roadmap: slug, count: 20 }).expect(200);
    expect(quiz.body.questions.map((x) => x.id)).not.toContain(q.id);
  });

  it('edits and hides interview questions', async () => {
    const list = await admin.get('/api/v1/admin/interview-questions').query({ roadmap: slug }).expect(200);
    const q = list.body.data[0];
    const res = await admin.patch(`/api/v1/admin/interview-questions/${q.id}`).send({ level: 'mid' }).expect(200);
    expect(res.body.data.level).toBe('mid');
    await admin.delete(`/api/v1/admin/interview-questions/${q.id}`).expect(204);
    expect(query.get('SELECT is_active FROM interview_questions WHERE id = ?', q.id).is_active).toBe(0);
  });

  it('generates missing content on demand', async () => {
    const res = await admin.post('/api/v1/admin/content/generate').send({ roadmap: slug }).expect(200);
    expect(res.body.data.roadmaps).toBe(1);
    await admin.post('/api/v1/admin/content/generate').send({ roadmap: 'nope' }).expect(404);
  });

  it('deleting a roadmap removes its questions too', async () => {
    await admin.delete(`/api/v1/roadmaps/${slug}`).expect(204);
    expect(query.get('SELECT COUNT(*) AS n FROM mcq_bank WHERE roadmap_slug = ?', slug).n).toBe(0);
    expect(query.get('SELECT COUNT(*) AS n FROM interview_questions WHERE roadmap_slug = ?', slug).n).toBe(0);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { setupTestApp, seedContentFixture, signedInUser } from './helpers.js';
import { query } from '../src/db/index.js';
import { cache } from '../src/lib/cache.js';
import { buildSegments } from '../src/services/lessons.js';

describe('voice teacher API (lessons built from the topic text, no AI)', () => {
  let app;
  let user;
  const slug = 'webbasics';

  beforeAll(async () => {
    app = setupTestApp();
    seedContentFixture(slug);
    user = await signedInUser(app, 'student');
  });

  it('reports that it runs on roadmap content', async () => {
    const res = await request(app).get('/api/v1/teacher/status').expect(200);
    expect(res.body.data).toEqual({ ai: false, source: 'roadmap-content' });
  });

  it('builds a lesson from the topic own text and saves it in the database', async () => {
    const res = await request(app).get('/api/v1/teacher/lesson').query({ roadmap: slug, topic: '100-html' }).expect(200);
    const lesson = res.body.data;
    expect(lesson.mode).toBe('content');
    expect(lesson.segments[0]).toMatch(/learn about HTML/);
    expect(lesson.segments.join(' ')).toContain('HyperText Markup Language');
    expect(lesson.segments.at(-1)).toMatch(/ask me/i);
    expect(query.get('SELECT COUNT(*) AS n FROM teacher_lessons WHERE roadmap_slug = ? AND topic_key = ?', slug, '100-html').n).toBe(1);

    // served from the saved copy after the memory cache is gone
    cache.clear();
    const again = await request(app).get('/api/v1/teacher/lesson').query({ roadmap: slug, topic: '100-html' }).expect(200);
    expect(again.body.data.segments).toEqual(lesson.segments);
  });

  it('streams the lesson as NDJSON (meta, segments, done)', async () => {
    const res = await request(app).get('/api/v1/teacher/lesson').query({ roadmap: slug, topic: '101-css', stream: true }).expect(200);
    const events = res.text.trim().split('\n').map((l) => JSON.parse(l));
    expect(events[0].type).toBe('meta');
    expect(events.filter((e) => e.type === 'segment').length).toBeGreaterThan(2);
    expect(events.at(-1).type).toBe('done');
  });

  it('404 for an unknown topic or roadmap, 400 for another language', async () => {
    await request(app).get('/api/v1/teacher/lesson').query({ roadmap: slug, topic: 'zzz' }).expect(404);
    await request(app).get('/api/v1/teacher/lesson').query({ roadmap: 'zzz', topic: '100-html' }).expect(404);
    await request(app).get('/api/v1/teacher/lesson').query({ roadmap: slug, topic: '100-html', lang: 'hi' }).expect(400);
  });

  it('answers a doubt from the roadmap content', async () => {
    const res = await user.post('/api/v1/teacher/ask').send({ roadmap: slug, topic: '100-html', question: 'What is DNS?' }).expect(200);
    expect(res.body.data.topic.title).toBe('DNS');
    expect(res.body.data.answer).toMatch(/domain names/i);
  });

  it('says so when the content has no answer, and needs login', async () => {
    const res = await user.post('/api/v1/teacher/ask').send({ roadmap: slug, topic: '100-html', question: 'How do penguins fly?' }).expect(200);
    expect(res.body.data.topic).toBeNull();
    expect(res.body.data.answer).toMatch(/could not find/i);
    await request(app).post('/api/v1/teacher/ask').send({ roadmap: slug, topic: '100-html', question: 'What is DNS?' }).expect(401);
  });

  it('buildSegments mentions sub-topics and resources', () => {
    const s = buildSegments({
      roadmapTitle: 'Web',
      title: 'HTML',
      overview: 'HTML structures pages.',
      resources: [{ type: 'video' }, { type: 'article' }],
      children: ['Forms', 'Tables'],
    });
    expect(s.join(' ')).toContain('Forms and Tables'.replace(' and ', ', and '));
    expect(s.join(' ')).toMatch(/2 free resources, including 1 video/);
  });
});

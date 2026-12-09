import request from 'supertest';
import { migrate } from '../src/db/migrate.js';
import { query } from '../src/db/index.js';
import { seedAdmin } from '../src/db/seed.js';
import { cache } from '../src/lib/cache.js';
import { createApp } from '../src/app.js';

/** Migrates the in-memory DB, seeds fixtures + admin, returns an express app. */
export function setupTestApp() {
  migrate();
  cache.clear();
  seedFixtures();
  seedAdmin();
  return createApp();
}

function insertRoadmap(r) {
  query.run(
    `INSERT INTO roadmaps (slug, title, brief_title, description, category, difficulty, tag,
                           order_index, is_forkable, has_topics, article_md, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    r.slug,
    r.title,
    r.title,
    r.description,
    r.category,
    r.difficulty,
    r.tag,
    r.order_index,
    r.articleMd || null,
    r.image_url || null,
  );
}

export function seedFixtures() {
  if (query.get('SELECT COUNT(*) AS c FROM roadmaps').c > 0) return;

  [
    {
      slug: 'frontend',
      title: 'Frontend Developer',
      description: 'Step by step guide to become a frontend developer',
      category: 'role',
      difficulty: 'beginner',
      tag: 'web',
      order_index: 1,
      articleMd: '# Frontend Development\n\nFrontend is the craft of building web UIs.',
    },
    {
      slug: 'react',
      title: 'React Developer',
      description: 'Step by step guide to become a React developer',
      category: 'framework',
      difficulty: 'intermediate',
      tag: 'web',
      order_index: 2,
    },
    {
      slug: 'python',
      title: 'Python Developer',
      description: 'Step by step guide to become a Python developer',
      category: 'language',
      difficulty: 'beginner',
      tag: 'general',
      order_index: 3,
    },
  ].forEach(insertRoadmap);

  query.run(
    `INSERT INTO roadmap_topics (roadmap_slug, topic_key, label, order_index, content_md)
     VALUES ('frontend', '100-internet', 'Internet', 1, '# Internet\n\nHow the internet works.')`,
  );
  query.run(
    `INSERT INTO roadmap_topics (roadmap_slug, topic_key, label, order_index, content_md)
     VALUES ('frontend', '101-html', 'HTML', 2, '# HTML\n\nThe backbone of the web.')`,
  );
  query.run(
    `INSERT INTO topic_articles (roadmap_slug, topic_key, article_key, title, content_md, order_index)
     VALUES ('frontend', '100-internet', '100-how-does-the-internet-work',
             'How does the Internet work?',
             '# Internet\n\n[Packets, routers and protocols.](https://example.com)', 1)`,
  );
}

/** Fresh, cookie preserving supertest agent. */
export function client(app) {
  return request.agent(app);
}

export const adminCreds = { identifier: 'admin', password: 'Admin@12345' };

/**
 * A small roadmap with real-looking topic text, enough for the content generator
 * (needs several topics with a full sentence each). Returns its slug.
 */
export function seedContentFixture(slug = 'webbasics') {
  if (query.get('SELECT 1 AS ok FROM roadmaps WHERE slug = ?', slug)) return slug;
  insertRoadmap({
    slug,
    title: 'Web Basics Roadmap',
    description: 'Fixture roadmap for content tests',
    category: 'role',
    difficulty: 'beginner',
    tag: 'web',
    order_index: 9,
  });
  const topics = [
    ['100-html', 'HTML', 'HTML stands for HyperText Markup Language and it gives structure to every web page. Browsers read HTML to build the page.'],
    ['101-css', 'CSS', 'CSS is the language used to style the layout, colours and fonts of a web page. It separates design from structure.'],
    ['102-javascript', 'JavaScript', 'JavaScript is a programming language that makes web pages interactive in the browser. It can also run on servers.'],
    ['103-git', 'Git', 'Git is a distributed version control system that tracks changes in source code over time. Developers use Git to work together.'],
    ['104-http', 'HTTP', 'HTTP is the protocol that browsers and servers use to exchange web pages and data. Every request has a method and a status code.'],
    ['105-dns', 'DNS', 'DNS translates human friendly domain names into the numeric IP addresses of servers. Without DNS you would type numbers.'],
    ['106-npm', 'npm', 'npm is the package manager that installs and shares JavaScript libraries for projects. It reads the package.json file.'],
    ['107-api', 'APIs', 'An API is a set of rules that lets two programs talk to each other and share data. REST is a popular style of API.'],
  ];
  topics.forEach(([key, label, md], i) => {
    query.run(
      `INSERT INTO roadmap_topics (roadmap_slug, topic_key, label, order_index, content_md) VALUES (?, ?, ?, ?, ?)`,
      slug, key, label, i + 1, `# ${label}\n\n${md}\n\nVisit the following resources to learn more:\n\n- [@article@Docs](https://example.com/${key})\n`,
    );
  });
  return slug;
}

/** Registers a fresh learner and returns a signed-in agent. */
export async function signedInUser(app, name = 'learner1') {
  const agent = client(app);
  await agent
    .post('/api/v1/auth/register')
    .send({ email: `${name}@example.com`, username: name, password: 'password123' })
    .expect(201);
  return agent;
}

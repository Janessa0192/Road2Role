import { query } from '../db/index.js';
import { cache } from '../lib/cache.js';
import config from '../config.js';
import { plainText, toSegments } from '../lib/contentText.js';
import { loadTopic } from '../lib/topicLookup.js';

/**
 * Voice teacher lessons - built from the topic's OWN text with a fixed template, no AI.
 *
 *   1. hello + topic name           (fixed sentence)
 *   2. the topic's text             (read as written, cut into short spoken segments)
 *   3. the sub-topics inside it     (from the roadmap diagram)
 *   4. where to go deeper           (how many free resources are listed)
 *   5. goodbye                      (fixed sentence)
 *
 * The finished lesson is saved in the teacher_lessons table, so it is built once per topic.
 * Bump TEMPLATE_VERSION when the template changes: older saved lessons are then rebuilt.
 */
export const TEMPLATE_VERSION = 1;
const MAX_BODY_SEGMENTS = 8;
const MAX_CHILDREN = 6;

const list = (items) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;

export function buildSegments(topic) {
  const { roadmapTitle, title, overview, resources, children } = topic;
  const segments = [`Hello! Today we will learn about ${title}, from the ${roadmapTitle} roadmap.`];

  const body = toSegments(plainText(overview), MAX_BODY_SEGMENTS);
  if (body.length) segments.push(...body);
  else segments.push(`There is no written overview for ${title} yet, so please open the resources listed below this topic.`);

  if (children.length) {
    const shown = children.slice(0, MAX_CHILDREN);
    const more = children.length > shown.length ? ' and more' : '';
    segments.push(`Inside ${title} you will also meet: ${list(shown)}${more}.`);
  }

  const curated = resources.filter((r) => !r.generated);
  const videos = curated.filter((r) => r.type === 'video').length;
  if (curated.length) {
    const videoPart = videos ? `, including ${videos} ${videos === 1 ? 'video' : 'videos'}` : '';
    segments.push(`Below this topic you will find ${curated.length} free ${curated.length === 1 ? 'resource' : 'resources'}${videoPart}. Open them to go deeper.`);
  } else {
    segments.push('Below this topic you will find search links for videos and articles to go deeper.');
  }

  segments.push(`That was the overview of ${title}. If you have a doubt, ask me using the box below.`);
  return segments;
}

/** The saved lesson of a topic (built and saved on first use). Throws 404 for an unknown roadmap/topic. */
export function getLesson(slug, topicKey) {
  const cacheKey = `teacher:lesson:${slug}:${topicKey}`;
  const hot = cache.get(cacheKey);
  if (hot) return hot;

  const topic = loadTopic(slug, topicKey); // 404s for unknown roadmap/topic
  const saved = query.get(
    'SELECT segments_json FROM teacher_lessons WHERE roadmap_slug = ? AND topic_key = ? AND template_version = ?',
    slug,
    topicKey,
    TEMPLATE_VERSION,
  );
  let segments = saved ? JSON.parse(saved.segments_json) : null;
  if (!segments) {
    segments = buildSegments(topic);
    query.run(
      `INSERT INTO teacher_lessons (roadmap_slug, topic_key, template_version, segments_json)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(roadmap_slug, topic_key)
       DO UPDATE SET template_version = excluded.template_version, segments_json = excluded.segments_json,
                     created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      slug,
      topicKey,
      TEMPLATE_VERSION,
      JSON.stringify(segments),
    );
  }
  const lesson = { topic: topicKey, title: topic.title, roadmap: slug, lang: 'en', mode: 'content', segments };
  cache.set(cacheKey, lesson, config.teacherLessonTtl);
  return lesson;
}

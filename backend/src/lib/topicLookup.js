import { query } from '../db/index.js';
import { ApiError } from '../middleware/error.js';
import { resolveTopic } from './topicContent.js';
import { humanize, plainText } from './contentText.js';
import { pickLabel } from './roadmapItems.js';

/**
 * Roadmap title + topic title + the topic's own text (+ resources and sub-topics) for one topic,
 * or throws 404. Used by the voice teacher.
 */
export function loadTopic(slug, topicKey) {
  const roadmap = query.get('SELECT title, layout_json FROM roadmaps WHERE slug = ?', slug);
  if (!roadmap) throw ApiError.notFound('roadmap_not_found', 'Roadmap not found');

  let label = null;
  let layout = null;
  if (roadmap.layout_json) {
    try {
      layout = JSON.parse(roadmap.layout_json);
      label = (layout.nodes || []).find((n) => n.type === 'topic' && n.key === topicKey)?.label || null;
    } catch {
      /* broken layout json -> fall through */
    }
  }
  const row = query.get('SELECT label, content_md FROM roadmap_topics WHERE roadmap_slug = ? AND topic_key = ?', slug, topicKey);
  if (!label && row) label = row.label;
  if (!label && !roadmap.layout_json) throw ApiError.notFound('topic_not_found', 'Topic not found on this roadmap');

  const resolved = resolveTopic(slug, roadmap.title, topicKey, label || humanize(topicKey));
  const overview = resolved.description || row?.content_md || '';
  const title = pickLabel(label || humanize(topicKey), topicKey, plainText(overview)) || label || humanize(topicKey);

  // sub-topics = the boxes one level below this one in the diagram (or the stored sub-topic articles)
  let children = [];
  const depth = topicKey.split(':').length;
  if (layout) {
    children = (layout.nodes || [])
      .filter((n) => n.type === 'topic' && n.key.startsWith(`${topicKey}:`) && n.key.split(':').length === depth + 1)
      .map((n) => n.label);
  }
  if (!children.length) {
    children = query
      .all('SELECT title FROM topic_articles WHERE roadmap_slug = ? AND topic_key = ? ORDER BY order_index', slug, topicKey)
      .map((a) => a.title);
  }
  children = [...new Set(children.map((c) => c.replace(/\s*\?+\s*$/, '').trim()).filter(Boolean))];

  return { roadmapTitle: roadmap.title, title, overview, resources: resolved.resources || [], children };
}

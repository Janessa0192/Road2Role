import { query } from '../db/index.js';
import { resolveTopic, isLinkBox } from './topicContent.js';
import { plainText, humanize } from './contentText.js';
import { tokenize } from './textMatch.js';

/** True when at least one real word of the label is used in the topic's text. */
function supports(label, text) {
  const words = new Set(tokenize(text));
  return tokenize(label).some((w) => words.has(w));
}

/**
 * A few diagram boxes carry the wrong name (two boxes called "Parcel", the second one is really "Vite").
 * The topic's text tells the truth: keep the stored label if the text talks about it, otherwise try the
 * name in the topic key ("...:vite" -> "Vite"). Returns null when neither fits (the topic is then not used
 * for questions, so we never ask something that does not match its answer).
 */
export function pickLabel(label, key, text) {
  if (supports(label, text)) return label;
  const fromKey = humanize(key);
  return fromKey && supports(fromKey, text) ? fromKey : null;
}

/**
 * Every topic of a roadmap together with its text. This is the single source for
 * the MCQ generator, the interview generator and the doubt search.
 *
 * topic text = the roadmap's own markdown content (falls back to what is stored in the DB).
 */
export function loadRoadmapItems(slug) {
  const roadmap = query.get('SELECT slug, title FROM roadmaps WHERE slug = ?', slug);
  if (!roadmap) return null;
  const rows = query.all(
    'SELECT topic_key, label, content_md FROM roadmap_topics WHERE roadmap_slug = ? ORDER BY order_index, id',
    slug,
  );
  const items = [];
  for (const row of rows) {
    if (isLinkBox(row.topic_key) || !row.label) continue;
    const resolved = resolveTopic(slug, roadmap.title, row.topic_key, row.label);
    const md = resolved.description || row.content_md || '';
    const parts = row.topic_key.split(':');
    const text = plainText(md);
    const label = pickLabel(row.label.trim(), row.topic_key, text);
    if (!label) continue;
    items.push({
      key: row.topic_key,
      label,
      md,
      text,
      depth: parts.length,
      section: parts[0],
      resources: resolved.resources,
    });
  }
  return { roadmap, items };
}

import { loadRoadmapItems } from '../lib/roadmapItems.js';
import { splitSentences } from '../lib/contentText.js';
import { tokenize, buildIdf } from '../lib/textMatch.js';

/**
 * Doubt search for the voice teacher: finds the topic of the roadmap whose own text best matches the
 * learner's question (TF-IDF word weights, topic-name matches count extra). No AI - the answer is
 * the topic's own text, so the teacher can only say what the roadmap content really says.
 */
const indexes = new Map(); // roadmap slug -> { docs, idf }
const MIN_COVERAGE = 0.5; // at least half of the question's real words must be found in the topic
const TITLE_BONUS = 0.5;
const CURRENT_TOPIC_BONUS = 1.25;
const ANSWER_MAX_CHARS = 450;

export function clearRetrievalIndex(slug) {
  if (slug) indexes.delete(slug);
  else indexes.clear();
}

function indexFor(slug) {
  if (indexes.has(slug)) return indexes.get(slug);
  const loaded = loadRoadmapItems(slug);
  const docs = (loaded?.items || [])
    .filter((i) => i.text.length >= 40)
    .map((i) => ({ item: i, terms: new Set(tokenize(`${i.label} ${i.text}`)), titleTerms: new Set(tokenize(i.label)) }));
  const idf = buildIdf((loaded?.items || []).map((i) => `${i.label} ${i.text}`));
  const index = { docs, idf };
  indexes.set(slug, index);
  return index;
}

/** @returns {{ title:string, key:string, text:string } | null} */
export function findAnswer(slug, question, currentKey) {
  const { docs, idf } = indexFor(slug);
  const queryTerms = [...new Set(tokenize(question))];
  if (!queryTerms.length || !docs.length) return null;
  const total = queryTerms.reduce((s, t) => s + idf(t), 0);

  let best = null;
  for (const doc of docs) {
    let matched = 0;
    let titleHits = 0;
    for (const term of queryTerms) {
      if (!doc.terms.has(term)) continue;
      matched += idf(term);
      if (doc.titleTerms.has(term)) titleHits += 1;
    }
    if (!matched || matched / total < MIN_COVERAGE) continue;
    const score = matched * (1 + TITLE_BONUS * titleHits) * (doc.item.key === currentKey ? CURRENT_TOPIC_BONUS : 1);
    if (!best || score > best.score) best = { score, doc };
  }
  if (!best) return null;

  let text = '';
  for (const s of splitSentences(best.doc.item.text)) {
    if (`${text} ${s}`.trim().length > ANSWER_MAX_CHARS && text) break;
    text = `${text} ${s}`.trim();
  }
  return { title: best.doc.item.label, key: best.doc.item.key, text };
}

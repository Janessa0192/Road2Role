import { query } from '../db/index.js';
import { loadRoadmapItems } from '../lib/roadmapItems.js';
import { splitSentences, isUsableSentence, seededRandom, shuffled } from '../lib/contentText.js';
import { loadQuestionGroups } from '../lib/questionGroups.js';

/**
 * Builds practice MCQs and interview questions from the roadmap content that is already
 * in the database. It uses fixed rules (templates), NOT an AI, so the same content always
 * gives the same questions and every question can be traced back to a topic's own text.
 *
 *   MCQ (one question per good sentence of a topic, up to MAX_MCQ_PER_TOPIC)
 *     - the topic name appears in the sentence -> "Fill in the blank": the name is hidden
 *     - otherwise                              -> "Which topic does this describe?"
 *     wrong options are other topic names of the SAME roadmap (2 from the same section)
 *
 *   Interview (question + model answer)
 *     - real Q&A shipped in src/data/question-groups   (source = question_group)
 *     - one question per topic, model answer = the topic's own text (source = topic)
 */
export const MAX_MCQ_PER_TOPIC = 3;
const MIN_LABEL = 2;
const MAX_LABEL = 60;
const OPTION_COUNT = 4;
const MODEL_ANSWER_MAX = 600;
// a sentence that points at something else ("This is ...", "see below") cannot stand alone as a question
const NOT_SELF_CONTAINED = /^(this|these|it|they|its|that|those|such|there|he|she)\b|\b(above|below|following|previous|earlier)\b/i;

const cleanLabel = (label) => label.replace(/\s*\?+\s*$/, '').trim();
// navigation boxes of the diagrams that are not real concepts
const GENERIC_LABELS = new Set(
  ['learn the basics', 'bonus content', 'other', 'others', 'basics', 'introduction', 'prerequisites', 'conclusion', 'next steps', 'resources', 'overview', 'getting started'],
);
/** Usable as an answer or a wrong option: a real, readable concept name that has text of its own. */
function isGoodLabel(item) {
  const c = item.clean;
  return (
    c.length >= MIN_LABEL &&
    c.length <= MAX_LABEL &&
    !/^\d+-/.test(c) &&
    !c.includes(':') &&
    !GENERIC_LABELS.has(c.toLowerCase()) &&
    item.text.length >= 40
  );
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim();
const labelRegex = (label) => new RegExp(`(?<![A-Za-z0-9])${escapeRe(label)}(?![A-Za-z0-9])`, 'gi');

/* ------------------------------------------------------------------ MCQs --- */

function pickDistractors(item, pool, sentence, rand) {
  const lowerSentence = sentence.toLowerCase();
  const ok = pool.filter((p) => {
    if (p.key === item.key) return false;
    const a = norm(p.clean);
    const b = norm(item.clean);
    if (!a || a === b || a.includes(b) || b.includes(a)) return false; // "CSS" vs "CSS Grid"
    return !lowerSentence.includes(p.clean.toLowerCase()); // never offer a name the question already shows
  });
  const unique = [];
  const seen = new Set();
  for (const p of ok) {
    const k = norm(p.clean);
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(p);
    }
  }
  // 2 options from the neighbourhood of the topic in the roadmap (they look believable),
  // the rest from anywhere in the roadmap
  const byDistance = [...unique].sort((a, b) => Math.abs(a.idx - item.idx) - Math.abs(b.idx - item.idx));
  const near = shuffled(byDistance.slice(0, 12), rand).slice(0, 2);
  const far = shuffled(byDistance.filter((p) => !near.includes(p)), rand);
  return [...near, ...far].slice(0, OPTION_COUNT - 1).map((p) => p.clean);
}

function buildMcq(item, sentence, index, pool) {
  if (!isGoodLabel(item)) return null;
  const rand = seededRandom(`${item.key}|${index}|${sentence}`);
  const distractors = pickDistractors(item, pool, sentence, rand);
  if (distractors.length < OPTION_COUNT - 1) return null;

  const re = labelRegex(item.clean);
  const hasLabel = re.test(sentence);
  if (!hasLabel && NOT_SELF_CONTAINED.test(sentence)) return null;
  const kind = hasLabel ? 'cloze' : 'definition';
  const question = hasLabel
    ? `Fill in the blank: ${sentence.replace(labelRegex(item.clean), '_____')}`
    : `Which topic does this describe? "${sentence}"`;

  const options = shuffled([item.clean, ...distractors], rand);
  const rest = splitSentences(item.text).filter((s) => s !== sentence && isUsableSentence(s));
  const explanation = `The answer is ${item.clean}. ${[sentence, ...rest].slice(0, 2).join(' ')}`.slice(0, 400);
  return { kind, question, options, correct: options.indexOf(item.clean), explanation };
}

export function generateMcqs(slug) {
  const loaded = loadRoadmapItems(slug);
  if (!loaded) return { roadmap: slug, topics: 0, created: 0 };
  const items = loaded.items.map((i, idx) => ({ ...i, idx, clean: cleanLabel(i.label) }));
  const pool = items.filter(isGoodLabel);
  let created = 0;
  query.tx(() => {
    for (const item of items) {
      const sentences = splitSentences(item.text).filter((s) => isUsableSentence(s)).slice(0, MAX_MCQ_PER_TOPIC);
      sentences.forEach((sentence, index) => {
        const q = buildMcq(item, sentence, index, pool);
        if (!q) return;
        const res = query.run(
          `INSERT OR IGNORE INTO mcq_bank
             (roadmap_slug, topic_key, topic_label, kind, question_text, options_json, correct_index, explanation)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          slug,
          item.key,
          item.clean,
          q.kind,
          q.question,
          JSON.stringify(q.options),
          q.correct,
          q.explanation,
        );
        created += res.changes;
      });
    }
  });
  return { roadmap: slug, topics: items.length, created };
}

/* ------------------------------------------------------------- interview --- */

const QUESTION_STYLE = /^(what|how|why|when|which|where|who|can|do|does|is|are)\b/i;

function interviewQuestion(item, roadmapTitle, rand) {
  const raw = item.label.trim();
  if (QUESTION_STYLE.test(raw) || raw.endsWith('?')) return `${cleanLabel(raw)}?`; // the label already is a question
  const area = roadmapTitle.replace(/\s*(roadmap|developer)\s*$/i, '').trim() || roadmapTitle;
  const templates = [
    `What is ${raw}? Explain it briefly.`,
    `Can you explain ${raw} in simple words?`,
    `Why is ${raw} important in ${area}?`,
  ];
  return templates[Math.floor(rand() * templates.length)];
}

/** Deeper boxes of the roadmap diagram are treated as more advanced questions. */
const levelForDepth = (depth) => (depth <= 1 ? 'fresher' : depth === 2 ? 'junior' : 'mid');

export function generateInterviewFromTopics(slug) {
  const loaded = loadRoadmapItems(slug);
  if (!loaded) return { roadmap: slug, created: 0 };
  let created = 0;
  query.tx(() => {
    for (const item of loaded.items) {
      const sentences = splitSentences(item.text).filter((s) => s.length >= 25 && /[.!?]$/.test(s));
      let answer = '';
      for (const s of sentences) {
        if (`${answer} ${s}`.trim().length > MODEL_ANSWER_MAX) break;
        answer = `${answer} ${s}`.trim();
      }
      if (answer.length < 60) continue;
      const rand = seededRandom(`iv|${slug}|${item.key}`);
      const res = query.run(
        `INSERT OR IGNORE INTO interview_questions
           (roadmap_slug, topic_key, level, question_text, model_answer, source)
         VALUES (?, ?, ?, ?, ?, 'topic')`,
        slug,
        item.key,
        levelForDepth(item.depth),
        interviewQuestion(item, loaded.roadmap.title, rand),
        answer,
      );
      created += res.changes;
    }
  });
  return { roadmap: slug, created };
}

export function importQuestionGroups() {
  const known = new Set(query.all('SELECT slug FROM roadmaps').map((r) => r.slug));
  let created = 0;
  query.tx(() => {
    for (const q of loadQuestionGroups()) {
      if (!known.has(q.roadmap)) continue;
      const res = query.run(
        `INSERT OR IGNORE INTO interview_questions
           (roadmap_slug, topic_key, level, question_text, model_answer, source)
         VALUES (?, NULL, ?, ?, ?, 'question_group')`,
        q.roadmap,
        q.level,
        q.question,
        q.answer,
      );
      created += res.changes;
    }
  });
  return created;
}

/* ------------------------------------------------------------------- all --- */

/**
 * Safe to run again and again: existing rows (including edited or hidden ones) are never
 * touched, only missing questions are added.
 * @param {{ roadmap?: string }} [opts] limit the work to one roadmap
 */
export function generateAllContent({ roadmap } = {}) {
  const slugs = roadmap
    ? [roadmap]
    : query.all('SELECT slug FROM roadmaps ORDER BY slug').map((r) => r.slug);
  let mcq = 0;
  let interview = 0;
  for (const slug of slugs) {
    mcq += generateMcqs(slug).created;
    interview += generateInterviewFromTopics(slug).created;
  }
  const curated = importQuestionGroups();
  return { roadmaps: slugs.length, mcq, interview: interview + curated, curatedInterview: curated };
}

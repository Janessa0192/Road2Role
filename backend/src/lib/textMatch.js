/**
 * Answer matching for the mock interview - plain information retrieval, no AI.
 *
 *   1. both texts are cut into words, common words are dropped and endings are trimmed
 *      ("managing", "managed", "manages" -> "manag")
 *   2. IMPORTANT words of the model answer are the ones that are rare across all model
 *      answers (TF-IDF weight)
 *   3. coverage   = how much of that weight the learner's answer contains
 *      similarity = cosine similarity between the two TF-IDF vectors
 *   4. score (0-10) = 70% coverage + 30% similarity. An answer that covers about 70% of
 *      the important words already gets full marks (nobody repeats a textbook).
 */
const STOPWORDS = new Set(
  `a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not of off on once only or other our out over own same she should so some such than that the their theirs them then there these they this those through to too under until up us very was we were what when where which while who whom why will with would you your yours often use used using like get gets make makes one two may might need needs`.split(
    /\s+/,
  ),
);

export function stem(word) {
  let w = word;
  if (w.length > 5 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  for (const suffix of ['ations', 'ation', 'ings', 'ing', 'ers', 'er', 'ed', 'es', 'ly', 's']) {
    if (w.length - suffix.length >= 3 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  return w;
}

export function tokenize(text) {
  return (String(text || '').toLowerCase().match(/[a-z0-9][a-z0-9+#.]*[a-z0-9+#]|[a-z0-9]/g) || [])
    .map((t) => t.replace(/\.+$/, ''))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .map(stem);
}

function termCounts(tokens) {
  const counts = new Map();
  for (const t of tokens) counts.set(t, (counts.get(t) || 0) + 1);
  return counts;
}

/** Inverse document frequency over a list of texts. */
export function buildIdf(texts) {
  const df = new Map();
  for (const text of texts) {
    for (const term of new Set(tokenize(text))) df.set(term, (df.get(term) || 0) + 1);
  }
  const n = texts.length;
  const idf = (term) => Math.log((n + 1) / ((df.get(term) || 0) + 1)) + 1;
  return idf;
}

const KEYWORDS_PER_ANSWER = 12;

/** The most important words of a model answer, best first. */
export function keywordsOf(modelAnswer, idf, limit = KEYWORDS_PER_ANSWER) {
  const counts = termCounts(tokenize(modelAnswer));
  return [...counts.entries()]
    .map(([term, tf]) => ({ term, weight: (1 + Math.log(tf)) * idf(term) }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit);
}

function cosine(a, b, idf) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [t, tf] of a) {
    const w = (1 + Math.log(tf)) * idf(t);
    na += w * w;
    if (b.has(t)) dot += w * (1 + Math.log(b.get(t))) * idf(t);
  }
  for (const [t, tf] of b) {
    const w = (1 + Math.log(tf)) * idf(t);
    nb += w * w;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const FULL_MARKS_AT = 0.7;
const MIN_WORDS = 4;

/**
 * @returns {{ score:number, coverage:number, similarity:number, matched:string[], missing:string[] }}
 *          matched / missing are the model answer's key words (as written in the model answer)
 */
export function scoreAnswer(answer, modelAnswer, idf) {
  const answerTokens = tokenize(answer);
  const modelTokens = tokenize(modelAnswer);
  const keywords = keywordsOf(modelAnswer, idf);
  const have = new Set(answerTokens);

  // show the learner real words, not word stems
  const display = new Map();
  for (const raw of String(modelAnswer).toLowerCase().match(/[a-z0-9][a-z0-9+#.]*[a-z0-9+#]|[a-z0-9]/g) || []) {
    const t = stem(raw.replace(/\.+$/, ''));
    if (!display.has(t)) display.set(t, raw.replace(/\.+$/, ''));
  }

  const total = keywords.reduce((sum, k) => sum + k.weight, 0) || 1;
  const hit = keywords.filter((k) => have.has(k.term));
  const coverage = hit.reduce((sum, k) => sum + k.weight, 0) / total;
  const similarity = cosine(termCounts(answerTokens), termCounts(modelTokens), idf);

  const raw = 0.7 * coverage + 0.3 * similarity;
  let score = Math.round(10 * Math.min(1, raw / FULL_MARKS_AT));
  if (answerTokens.length < MIN_WORDS) score = Math.min(score, 2); // one-word answers cannot be a full answer

  const word = (k) => display.get(k.term) || k.term;
  return {
    score,
    coverage,
    similarity,
    matched: hit.map(word),
    missing: keywords.filter((k) => !have.has(k.term)).map(word),
  };
}

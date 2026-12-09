/**
 * Small text helpers shared by the content engine (MCQs, interview, voice teacher).
 * They turn the roadmap markdown into clean plain sentences.
 */

const LINK_LINE_RE = /^\s*[-*+]\s+.*\[[^\]\n]+\]\(https?:\/\/[^)\s]+\).*$/;
const INTRO_LINE_RE = /^\s*visit the following resources.*$/i;

/** Markdown -> plain text that sounds natural when read aloud. */
export function toSpeakable(md) {
  return String(md || '')
    .replace(/\r/g, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[*_`~>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Raw topic markdown -> plain text without the title, resource bullets and "Visit the following..." line. */
export function plainText(md) {
  const kept = String(md || '')
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => !LINK_LINE_RE.test(l) && !INTRO_LINE_RE.test(l) && !/^\s*<[^>]+>\s*$/.test(l) && !/^\s{0,3}#{1,6}\s/.test(l))
    .join('\n')
    .replace(/^\s*---[\s\S]*?---\s*/, '') // front matter
    ;
  return toSpeakable(kept);
}

const ABBREVIATIONS = /\b(e\.g|i\.e|etc|vs|approx|fig|no|dr|mr|mrs)\./gi;

/** Splits plain text into sentences (keeps "e.g." and "3.5" together). */
export function splitSentences(text) {
  const safe = String(text || '').replace(ABBREVIATIONS, (m) => m.replaceAll('.', '\u0001'));
  return safe
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.replace(/\u0001/g, '.').trim())
    .filter(Boolean);
}

/** A sentence is good enough for a question when it is a complete, clean statement. */
export function isUsableSentence(s, { min = 40, max = 240 } = {}) {
  if (s.length < min || s.length > max) return false;
  if (s.split(/\s+/).length < 6) return false;
  if (!/^[A-Z]/.test(s) || !/[.!?]$/.test(s)) return false;
  if (/[?:]$/.test(s) || /https?:|www\.|[[\]{}<>]/.test(s)) return false;
  return true;
}

export function usableSentences(md, opts) {
  return splitSentences(plainText(md)).filter((s) => isUsableSentence(s, opts));
}

/** Groups sentences into segments of ~2 sentences / ~260 chars so captions stay short. */
export function toSegments(text, maxSegments = 14) {
  const sentences = splitSentences(text);
  const segments = [];
  let current = '';
  for (const s of sentences) {
    if (current && `${current} ${s}`.length > 260) {
      segments.push(current);
      current = s;
    } else {
      current = current ? `${current} ${s}` : s;
    }
  }
  if (current) segments.push(current);
  return segments.slice(0, maxSegments);
}

export function humanize(key) {
  const last = String(key).split(':').pop().replace(/@.*$/, '').replace(/^\d+-/, '');
  return last.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Small deterministic random generator, so the same content always gives the same questions. */
export function seededRandom(seedText) {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

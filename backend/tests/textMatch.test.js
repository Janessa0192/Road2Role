import { describe, it, expect } from 'vitest';
import { tokenize, stem, buildIdf, scoreAnswer } from '../src/lib/textMatch.js';

const MODEL =
  'A closure is a function that remembers the variables of the scope where it was created, even after that outer function has finished running.';
const OTHER = [
  'A promise represents the eventual result of an asynchronous operation.',
  'The event loop lets JavaScript handle callbacks without blocking the main thread.',
  'Hoisting moves declarations to the top of their scope before the code runs.',
  MODEL,
];
const idf = buildIdf(OTHER);

describe('textMatch', () => {
  it('drops common words and trims endings', () => {
    expect(tokenize('The functions are managing the variables')).toEqual(['function', 'manag', 'variabl']);
    expect(stem('queries')).toBe('query');
  });

  it('gives a good answer a high score and lists what was covered', () => {
    const r = scoreAnswer('A closure is a function that remembers variables from its outer scope even after the outer function finished.', MODEL, idf);
    expect(r.score).toBeGreaterThanOrEqual(8);
    expect(r.matched).toContain('closure');
  });

  it('gives an unrelated answer a low score and lists what was missing', () => {
    const r = scoreAnswer('It is used to style the page with colours and fonts and layouts for every browser.', MODEL, idf);
    expect(r.score).toBeLessThanOrEqual(2);
    expect(r.missing.length).toBeGreaterThan(0);
  });

  it('a one-word answer can never get more than 2', () => {
    expect(scoreAnswer('closure', MODEL, idf).score).toBeLessThanOrEqual(2);
  });

  it('a better answer scores higher than a partial one', () => {
    const partial = scoreAnswer('A closure is a function with access to variables around it, and it keeps them alive.', MODEL, idf).score;
    const full = scoreAnswer('A closure is a function that remembers the variables of the scope where it was created, even after the outer function finished running.', MODEL, idf).score;
    expect(full).toBeGreaterThanOrEqual(partial);
  });
});

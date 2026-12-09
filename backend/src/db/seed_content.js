import { pathToFileURL } from 'node:url';
import { migrate } from './migrate.js';
import { getDb } from './index.js';
import { generateAllContent } from '../services/contentGenerator.js';

// CLI: npm run seed:content [-- <roadmap-slug>]
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  migrate();
  getDb();
  const roadmap = process.argv[2];
  const result = generateAllContent({ roadmap });
  console.log(
    `Content ready for ${result.roadmaps} roadmap(s): +${result.mcq} MCQs, ` +
      `+${result.interview} interview questions (${result.curatedInterview} curated Q&A).`,
  );
}
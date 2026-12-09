import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import QuizGame, { QuizLoading } from './QuizGame.jsx';
import CountToggle from './CountToggle.jsx';
import usePracticeQuiz from './usePracticeQuiz.js';
import './quiz-extras.css';

// Roadmap practice quiz. The questions come from the question bank in the database (built from the roadmap notes):
//   - signed in + you have studied topics -> questions come from the topics you studied
//   - otherwise                           -> questions come from the whole roadmap
// It opens as a full-screen game. Practice mode: nothing is stored per learner.
const COUNTS = [10, 20];
const SOURCE_LABELS = {
  progress: 'From the topics you studied',
  roadmap: 'Whole roadmap',
  topic: 'This topic',
};
const PLANS = {
  10: { tag: 'Quick check', time: 'about 5 minutes', note: 'A fast warm-up to see where you stand.' },
  20: { tag: 'Deep dive', time: 'about 10 minutes', note: 'A longer round that really tests what you know.' },
};
const PERKS = [
  ['📚', 'Built from the roadmap notes'],
  ['💡', 'Explanation for every answer'],
  ['🔥', 'Streak bonus points'],
];

function QuizHero({ children }) {
  return (
    <div className="qx-card">
      <div className="qx-head">
        <span className="qx-badge" aria-hidden="true">
          🎯
        </span>
        <div>
          <p className="qx-kicker">Start with a quiz</p>
          <h2 className="qx-title">Test yourself</h2>
        </div>
      </div>
      {children}
    </div>
  );
}

export default function RoadmapQuiz({ slug, user, loaded = true }) {
  const [count, setCount] = useState(10);
  const quiz = usePracticeQuiz({ roadmap: slug });
  const { pathname, search } = useLocation();

  if (!loaded) return null; // still finding out whether the learner is signed in
  if (!user) {
    return (
      <QuizHero>
        <p className="qx-sub">Sign in to take a quiz based on the topics you have studied, with your score and an explanation for every question.</p>
        <div className="qx-perks">
          {PERKS.map(([icon, text]) => (
            <span key={text} className="qx-perk">
              <span aria-hidden="true">{icon}</span> {text}
            </span>
          ))}
        </div>
        <Link className="qx-start" to={`/login?next=${encodeURIComponent(pathname + search)}`}>
          <span>Sign in to start</span>
          <span className="qx-start-arrow" aria-hidden="true">
            →
          </span>
        </Link>
      </QuizHero>
    );
  }

  if (quiz.status === 'loading') return <QuizLoading onCancel={quiz.close} />;
  if (quiz.status === 'playing') {
    return <QuizGame questions={quiz.questions} sourceLabel={SOURCE_LABELS[quiz.source]} onClose={quiz.close} onPlayAgain={() => quiz.start({ count })} />;
  }

  const plan = PLANS[count] || PLANS[10];

  return (
    <QuizHero>
      <p className="qx-sub">
        A quick quiz on the topics you have studied (or the whole roadmap if you have not started yet). You get your score and a short explanation for every question at the end.
      </p>

      <CountToggle label="Questions" options={COUNTS} value={count} onChange={setCount} />

      <div className="qx-plan" key={count} aria-live="polite">
        <span className="qx-plan-tag">{plan.tag}</span>
        <span className="qx-plan-text">
          {plan.time} · {plan.note}
        </span>
      </div>

      <div className="qx-dots" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} style={{ '--d': i }}></span>
        ))}
      </div>

      <div className="qx-perks">
        {PERKS.map(([icon, text]) => (
          <span key={text} className="qx-perk">
            <span aria-hidden="true">{icon}</span> {text}
          </span>
        ))}
      </div>

      <button type="button" className="qx-start" onClick={() => quiz.start({ count })}>
        <span>Start {count}-question quiz</span>
        <span className="qx-start-arrow" aria-hidden="true">
          →
        </span>
      </button>
      <p className="field-error" role="alert">
        {quiz.error}
      </p>
    </QuizHero>
  );
}

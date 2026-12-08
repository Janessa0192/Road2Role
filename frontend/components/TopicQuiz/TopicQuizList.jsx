import { Link, useLocation } from 'react-router-dom';
import { useState } from 'react';
import QuizGame, { QuizLoading } from './QuizGame.jsx';
import CountToggle from './CountToggle.jsx';
import useAiQuiz from './useAiQuiz.js';

const COUNTS = [5, 10];

/** AI practice quiz for ONE topic (shown inside an opened topic card). */
export default function TopicQuizList({ roadmapSlug, topicKey, user }) {
  const [count, setCount] = useState(5);
  const quiz = useAiQuiz({ roadmap: roadmapSlug, topic: topicKey });
  const { pathname, search } = useLocation();
  // the first run uses the cached questions; "play again" asks the AI for a fresh batch
  const start = (fresh) => quiz.start({ count, fresh });

  if (!user) {
    return (
      <div className="quiz-panel">
        <h3>Practice Quiz</h3>
        <p className="res-note">
          <Link to={`/login?next=${encodeURIComponent(pathname + search)}`}>Sign in</Link> to take an AI-made quiz on this topic.
        </p>
      </div>
    );
  }

  if (quiz.status === 'loading') return <QuizLoading onCancel={quiz.close} />;
  if (quiz.status === 'playing') {
    return (
      <QuizGame questions={quiz.questions} sourceLabel="This topic" onClose={quiz.close} onPlayAgain={() => start(true)} />
    );
  }

  return (
    <div className="quiz-panel qx-mini">
      <h3>Practice Quiz</h3>
      <p className="res-note">Test your understanding of this topic with AI-made questions.</p>
      <CountToggle label="Questions" options={COUNTS} value={count} onChange={setCount} />
      <button type="button" className="qx-start" onClick={() => start(false)}>
        <span>Quiz me on this topic</span>
        <span className="qx-start-arrow" aria-hidden="true">
          →
        </span>
      </button>
      <p className="field-error" role="alert">
        {quiz.error}
      </p>
    </div>
  );
}

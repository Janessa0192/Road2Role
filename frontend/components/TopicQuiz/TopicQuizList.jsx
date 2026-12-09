import { Link, useLocation } from 'react-router-dom';
import { useState } from 'react';
import QuizGame, { QuizLoading } from './QuizGame.jsx';
import CountToggle from './CountToggle.jsx';
import usePracticeQuiz from './usePracticeQuiz.js';

const COUNTS = [5, 10];

/** Practice quiz for ONE topic (shown inside an opened topic card). */
export default function TopicQuizList({ roadmapSlug, topicKey, user }) {
  const [count, setCount] = useState(5);
  const quiz = usePracticeQuiz({ roadmap: roadmapSlug, topic: topicKey });
  const { pathname, search } = useLocation();
  // every run picks a new random set of questions from the question bank
  const start = () => quiz.start({ count });

  if (!user) {
    return (
      <div className="quiz-panel">
        <h3>Practice Quiz</h3>
        <p className="res-note">
          <Link to={`/login?next=${encodeURIComponent(pathname + search)}`}>Sign in</Link> to take a quiz on this topic.
        </p>
      </div>
    );
  }

  if (quiz.status === 'loading') return <QuizLoading onCancel={quiz.close} />;
  if (quiz.status === 'playing') {
    return (
      <QuizGame questions={quiz.questions} sourceLabel="This topic" onClose={quiz.close} onPlayAgain={() => start()} />
    );
  }

  return (
    <div className="quiz-panel qx-mini">
      <h3>Practice Quiz</h3>
      <p className="res-note">Test your understanding of this topic with questions built from the roadmap notes.</p>
      <CountToggle label="Questions" options={COUNTS} value={count} onChange={setCount} />
      <button type="button" className="qx-start" onClick={() => start()}>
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

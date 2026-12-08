import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TopicBody } from '../TopicResources/TopicResources.jsx';
import './topic-panel.css';

/**
 * Opens ONE topic's resources (overview, free links, quiz) in a popup, right where the
 * learner is - no scrolling to a list further down the page.
 *   topic    layout topic ({ key, title, descriptionHtml, resources }) or null (closed)
 *   done     whether the topic is marked completed
 *   onClose()
 */
export default function TopicResourcesModal({ topic, roadmapSlug, user, done, onClose }) {
  const [view, setView] = useState(topic); // kept while the leave animation plays
  const [leaving, setLeaving] = useState(false);
  const closeRef = useRef(null);

  useEffect(() => {
    if (topic) {
      setView(topic);
      setLeaving(false);
      return undefined;
    }
    if (!view) return undefined;
    setLeaving(true);
    const timer = setTimeout(() => {
      setView(null);
      setLeaving(false);
    }, 240);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic]);

  useEffect(() => {
    if (!topic) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => closeRef.current?.focus(), 60);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      clearTimeout(timer);
    };
  }, [topic, onClose]);

  if (!view) return null;

  return createPortal(
    <div className={`tpx-overlay${leaving ? ' is-leaving' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tpx-modal" role="dialog" aria-modal="true" aria-label={`${view.title} resources`}>
        <header className="tpx-modal__head">
          <div className="tpx-modal__titles">
            <span className="tpx-modal__kicker">Topic resources</span>
            <h2 className="tpx-modal__title">{view.title}</h2>
          </div>
          {done && <span className="tpx-done">✓ Completed</span>}
          <button ref={closeRef} type="button" className="tpx-close" onClick={onClose} aria-label="Close resources">
            ×
          </button>
        </header>
        <div className="tpx-modal__body">
          <TopicBody key={view.key} topic={view} roadmapSlug={roadmapSlug} user={user} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

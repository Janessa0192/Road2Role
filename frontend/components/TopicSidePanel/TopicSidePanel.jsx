import { useEffect, useMemo, useState } from 'react';
import './topic-panel.css';

/** Plain-text short summary (first ~220 chars) from the topic's server-rendered description HTML. */
export function shortDescription(html, max = 220) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('pre, code, ul, ol, table, h1, h2, h3, h4').forEach((el) => el.remove());
  const text = (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).replace(/[.,;:\-\s]+$/, '') + '\u2026';
}

const ZoomIcon = ({ out }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M21 21l-5.2-5.2" />
    <path d={out ? 'M7.5 10.5h6' : 'M7.5 10.5h6M10.5 7.5v6'} />
  </svg>
);

/**
 * Small animated box shown when a topic is clicked in the roadmap diagram.
 *   topic             { key, title, descriptionHtml } or null (panel hidden)
 *   onClose()         close button / Esc
 *   onGoToResources() open this topic's resources (popup) right away
 *
 * The small button above the box zooms it out to a slim title bar and back in.
 */
export default function TopicSidePanel({ topic, onClose, onGoToResources }) {
  const [view, setView] = useState(topic); // kept while the leave animation plays
  const [leaving, setLeaving] = useState(false);
  const [mini, setMini] = useState(false);

  useEffect(() => {
    if (topic) {
      setView(topic);
      setLeaving(false);
      setMini(false);
      return undefined;
    }
    if (!view) return undefined;
    setLeaving(true);
    const timer = setTimeout(() => {
      setView(null);
      setLeaving(false);
    }, 230);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic]);

  useEffect(() => {
    if (!topic) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [topic, onClose]);

  const summary = useMemo(() => shortDescription(view?.descriptionHtml), [view]);
  const words = useMemo(() => (summary ? summary.split(' ') : []), [summary]);

  if (!view) return null;

  return (
    <aside className={`tpx-dock${leaving ? ' is-leaving' : ''}${mini ? ' is-mini' : ''}`} role="complementary" aria-label={`${view.title} summary`}>
      <div className="tpx-bar">
        <button type="button" className="tpx-zoom" onClick={() => setMini((m) => !m)} aria-pressed={mini} title={mini ? 'Zoom in' : 'Zoom out'}>
          <ZoomIcon out={!mini} />
          <span>{mini ? 'Zoom in' : 'Zoom out'}</span>
        </button>
      </div>

      <div className="tpx-card" key={view.key}>
        <div className="tpx-head">
          <span className="tpx-dot" aria-hidden="true"></span>
          <h3 className="tpx-title">{view.title}</h3>
          <button type="button" className="tpx-close" onClick={onClose} aria-label="Close topic panel">
            ×
          </button>
        </div>

        <div className="tpx-collapse">
          <div>
            <p className="tpx-desc">
              {words.length
                ? words.map((w, i) => (
                    <span key={i} className="tpx-word" style={{ '--w': i }}>
                      {w}{' '}
                    </span>
                  ))
                : 'No written overview for this topic yet.'}
            </p>
            <button type="button" className="tpx-go" onClick={onGoToResources}>
              <span>Open resources</span>
              <span className="tpx-arrow" aria-hidden="true">
                →
              </span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

import { useId } from 'react';
import './quiz-extras.css';

/**
 * Segmented "pill" switch with a sliding thumb (like Monthly / Yearly), used to pick how
 * many questions a quiz has.
 *   options  e.g. [10, 20]          value / onChange(number)
 */
export default function CountToggle({ label = 'Questions', options, value, onChange, unit = 'questions', disabled = false }) {
  const id = useId();
  const index = Math.max(0, options.indexOf(value));

  function onKeyDown(e) {
    if (disabled) return;
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = options[(index + step + options.length) % options.length];
    onChange(next);
    e.currentTarget.querySelector(`[data-v="${next}"]`)?.focus();
  }

  return (
    <div className="qx-toggle-wrap">
      <span className="qx-toggle-label" id={id}>
        {label}:
      </span>
      <div className="qx-toggle" role="radiogroup" aria-labelledby={id} style={{ '--n': options.length, '--i': index }} onKeyDown={onKeyDown}>
        <span className="qx-thumb" aria-hidden="true"></span>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            data-v={o}
            aria-checked={o === value}
            tabIndex={o === value ? 0 : -1}
            disabled={disabled}
            className={o === value ? 'is-on' : ''}
            onClick={() => onChange(o)}
          >
            {o} <small>{unit}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

import { useMemo } from 'react';
import { LANGUAGES } from '../../hooks/useSpeech.js';
import usePageStyles from '../../hooks/usePageStyles.js';
import pickerCss from '../../../components/language-picker.css?inline';

const STYLES = [pickerCss];

// A glyph, a short name and a hint per language. Any language added to LANGUAGES later
// (for example Punjabi) still works: it falls back to its own label and first letter.
const META = {
  en: { glyph: 'Aa', name: 'English', hint: 'Clear & classic' },
  hi: { glyph: 'अ', name: 'हिन्दी', hint: 'Hindi' },
  hinglish: { glyph: 'Hi', name: 'Hinglish', hint: 'Hindi in English letters' },
  pa: { glyph: 'ਅ', name: 'ਪੰਜਾਬੀ', hint: 'Punjabi' },
};

function metaFor(key, lang) {
  if (META[key]) return META[key];
  const label = String(lang?.label || key);
  return { glyph: label.trim().charAt(0).toUpperCase(), name: label.split(' (')[0], hint: '' };
}

/** Sliding pill selector. Same props as the old <select>: value + onChange(key). Arrow keys work. */
export default function LanguagePicker({ value, onChange, disabled = false, label = 'Language' }) {
  usePageStyles(STYLES);
  const keys = useMemo(() => Object.keys(LANGUAGES), []);
  const index = Math.max(0, keys.indexOf(value));

  function onKeyDown(e) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step || disabled) return;
    e.preventDefault();
    const next = keys[(index + step + keys.length) % keys.length];
    onChange(next);
    e.currentTarget.querySelector(`[data-lang="${next}"]`)?.focus();
  }

  return (
    <div className="lp" role="radiogroup" aria-label={label} style={{ '--n': keys.length, '--i': index }} onKeyDown={onKeyDown}>
      <span className="lp-thumb" aria-hidden="true" />
      {keys.map((k) => {
        const m = metaFor(k, LANGUAGES[k]);
        const on = k === value;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            data-lang={k}
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={disabled}
            className={`lp-opt${on ? ' on' : ''}`}
            onClick={() => onChange(k)}
          >
            <span className="lp-glyph" aria-hidden="true">{m.glyph}</span>
            <span className="lp-text">
              <span className="lp-name">{m.name}</span>
              {m.hint && <span className="lp-hint">{m.hint}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

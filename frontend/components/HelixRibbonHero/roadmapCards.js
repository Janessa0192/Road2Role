import { useEffect, useState } from 'react';

/**
 * Turns roadmaps from GET /roadmaps into 3:2 card images for the helix ribbon.
 * Roadmaps have no screenshots, so each card is drawn on a canvas (title, category,
 * difficulty and a little "path" whose filled stops reflect the difficulty).
 */

const W = 960;
const H = 640;
const PAD = 56;
const INK = '#1f2a44';
const WHITE = '#ffffff';
const ACCENT = '#4f6fc4';

// soft pastel "glass" tiles: white -> blue, mint, lavender
const THEMES = [
  { bg: '#ffffff', bg2: '#e3ecfb', fg: INK, accent: ACCENT, muted: 'rgba(31,42,68,.45)' },
  { bg: '#f1faf6', bg2: '#d9ece8', fg: INK, accent: '#3f8f86', muted: 'rgba(31,42,68,.45)' },
  { bg: '#f6f2fd', bg2: '#e1e6fa', fg: INK, accent: '#7260c4', muted: 'rgba(31,42,68,.45)' },
];

const DIFFICULTY_STOPS = { beginner: 2, intermediate: 3, advanced: 4 };

function setSpacing(ctx, value) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = value;
}

function pill(ctx, x, y, text, theme, filled) {
  ctx.font = "700 22px 'Inter Tight', system-ui, sans-serif";
  setSpacing(ctx, '1.5px');
  const w = ctx.measureText(text).width + 36;
  const h = 44;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, h / 2);
  else ctx.rect(x, y, w, h);
  if (filled) {
    ctx.fillStyle = theme.accent;
    ctx.fill();
    ctx.fillStyle = WHITE;
  } else {
    ctx.strokeStyle = theme.fg;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = theme.fg;
  }
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 18, y + h / 2 + 1);
  return w;
}

/** Splits the title into at most two lines at the largest Anton size that fits. */
function fitTitle(ctx, title) {
  const words = title.toUpperCase().split(/\s+/).filter(Boolean);
  const maxW = W - PAD * 2;
  for (let size = 176; size >= 64; size -= 4) {
    ctx.font = `400 ${size}px Anton, Impact, sans-serif`;
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width <= maxW) line = next;
      else {
        if (line) lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    const fits = lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxW);
    if (fits) return { size, lines };
  }
  ctx.font = '400 64px Anton, Impact, sans-serif';
  return { size: 64, lines: [words.join(' ')] };
}

export function drawRoadmapCard(roadmap, index, total) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const theme = THEMES[index % THEMES.length];

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bg);
  grad.addColorStop(1, theme.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // frosted highlight + hairline border
  const sheen = ctx.createLinearGradient(0, 0, 0, H * 0.5);
  sheen.addColorStop(0, 'rgba(255,255,255,.55)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H * 0.5);
  ctx.strokeStyle = 'rgba(255,255,255,.9)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, W - 6, H - 6);

  // top row: brand label + index
  ctx.textBaseline = 'alphabetic';
  ctx.font = "700 22px 'Inter Tight', system-ui, sans-serif";
  setSpacing(ctx, '2px');
  ctx.fillStyle = theme.fg;
  ctx.textAlign = 'left';
  ctx.fillText('ROAD2ROLE / ROADMAP', PAD, PAD + 20);
  ctx.textAlign = 'right';
  const num = String(index + 1).padStart(2, '0');
  ctx.fillText(`${num} / ${String(total).padStart(2, '0')}`, W - PAD, PAD + 20);
  ctx.textAlign = 'left';

  // title, bottom-aligned above the tags
  const { size, lines } = fitTitle(ctx, roadmap.title || 'Roadmap');
  setSpacing(ctx, '0px');
  ctx.font = `400 ${size}px Anton, Impact, sans-serif`;
  ctx.fillStyle = theme.fg;
  const lineH = size * 0.98;
  const titleBottom = 440;
  lines.forEach((l, i) => {
    ctx.fillText(l, PAD - 4, titleBottom - (lines.length - 1 - i) * lineH);
  });

  // tags
  let x = PAD;
  if (roadmap.category) x += pill(ctx, x, 470, roadmap.category.toUpperCase(), theme, true) + 12;
  if (roadmap.difficulty) pill(ctx, x, 470, roadmap.difficulty.toUpperCase(), theme, false);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = "700 22px 'Inter Tight', system-ui, sans-serif";
  setSpacing(ctx, '2px');
  ctx.fillStyle = theme.fg;
  ctx.fillText('START  \u2192', W - PAD, 493);
  ctx.textAlign = 'left';

  // the path: a gentle wave with five stops, the first few filled
  const stops = 5;
  const filled = DIFFICULTY_STOPS[roadmap.difficulty] || 3;
  const y0 = 578;
  const pts = Array.from({ length: stops }, (_, i) => ({
    x: PAD + 10 + (i * (W - PAD * 2 - 20)) / (stops - 1),
    y: y0 + (i % 2 ? -14 : 14),
  }));
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const mx = (a.x + b.x) / 2;
    ctx.bezierCurveTo(mx, a.y, mx, b.y, b.x, b.y);
  }
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 10]);
  ctx.stroke();
  ctx.setLineDash([]);
  pts.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
    if (i < filled) {
      ctx.fillStyle = theme.accent;
      ctx.fill();
    } else {
      ctx.fillStyle = WHITE;
      ctx.fill();
      ctx.strokeStyle = theme.fg;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  });

  return canvas.toDataURL('image/jpeg', 0.9);
}

/** Card images for a list of roadmaps, drawn once the display fonts have loaded. */
export function useRoadmapCards(roadmaps) {
  const [cards, setCards] = useState([]);
  const key = roadmaps.map((r) => r.slug).join('|');

  useEffect(() => {
    if (!roadmaps.length) {
      setCards([]);
      return undefined;
    }
    let live = true;
    const fonts = document.fonts;
    const loaded = fonts
      ? Promise.all([fonts.load('400 120px Anton'), fonts.load("700 22px 'Inter Tight'")]).catch(() => undefined)
      : Promise.resolve();
    loaded.then(() => {
      if (!live) return;
      setCards(
        roadmaps.map((r, i) => ({
          src: drawRoadmapCard(r, i, roadmaps.length),
          title: r.title,
          href: `/roadmap?slug=${encodeURIComponent(r.slug)}`,
        })),
      );
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return cards;
}

import { useEffect, useRef, useState } from 'react';

/**
 * HelixRibbonHero - landing hero on a flat colour field. The headline lands letter by
 * letter beside a small image; scrolling pulls the two lines apart while a ribbon of
 * roadmap cards, bent around a helix, rises through the screen and spins past. When it
 * has gone, the first six roadmaps drop into a captioned, clickable grid.
 *
 * The section pins its stage for `screens` screen heights of scroll. `height` is the
 * stage height and must be a definite length. `stickyTop` keeps the stage below a sticky
 * site header.
 *
 * projects: [{ src, title, href }] - up to twelve ride the ribbon, the first six fill the grid.
 * linkAs:   optional router link component (e.g. react-router's Link) for the grid cards.
 */

/* ---------------------------------------------------------------- motion --- */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);

const PHASE = {
  bio: [0, 0.06],
  split: [0.08, 0.36],
  helix: [0.02, 0.62],
  grid: [0.53, 0.63],
  gridStagger: 0.026,
  gridScroll: [0.8, 1],
  calmOut: [0.04, 0.2],
  calmIn: [0.42, 0.58],
};

const HELIX = { perTurn: 7, slices: 4, pitch: 1.34, tiltZ: -17, tiltX: -9 };

function headline(p) {
  const t = easeInOut(seg(p, PHASE.split[0], PHASE.split[1]));
  return { l1: t, l2: -t, gone: t >= 1 };
}

function helix(p) {
  const t = seg(p, PHASE.helix[0], PHASE.helix[1]);
  return { rise: easeSine(t) * 0.35 + t * 0.65, spin: -0.85 * Math.PI + t * 2.1 * Math.PI, t };
}

function gridCard(p, i) {
  const a = PHASE.grid[0] + i * PHASE.gridStagger;
  return easeOut(seg(p, a, a + (PHASE.grid[1] - PHASE.grid[0])));
}

function gridScroll(p) {
  return easeInOut(seg(p, PHASE.gridScroll[0], PHASE.gridScroll[1]));
}

const AUTO = { play: 10000, hold: 2400, rewind: 3400, rest: 1600 };
function autoProgress(ms) {
  const cycle = AUTO.play + AUTO.hold + AUTO.rewind + AUTO.rest;
  const m = ((ms % cycle) + cycle) % cycle;
  if (m < AUTO.play) return easeSine(m / AUTO.play);
  if (m < AUTO.play + AUTO.hold) return 1;
  if (m < AUTO.play + AUTO.hold + AUTO.rewind) return 1 - easeSine((m - AUTO.play - AUTO.hold) / AUTO.rewind);
  return 0;
}

/* autoPlay="once": plays the whole sequence a single time on load and stays on the final frame */
const AUTO_ONCE_MS = 8500;
function autoOnceProgress(ms) {
  return easeSine(clamp01(ms / AUTO_ONCE_MS));
}

const CSS = [
  '.hrh-root{position:relative;width:100%;isolation:isolate}',
  '.hrh-root img{max-width:none;display:block}',
  ".hrh-stage{position:sticky;overflow:hidden;color:var(--hrh-fg);background:var(--hrh-bg);--hrh-g:clamp(16px,2.2vw,32px);font-family:'Inter Tight',ui-sans-serif,system-ui,sans-serif}",
  '.hrh-view{position:absolute;inset:0;perspective-origin:50% 50%}',
  '.hrh-scene{position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d}',
  '.hrh-screw,.hrh-group{position:absolute;left:0;top:0;width:0;height:0;transform-style:preserve-3d}',
  '.hrh-slice{position:absolute;left:0;top:0;transform-origin:0 0;background-repeat:no-repeat;backface-visibility:hidden}',
  ".hrh-line{position:absolute;left:0;top:0;white-space:nowrap;font-family:Anton,Impact,'Arial Narrow',sans-serif;font-weight:400;line-height:1;letter-spacing:-0.005em;text-transform:uppercase}",
  '.hrh-ch{display:inline-block}',
  '.hrh-port{position:absolute;left:0;top:0;overflow:hidden;background:rgba(255,255,255,.5);border-radius:14px;box-shadow:0 10px 30px rgba(70,90,150,.18)}',
  '.hrh-root:not([data-ready=true]) .hrh-view,.hrh-root:not([data-ready=true]) .hrh-count,.hrh-root:not([data-ready=true]) .hrh-fade{visibility:hidden}',
  '.hrh-root[data-ready=true] .hrh-ch{animation:hrh-rise .7s cubic-bezier(.2,.75,.2,1) both}',
  '.hrh-root[data-ready=true] .hrh-port{animation:hrh-port .8s cubic-bezier(.2,.75,.2,1) .32s both}',
  '.hrh-port img{width:100%;height:100%;object-fit:cover}',
  '.hrh-root[data-ready=true] .hrh-fade{animation:hrh-fade .7s ease-out .55s both}',
  '.hrh-foot{position:absolute;left:0;right:0;bottom:0;z-index:4;display:flex;align-items:flex-end;justify-content:space-between;gap:24px;padding:var(--hrh-g)}',
  '.hrh-bio{margin:0;max-width:24em;font-size:clamp(14px,1.3vw,19px);font-weight:600;line-height:1.22;letter-spacing:-0.01em}',
  '.hrh-hint{font-size:13px;font-weight:700;letter-spacing:.02em;text-transform:uppercase;line-height:1;white-space:nowrap;color:inherit;text-decoration:none}',
  '.hrh-hint:hover{opacity:.75;text-decoration:none}',
  '.hrh-count{position:absolute;left:0;top:0;z-index:3;font-size:13px;font-weight:700;letter-spacing:.02em;text-transform:uppercase;line-height:1;white-space:nowrap}',
  '.hrh-grid{position:absolute;inset:0;z-index:5;pointer-events:none}',
  '.hrh-card{position:absolute;left:0;top:0;opacity:0;display:block;color:inherit;text-decoration:none;pointer-events:none}',
  '.hrh-card:hover{text-decoration:none}',
  '.hrh-card:focus-visible{outline:3px solid var(--hrh-fg);outline-offset:6px;border-radius:22px}',
  '.hrh-card-img{position:relative;box-sizing:border-box;overflow:hidden;background:rgba(255,255,255,.55);border:1px solid rgba(255,255,255,.75);border-radius:22px;box-shadow:0 14px 40px rgba(70,90,150,.2),inset 0 1px 0 rgba(255,255,255,.8);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}',
  '.hrh-card-img img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;transition:transform .5s cubic-bezier(.2,.75,.2,1)}',
  '.hrh-card:hover .hrh-card-img img{transform:scale(1.04)}',
  '.hrh-cap{display:flex;justify-content:space-between;gap:12px;padding-top:10px;font-size:12px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;line-height:1}',
  '.hrh-cap span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '@keyframes hrh-rise{from{transform:translateY(60%);filter:blur(12px);opacity:0}60%{opacity:1}to{transform:none;filter:blur(0);opacity:1}}',
  '@keyframes hrh-port{from{clip-path:inset(0 0 100% 0);filter:blur(8px)}to{clip-path:inset(0 0 0 0);filter:blur(0)}}',
  '@keyframes hrh-fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
  '@media (prefers-reduced-motion:reduce){.hrh-root[data-ready=true] .hrh-ch,.hrh-root[data-ready=true] .hrh-port,.hrh-root[data-ready=true] .hrh-fade{animation:none}}',
].join('\n');

const px = (v) => v.toFixed(2) + 'px';

function prefersReduced() {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function HelixRibbonHero({
  height = '100svh',
  stickyTop = '0px',
  screens = 5,
  greeting = 'Your path,',
  name = 'Road2Role',
  portrait,
  portraitAlt = '',
  projects = [],
  count = '',
  bio = '',
  scrollHint = 'Scroll down',
  scrollHref,
  background = 'linear-gradient(135deg,#e4edfb 0%,#ece6f7 55%,#e0f0ee 100%)',
  foreground = '#1f2a44',
  autoPlay = false,
  linkAs,
  className,
}) {
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const viewRef = useRef(null);
  const groupRef = useRef(null);
  const screwRef = useRef(null);
  const l1Ref = useRef(null);
  const l2Ref = useRef(null);
  const portRef = useRef(null);
  const countRef = useRef(null);
  const footRef = useRef(null);
  const gridRef = useRef(null);
  // The ribbon's lower end leaves the screen last, while the grid lands, so the grid's
  // six sit at its upper end and are gone before their tiles arrive.
  const ribbon = projects.slice(0, 12).reverse();
  const tiles = projects.slice(0, 6);
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(false);

  // Lay out once the faces are in (or after 2.5 s without them), so the headline is
  // measured once and its intro plays once.
  useEffect(() => {
    setReduced(prefersReduced());
    let live = true;
    const go = () => live && setReady(true);
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    const t = window.setTimeout(go, 2500);
    if (fonts) {
      Promise.all([fonts.load('400 100px Anton'), fonts.load("700 13px 'Inter Tight'")])
        .catch(() => undefined)
        .then(go);
    } else go();
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const view = viewRef.current;
    const group = groupRef.current;
    const screw = screwRef.current;
    const l1 = l1Ref.current;
    const l2 = l2Ref.current;
    const port = portRef.current;
    const countEl = countRef.current;
    const foot = footRef.current;
    const grid = gridRef.current;
    if (!ready || !root || !stage || !view || !group || !screw || !l1 || !l2 || !port || !countEl || !foot || !grid) return undefined;
    const slices = Array.from(screw.children);
    const cards = Array.from(grid.children);
    const n = ribbon.length;
    const S = HELIX.slices;

    // ---- layout, redone on resize ----
    const L = {
      W: 0, H: 0, R: 0, cw: 0, ch: 0, pitch: 0, dTheta: 0, persp: 0, zHead: 0,
      cols: 3, slot: [], tw: 0, th: 0, gridH: 0, top: 0, g: 0,
    };
    const layout = () => {
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      if (!W || !H) return;
      L.W = W;
      L.H = H;
      const mobile = W < 720;
      const g = parseFloat(getComputedStyle(foot).paddingLeft) || 24;
      L.g = g;

      // helix
      const U = Math.max(Math.min(W, H * 1.6), H * 0.62);
      L.cw = U * 0.4;
      L.ch = L.cw / 1.5;
      L.dTheta = (Math.PI * 2) / HELIX.perTurn;
      L.R = L.cw / L.dTheta;
      L.pitch = L.ch * HELIX.pitch;
      L.persp = U * 1.05;
      view.style.perspective = px(L.persp);
      const sw = 2 * L.R * Math.sin(L.dTheta / S / 2);
      const dy = (L.pitch * (L.dTheta / S)) / (Math.PI * 2);
      const skew = (Math.atan2(dy, sw) * 180) / Math.PI;
      // two faces per slice, both readable: the back one is turned round and shows the
      // mirror segment, so the ribbon never shows reversed text
      for (let k = 0; k < slices.length; k++) {
        const back = k % 2;
        const i = Math.floor(k / (2 * S));
        const j = Math.floor(k / 2) % S;
        const a = i * L.dTheta + (j + 0.5) * (L.dTheta / S);
        const y = -(L.pitch * a) / (Math.PI * 2);
        const el = slices[k];
        // 1px of overlap each side hides the anti-aliasing hairline at every seam
        el.style.width = px(sw + 2);
        el.style.height = px(L.ch);
        el.style.backgroundSize = px(sw * S) + ' ' + px(L.ch);
        el.style.backgroundPosition = px(1 - (back ? S - 1 - j : j) * sw) + ' 0px';
        el.style.transform =
          'rotateY(' + ((a * 180) / Math.PI).toFixed(3) + 'deg) translate3d(' + px(-sw / 2 - 1) + ',' + px(y - L.ch / 2 + dy / 2) + ',' + px(L.R) + ') skewY(' + (-skew).toFixed(3) + 'deg)' + (back ? ' translateX(' + px(sw + 2) + ') rotateY(180deg)' : '');
      }

      // headline: measured at 100px, then fitted. It sits a little behind the ribbon's
      // front so the near cards pass in front of it; its layout is enlarged by exactly
      // what the perspective takes away, so it renders 1:1.
      L.zHead = -L.R * 0.45;
      const s = L.persp / (L.persp - L.zHead);
      l1.style.fontSize = '100px';
      l2.style.fontSize = '100px';
      const w1 = l1.offsetWidth;
      const w2 = l2.offsetWidth;
      // Anton's cap height and its baseline in a line-height: 1 box, as fractions of the font size.
      const cap = 0.86;
      const base = 0.925;
      const lead1 = l1.querySelector('[data-lead]');
      const o2 = lead1 ? lead1.offsetWidth / 100 : 0.5;
      const pw = cap * 0.8;
      const gap = 0.06;
      const lg = cap * 0.1;
      const bw = Math.max(w1 / 100 + gap + pw, o2 + w2 / 100);
      const bh = cap * 2 + lg;
      const f = Math.min(((mobile ? 0.9 : 0.8) * W) / bw, ((mobile ? 0.36 : 0.47) * H) / bh);
      const capH = cap * f;
      const left = -(bw * f) / 2 + (mobile ? 0 : W * 0.015);
      const topY = H * (mobile ? -0.08 : -0.06) - (bh * f) / 2;
      const place = (el, x, capTop) => {
        el.style.fontSize = px(f / s);
        el.dataset.x = String(x / s);
        el.dataset.y = String((capTop - base * f + capH) / s);
      };
      place(l1, left, topY);
      place(l2, left + o2 * f, topY + capH + lg * f);
      port.style.width = px((pw * f) / s);
      port.style.height = px(capH / s);
      port.dataset.x = String((left + (w1 / 100 + gap) * f) / s);
      port.dataset.y = String(topY / s);
      // the count sits on the second line's baseline, left of it (under it on phones)
      const chH = countEl.offsetHeight;
      const baseline2 = topY + capH * 2 + lg * f;
      countEl.style.left = px(W / 2 + left);
      countEl.style.top = mobile ? px(H / 2 + baseline2 + 22) : px(H / 2 + baseline2 - chH);

      // grid
      const cols = mobile ? 2 : 3;
      const gx = mobile ? 12 : Math.round(g * 0.9);
      const gy = mobile ? 22 : Math.round(g * 1.2);
      L.cols = cols;
      L.tw = (W - 2 * g - (cols - 1) * gx) / cols;
      L.th = L.tw / 1.5;
      const capRow = 22;
      const rows = Math.ceil(tiles.length / cols);
      L.gridH = rows * (L.th + capRow) + Math.max(0, rows - 1) * gy;
      L.top = mobile ? 12 : g * 0.6;
      L.slot = tiles.map((_, i) => ({ x: g + (i % cols) * (L.tw + gx), y: Math.floor(i / cols) * (L.th + capRow + gy) }));
      cards.forEach((c) => {
        const img = c.firstElementChild;
        img.style.width = px(L.tw);
        img.style.height = px(L.th);
        c.style.width = px(L.tw);
      });
      draw(true);
    };

    // ---- per frame ----
    let cur = 0;
    let goal = 0;
    const shade = new Float32Array(slices.length).fill(-1);
    const draw = (force) => {
      const p = cur;
      const { W, H } = L;
      if (!W) return;
      const calm = reduced;

      // headline + chrome
      const hd = headline(p);
      const out = calm ? 1 - seg(p, PHASE.calmOut[0], PHASE.calmOut[1]) : 1;
      const shift = W * 0.95;
      const z = L.zHead;
      const s = L.persp / (L.persp - z);
      const setHead = (el, dx) => {
        const x = Number(el.dataset.x) + dx / s;
        const y = Number(el.dataset.y);
        el.style.transform = 'translate3d(' + px(x) + ',' + px(y) + ',' + px(z) + ')';
        el.style.opacity = calm ? String(out) : hd.gone ? '0' : '1';
      };
      setHead(l1, calm ? 0 : hd.l1 * shift);
      setHead(port, calm ? 0 : hd.l1 * shift);
      setHead(l2, calm ? 0 : hd.l2 * shift);
      const bioT = calm ? 1 - out : seg(p, PHASE.bio[0], PHASE.bio[1]);
      foot.style.opacity = String(1 - bioT);
      foot.style.transform = 'translateY(' + px(bioT * 40) + ')';
      foot.style.visibility = bioT >= 1 ? 'hidden' : 'visible';
      const cT = calm ? 1 - out : seg(p, PHASE.split[0], PHASE.split[0] + 0.08);
      countEl.style.opacity = String(1 - cT);
      countEl.style.transform = 'translateX(' + px(-cT * 30) + ')';

      // helix
      const hx = helix(p);
      if (calm || hx.t <= 0 || hx.t >= 1 || n === 0) {
        group.style.visibility = 'hidden';
      } else {
        group.style.visibility = 'visible';
        const span = (L.pitch * ((n - 1) * L.dTheta)) / (Math.PI * 2);
        const reach = H / 2 + span / 2 + L.ch * 1.6;
        const rise = reach - hx.rise * 2 * reach;
        const phi = hx.spin;
        const screwY = -(L.pitch * phi) / (Math.PI * 2);
        const centre = -(span / 2) + screwY;
        group.style.transform =
          'translate3d(' + px(-W * 0.04) + ',' + px(rise - centre) + ',' + px(-L.R) + ') rotateZ(' + HELIX.tiltZ + 'deg) rotateX(' + HELIX.tiltX + 'deg)';
        screw.style.transform = 'rotateY(' + ((phi * 180) / Math.PI).toFixed(3) + 'deg) translateY(' + px(screwY) + ')';
        for (let k = 0; k < slices.length; k++) {
          const i = Math.floor(k / (2 * S));
          const j = Math.floor(k / 2) % S;
          const a = i * L.dTheta + (j + 0.5) * (L.dTheta / S) + phi;
          const c = k % 2 ? -Math.cos(a) : Math.cos(a);
          if (c < -0.05) continue;
          const b = 0.66 + 0.34 * Math.max(0, c);
          if (force || Math.abs(b - shade[k]) > 0.015) {
            shade[k] = b;
            slices[k].style.filter = 'brightness(' + b.toFixed(3) + ')';
          }
        }
      }

      // grid
      const scrollY = gridScroll(p);
      const avail = H - L.top - L.g;
      const landY = H * 0.4;
      const endY = L.gridH <= avail ? L.top + (avail - L.gridH) / 2 : H - L.g - L.gridH;
      const baseY = landY + (endY - landY) * scrollY;
      for (let i = 0; i < cards.length; i++) {
        const el = cards[i];
        const slot = L.slot[i];
        const t = calm ? seg(p, PHASE.calmIn[0], PHASE.calmIn[1]) : gridCard(p, i);
        // only landed cards take clicks / keyboard focus
        const landed = t >= 0.98;
        el.style.pointerEvents = landed ? 'auto' : 'none';
        el.tabIndex = landed ? 0 : -1;
        if (t <= 0) {
          el.style.opacity = '0';
          continue;
        }
        const img = el.firstElementChild;
        const capEl = el.lastElementChild;
        if (calm) {
          el.style.opacity = String(t);
          el.style.transform = 'translate(' + px(slot.x) + ',' + px(baseY + slot.y) + ')';
          img.style.width = px(L.tw);
          img.style.height = px(L.th);
          capEl.style.opacity = '1';
          continue;
        }
        // from the top edge, where the ribbon left, larger and tipped back
        const k = 1 - t;
        const grow = 1 + 0.4 * k;
        const w = L.tw * grow;
        const h = L.th * grow;
        // each card arrives from its own side, so none crosses a landed one
        const row = Math.floor(i / L.cols);
        const col = i % L.cols;
        const sx = slot.x - (w - L.tw) / 2;
        const sy = baseY + slot.y;
        let fromX = sx;
        let fromY = sy;
        if (row > 0) fromY = H + h * 0.1;
        else if (col === 0) fromX = -w * 1.05;
        else if (col === L.cols - 1) fromX = W + w * 0.05;
        else fromY = -h * 1.05;
        const x = sx + (fromX - sx) * k;
        const y = sy + (fromY - sy) * k;
        img.style.width = px(w);
        img.style.height = px(h);
        el.style.width = px(w);
        el.style.opacity = String(Math.min(1, t * 3));
        img.style.filter = k > 0.01 ? 'blur(' + (k * 7).toFixed(2) + 'px)' : '';
        el.style.transform = 'translate(' + px(x) + ',' + px(y) + ') perspective(' + px(L.persp) + ') rotateX(' + (k * 16).toFixed(2) + 'deg)';
        capEl.style.opacity = String(seg(t, 0.8, 1));
      }
    };

    // ---- scroll, autoplay, loop ----
    const target = () => {
      const r = root.getBoundingClientRect();
      const run = r.height - stage.offsetHeight;
      if (run <= 0) return once ? 1 : 0; // not pinned: the sequence simply ends on its last frame
      return clamp01(-r.top / run);
    };
    const once = autoPlay === 'once';
    let auto = !!autoPlay && !reduced && (once || target() < 0.002);
    let autoT0 = -1;
    const INTRO = 1400;
    const stop = () => {
      if (!auto || once) return; // a one-shot intro is never cut short by scrolling
      auto = false;
      goal = target();
    };
    let raf = 0;
    let visible = true;
    let last = performance.now();
    const start = last;
    const tick = (now) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (auto) {
        if (now - start > INTRO) {
          if (autoT0 < 0) autoT0 = now;
          goal = once ? autoOnceProgress(now - autoT0) : autoProgress(now - autoT0);
        } else goal = 0;
      } else goal = target();
      if (reduced) cur = goal;
      else {
        const k = 1 - Math.exp(-dt / (auto ? 40 : 110));
        cur += (goal - cur) * k;
        if (Math.abs(goal - cur) < 0.00005) cur = goal;
      }
      draw();
      raf = visible ? requestAnimationFrame(tick) : 0;
    };
    // the loop sleeps while the scene is off screen
    const io = new IntersectionObserver((es) => {
      visible = es[es.length - 1].isIntersecting;
      if (visible && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    });
    io.observe(root);
    const onUser = () => stop();
    const onScroll = () => {
      if (auto && !once && Math.abs(target()) > 0.002) stop();
    };
    window.addEventListener('wheel', onUser, { passive: true });
    window.addEventListener('touchstart', onUser, { passive: true });
    window.addEventListener('keydown', onUser);
    window.addEventListener('scroll', onScroll, { passive: true });
    const ro = new ResizeObserver(() => layout());
    ro.observe(stage);
    layout();
    cur = auto ? 0 : target();
    draw(true);
    root.setAttribute('data-ready', 'true');
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('wheel', onUser);
      window.removeEventListener('touchstart', onUser);
      window.removeEventListener('keydown', onUser);
      window.removeEventListener('scroll', onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, reduced, autoPlay, greeting, name, ribbon.length, tiles.length]);

  const letters = (text, delay0) =>
    Array.from(text).map((c, i) => (
      <span key={i} className="hrh-ch" style={{ animationDelay: delay0 + i * 0.045 + 's' }}>
        {c === ' ' ? <span style={{ display: 'inline-block', width: '0.12em' }} /> : c}
      </span>
    ));
  const firstWord = greeting.split(' ')[0];
  const restWords = greeting.slice(firstWord.length);
  const CardLink = linkAs || 'a';

  return (
    <section
      ref={rootRef}
      className={'hrh-root' + (className ? ' ' + className : '')}
      style={{ height: 'calc(' + height + ' * ' + (screens + 1) + ')', '--hrh-bg': background, '--hrh-fg': foreground }}
      aria-label={greeting + ' ' + name}
    >
      <style>{CSS}</style>
      <div ref={stageRef} className="hrh-stage" style={{ height, width: '100%', top: stickyTop }}>
        <div ref={viewRef} className="hrh-view">
          <div className="hrh-scene">
            <h1 ref={l1Ref} className="hrh-line" style={{ margin: 0 }} aria-label={greeting + ' ' + name}>
              <span data-lead="" style={{ display: 'inline-block' }} aria-hidden="true">
                {letters(firstWord + ' ', 0.08)}
              </span>
              <span aria-hidden="true">{letters(restWords.trimStart(), 0.08 + (firstWord.length + 1) * 0.045)}</span>
            </h1>
            <div ref={portRef} className="hrh-port">
              {portrait && <img src={portrait} alt={portraitAlt} width={480} height={600} draggable={false} />}
            </div>
            <div ref={l2Ref} className="hrh-line" aria-hidden="true">
              {letters(name, 0.3)}
            </div>
            <div ref={groupRef} className="hrh-group" aria-hidden="true" style={{ visibility: 'hidden' }}>
              <div ref={screwRef} className="hrh-screw">
                {ribbon.flatMap((pr, i) =>
                  Array.from({ length: HELIX.slices * 2 }, (_, j) => (
                    <div key={i + '-' + j} className="hrh-slice" style={{ backgroundImage: 'url(' + JSON.stringify(pr.src) + ')' }} />
                  )),
                )}
              </div>
            </div>
          </div>
        </div>

        <div ref={countRef} className="hrh-count">
          <span className="hrh-fade" style={{ display: 'block' }}>
            {count}
          </span>
        </div>

        <div ref={gridRef} className="hrh-grid">
          {tiles.map((pr, i) => {
            const linkProps = linkAs ? { to: pr.href } : { href: pr.href };
            return (
              <CardLink key={pr.href || i} className="hrh-card" tabIndex={-1} {...linkProps}>
                <div className="hrh-card-img">
                  <img src={pr.src} alt="" width={720} height={480} loading="lazy" draggable={false} />
                </div>
                <div className="hrh-cap" style={{ opacity: 0 }}>
                  <span>{pr.title}</span>
                  <span>
                    {i + 1}/{tiles.length}
                  </span>
                </div>
              </CardLink>
            );
          })}
        </div>

        <div ref={footRef} className="hrh-foot">
          <p className="hrh-bio hrh-fade">{bio}</p>
          {scrollHref ? (
            <a className="hrh-hint hrh-fade" href={scrollHref}>
              {scrollHint}
            </a>
          ) : (
            <span className="hrh-hint hrh-fade">{scrollHint}</span>
          )}
        </div>
      </div>
    </section>
  );
}

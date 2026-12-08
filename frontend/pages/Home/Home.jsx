import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../services/api.js';
import { showError } from '../../utils/errors.js';
import usePageStyles from '../../hooks/usePageStyles.js';
import homeCss from './home-redesign.css?inline';
import HelixRibbonHero from '../../components/HelixRibbonHero/HelixRibbonHero.jsx';
import { useRoadmapCards } from '../../components/HelixRibbonHero/roadmapCards.js';
import heroImage from '../../assets/hero-road.png';

const STYLES = [homeCss];
const PAGE_LIMIT = 12;

const CATEGORIES = [
  ['', 'All paths'],
  ['role', 'Roles'],
  ['language', 'Languages'],
  ['framework', 'Frameworks'],
  ['tool', 'Tools'],
  ['database', 'Databases'],
  ['concept', 'Concepts'],
];

const FEATURES = [
  { title: 'Structured Roadmaps', text: 'Follow step-by-step learning paths for your dream role.' },
  { title: 'Track Your Progress', text: 'Mark topics as done, stay consistent and see your growth.' },
  { title: 'Curated Resources', text: 'Articles and videos for every topic, right where you need them.' },
];

/** Shown on the hero ribbon only if the API can't be reached, so the landing never renders empty. */
const FALLBACK_ROADMAPS = [
  ['frontend', 'Frontend Developer', 'role', 'beginner'],
  ['backend', 'Backend Developer', 'role', 'intermediate'],
  ['devops', 'DevOps Engineer', 'role', 'advanced'],
  ['full-stack', 'Full Stack Developer', 'role', 'intermediate'],
  ['react', 'React', 'framework', 'beginner'],
  ['python', 'Python', 'language', 'beginner'],
  ['javascript', 'JavaScript', 'language', 'beginner'],
  ['nodejs', 'Node.js', 'framework', 'intermediate'],
  ['sql', 'SQL', 'database', 'beginner'],
  ['docker', 'Docker', 'tool', 'intermediate'],
  ['data-analyst', 'Data Analyst', 'role', 'beginner'],
  ['system-design', 'System Design', 'concept', 'advanced'],
].map(([slug, title, category, difficulty]) => ({ slug, title, category, difficulty }));

const HERO_TILES = 6; // the hero lands the first six roadmaps; the list below carries on from #7
const HERO_HEIGHT = 'calc(100svh - var(--r2r-nav-h, 72px))';

/** Top roadmaps for the hero ribbon (independent of the browse filters below). */
function useFeaturedRoadmaps() {
  const [featured, setFeatured] = useState({ items: [], total: null, fallback: false });
  useEffect(() => {
    let cancelled = false;
    api
      .get('/roadmaps', { query: { page: 1, limit: 12, sort: 'order', order: 'asc' } })
      .then((payload) => {
        if (cancelled) return;
        const items = payload.data || [];
        if (items.length) setFeatured({ items, total: payload.meta ? payload.meta.total : items.length, fallback: false });
        else setFeatured({ items: FALLBACK_ROADMAPS, total: null, fallback: true });
      })
      .catch(() => {
        if (!cancelled) setFeatured({ items: FALLBACK_ROADMAPS, total: null, fallback: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return featured;
}

export default function Home() {
  usePageStyles(STYLES);

  const featured = useFeaturedRoadmaps();
  const heroCards = useRoadmapCards(featured.items);
  const heroCount = featured.total ? `( ${featured.total} roadmaps )` : '( Career roadmaps )';

  const [searchParams, setSearchParams] = useSearchParams();
  const gridRef = useRef(null);

  /** The URL query string is the single source of truth for the filters (same as before). */
  const filters = {
    search: searchParams.get('q') || '',
    category: searchParams.get('category') || '',
    difficulty: searchParams.get('difficulty') || '',
    sort: searchParams.get('sort') || 'order',
    page: Math.max(1, parseInt(searchParams.get('page'), 10) || 1),
  };

  /** Update a few query params; any filter change resets the page (replaceState, like the old setParams). */
  function update(patch) {
    const merged = { ...patch, page: patch.page || undefined };
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(merged)) {
          if (value === undefined || value === null || value === '') next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  }

  /* ---------------------------------------------------------- search box (debounced 300ms) --- */
  const [searchText, setSearchText] = useState(filters.search);

  // URL changed from outside (back/forward) -> reflect it in the input
  useEffect(() => {
    if (filters.search !== searchText.trim()) setSearchText(filters.search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.search]);

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === filters.search) return undefined;
    const timer = setTimeout(() => update({ q: trimmed }), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  /* ------------------------------------------------------------------------ data loading --- */
  const [view, setView] = useState({ status: 'loading', items: [], meta: null, links: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0); // bumped by the Retry button

  useEffect(() => {
    let cancelled = false;
    setView((v) => ({ ...v, status: 'loading', error: '' }));

    api
      .get('/roadmaps', {
        query: {
          page: filters.page,
          limit: PAGE_LIMIT,
          search: filters.search,
          category: filters.category,
          difficulty: filters.difficulty,
          sort: filters.sort,
          order: 'asc',
        },
      })
      .then((payload) => {
        if (cancelled) return;
        if (!payload.data.length) {
          setView({ status: 'empty', items: [], meta: null, links: null, error: '' });
        } else {
          setView({ status: 'ready', items: payload.data, meta: payload.meta, links: payload.links, error: '' });
        }
      })
      .catch((error) => {
        if (cancelled) return;
        setView((v) => ({ ...v, status: 'error', error: showError(error) }));
      });

    return () => {
      cancelled = true;
    };
  }, [filters.page, filters.search, filters.category, filters.difficulty, filters.sort, reloadKey]);

  const { status, items: pageItems, meta, links, error } = view;

  // Default view (no filters): the hero already showed #1-6, so the list continues from #7.
  const isDefault = !filters.search && !filters.category && !filters.difficulty && filters.sort === 'order';
  const skip = isDefault && filters.page === 1 && !featured.fallback ? Math.min(HERO_TILES, featured.items.length) : 0;
  const items = pageItems.slice(skip);
  const firstNumber = (filters.page - 1) * PAGE_LIMIT + skip + 1;
  const gridHidden = status === 'empty' || status === 'error' || (status === 'ready' && items.length === 0);
  const showPager = Boolean(meta) && meta.total !== 0;

  let statusText;
  if (status === 'loading') statusText = 'Loading roadmaps…';
  else if (status === 'empty') statusText = 'No roadmaps match your filters.';
  else if (status === 'ready') {
    statusText = items.length
      ? `Roadmaps ${firstNumber}–${firstNumber + items.length - 1} of ${meta.total}`
      : 'That is every roadmap so far.';
  }

  function goToPage(page) {
    update({ page: String(page) });
    gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <>
      <main id="main" className="r2r-home">
        <HelixRibbonHero
          height={HERO_HEIGHT}
          stickyTop="var(--r2r-nav-h, 72px)"
          screens={0}
          autoPlay="once"
          background="var(--rh-hero-bg)"
          foreground="var(--rh-ink)"
          greeting="Your path,"
          name="Road2Role"
          portrait={heroImage}
          portraitAlt="Aerial view of a winding road"
          projects={heroCards}
          count={heroCount}
          bio="Explore career roadmaps, learn in a structured way and track your progress step by step — all in one place."
          scrollHint="Scroll to explore ↓"
          scrollHref="#roadmaps"
          linkAs={Link}
        />

        <section id="roadmaps" className="rh-browse" aria-labelledby="browse-title">
          <div className="rh-wrap">
            <div className="rh-browse__head">
              <div>
                <p className="rh-kicker">( Find your direction )</p>
                <h2 id="browse-title" className="rh-display">
                  Keep exploring <span>roadmaps</span>
                </h2>
              </div>
              <p className="rh-browse__lede">Pick a path, learn step by step and get job-ready.</p>
            </div>

            <div className="rh-toolbar">
              <div className="rh-search">
                <label className="visually-hidden" htmlFor="search">Search roadmaps</label>
                <input
                  id="search"
                  type="search"
                  placeholder="Search roadmaps… (e.g. react, devops)"
                  autoComplete="off"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
              </div>
              <label className="visually-hidden" htmlFor="difficulty">Difficulty</label>
              <select id="difficulty" className="rh-select" value={filters.difficulty} onChange={(e) => update({ difficulty: e.target.value })}>
                <option value="">Any difficulty</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
              <label className="visually-hidden" htmlFor="sort">Sort by</label>
              <select id="sort" className="rh-select" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
                <option value="order">Most popular</option>
                <option value="title">Title A → Z</option>
                <option value="category">Category</option>
                <option value="difficulty">Difficulty</option>
                <option value="created_at">Newest</option>
              </select>
            </div>

            <div className="rh-chips" role="group" aria-label="Filter by category" data-chips>
              {CATEGORIES.map(([value, text]) => (
                <button
                  key={value || 'all'}
                  className="rh-chip"
                  type="button"
                  aria-pressed={filters.category === value}
                  onClick={() => update({ category: value })}
                >
                  {text}
                </button>
              ))}
            </div>

            <p className={`rh-status${status === 'error' ? ' is-error' : ''}`} role="status" aria-live="polite">
              {status === 'error' ? (
                <>
                  {error}{' '}
                  <button className="rh-btn rh-btn--sm" type="button" onClick={() => setReloadKey((k) => k + 1)}>
                    Retry
                  </button>
                </>
              ) : (
                statusText
              )}
            </p>

            <div className="rh-grid" ref={gridRef} hidden={gridHidden}>
              {status === 'loading'
                ? Array.from({ length: 6 }, (_, i) => <div key={i} className="rh-skeleton" aria-hidden="true"></div>)
                : items.map((r, i) => (
                    <Link key={r.slug} className="rh-card" to={`/roadmap?slug=${encodeURIComponent(r.slug)}`}>
                      <div className="rh-card__top">
                        <span className="rh-card__num" aria-hidden="true">
                          {String(firstNumber + i).padStart(2, '0')}
                        </span>
                        <span className="rh-card__meta">
                          <span className={`rh-tag ${r.category}`}>{r.category}</span>
                          <span className={`rh-tag ${r.difficulty}`}>{r.difficulty}</span>
                        </span>
                      </div>
                      <h3 className="rh-card__title">{r.title}</h3>
                      <p className="rh-card__desc">{r.description || 'No description yet.'}</p>
                      <div className="rh-card__foot">
                        {r.tag ? <span className="rh-tag rh-tag--plain">{r.tag}</span> : <span />}
                        <span className="rh-card__arrow" aria-hidden="true">↗</span>
                      </div>
                    </Link>
                  ))}
            </div>

            <nav className="rh-pager" aria-label="Pagination" hidden={!showPager}>
              <button className="rh-btn rh-btn--sm" type="button" disabled={!links || !links.prev} onClick={() => goToPage(Math.max(1, filters.page - 1))}>
                ← Previous
              </button>
              <span className="rh-pager__info">
                {meta ? `Page ${meta.page} of ${meta.totalPages} · ${meta.total} roadmaps` : ''}
              </span>
              <button className="rh-btn rh-btn--sm" type="button" disabled={!links || !links.next} onClick={() => goToPage(filters.page + 1)}>
                Next →
              </button>
            </nav>
          </div>
        </section>

        <section className="rh-intro" aria-labelledby="intro-title">
          <div className="rh-wrap">
            <div className="rh-intro__head">
              <p className="rh-kicker">( Navigate your career with confidence )</p>
              <h2 id="intro-title" className="rh-display">
                Small steps today.
                <br />
                <span>Big opportunities tomorrow.</span>
              </h2>
              <div className="rh-actions">
                <a className="rh-btn rh-btn--solid" href="#roadmaps">
                  Explore roadmaps <span aria-hidden="true">↗</span>
                </a>
                <Link className="rh-btn" to="/register">
                  Create free account
                </Link>
              </div>
            </div>

            <ol className="rh-features" aria-label="Why Road2Role">
              {FEATURES.map((f, i) => (
                <li key={f.title} className="rh-feature">
                  <span className="rh-feature__num" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

      </main>

      <footer className="rh-footer">
        <div className="rh-wrap">
          <p className="rh-footer__brand" aria-hidden="true">Road2Role</p>
          <div className="rh-footer__row">
            <span className="visually-hidden">Road2Role</span>
            <span>Learn with direction. Grow with confidence.</span>
            <a href="#main">Back to top ↑</a>
          </div>
        </div>
      </footer>
    </>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAuth } from '../../AuthContext/AuthContext.jsx';
import { showError } from '../../utils/errors.js';
import usePageStyles from '../../hooks/usePageStyles.js';
import adminCss from './admin.css?inline';

const STYLES = [adminCss];
const unwrap = (res) => res?.data ?? res;
const short = (text, max = 110) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * Admin panel (admin role only; the server checks the role on every request).
 *   Roadmaps  : counts per roadmap, generate missing questions, delete a roadmap
 *   MCQs      : search, edit, hide / restore practice questions
 *   Interview : search, edit, hide / restore interview questions
 */
export default function Admin() {
  usePageStyles(STYLES);
  const { user, loaded } = useAuth();
  const [tab, setTab] = useState('roadmaps');
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  const loadStats = useCallback(async () => {
    try {
      setStats(unwrap(await api.get('/admin/stats')));
      setError('');
    } catch (e) {
      setError(showError(e, 'Could not load the admin data.'));
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') loadStats();
  }, [user, loadStats]);

  if (!loaded) return <main id="main" className="container page-shell"><p className="status-line">Loading…</p></main>;
  if (user?.role !== 'admin') {
    return (
      <main id="main" className="container page-shell">
        <h1>Admin</h1>
        <p className="status-line error">This page is only for administrators. <Link to="/login?next=%2Fadmin">Sign in</Link> with an admin account.</p>
      </main>
    );
  }

  return (
    <main id="main" className="container page-shell">
      <div className="admin-head">
        <div>
          <h1>Admin</h1>
          <p className="admin-sub">Manage the roadmaps and the questions built from them.</p>
        </div>
      </div>
      <div className="admin-tabs" role="tablist">
        {[['roadmaps', 'Roadmaps'], ['mcq', 'Practice MCQs'], ['interview', 'Interview questions']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`btn btn-sm${tab === id ? ' btn-primary' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {tab === 'roadmaps' && <RoadmapsTab stats={stats} reload={loadStats} />}
      {tab === 'mcq' && <QuestionsTab kind="mcq" roadmaps={stats?.perRoadmap || []} onChange={loadStats} />}
      {tab === 'interview' && <QuestionsTab kind="interview" roadmaps={stats?.perRoadmap || []} onChange={loadStats} />}
    </main>
  );
}

/* ------------------------------------------------------------- roadmaps -- */
function RoadmapsTab({ stats, reload }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [typed, setTyped] = useState('');
  const dialog = useRef(null);

  async function generate(roadmap) {
    setBusy(true);
    setMessage('');
    try {
      const r = unwrap(await api.post('/admin/content/generate', roadmap ? { roadmap } : {}));
      setMessage(`Added ${r.mcq} MCQs and ${r.interview} interview questions.`);
      await reload();
    } catch (e) {
      setMessage(showError(e, 'Could not generate questions.'));
    } finally {
      setBusy(false);
    }
  }

  function askDelete(r) {
    setToDelete(r);
    setTyped('');
    dialog.current?.showModal();
  }

  async function confirmDelete() {
    try {
      await api.del(`/roadmaps/${toDelete.slug}`);
      dialog.current?.close();
      setMessage(`Deleted the "${toDelete.title}" roadmap with its topics and questions.`);
      await reload();
    } catch (e) {
      setMessage(showError(e, 'Could not delete the roadmap.'));
    }
  }

  if (!stats) return <p className="status-line">Loading…</p>;
  return (
    <section>
      <div className="admin-cards">
        {[['Roadmaps', stats.roadmaps], ['Topics', stats.topics], ['Practice MCQs', stats.mcq], ['Interview questions', stats.interview], ['Users', stats.users]].map(([label, n]) => (
          <div className="card admin-card" key={label}>
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <p>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => generate()}>
          {busy ? 'Working…' : 'Generate missing questions for all roadmaps'}
        </button>{' '}
        <span className="hint-inline">Only adds questions that do not exist yet. Questions you edited or hid are never touched.</span>
      </p>
      {message && <p className="status-line" role="status">{message}</p>}
      <div className="table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>Roadmap</th><th>Topics</th><th>MCQs</th><th>Interview</th><th className="col-actions">Actions</th></tr>
          </thead>
          <tbody>
            {stats.perRoadmap.map((r) => (
              <tr key={r.slug}>
                <td data-label="Roadmap">{r.title} <span className="slug">{r.slug}</span></td>
                <td data-label="Topics">{r.topics}</td>
                <td data-label="MCQs">{r.mcq}</td>
                <td data-label="Interview">{r.interview}</td>
                <td className="cell-actions col-actions">
                  <div className="row-actions">
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => generate(r.slug)}>Generate</button>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => askDelete(r)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dialog ref={dialog} className="admin-dialog small">
        <h2>Delete roadmap?</h2>
        <p>This permanently removes <strong>{toDelete?.title}</strong> with all its topics, questions and learner progress. Type <code>{toDelete?.slug}</code> to confirm.</p>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type the roadmap slug to confirm" />
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="btn btn-danger" disabled={typed !== toDelete?.slug} onClick={confirmDelete}>Delete forever</button>
        </div>
      </dialog>
    </section>
  );
}

/* ------------------------------------------------------------ questions -- */
function QuestionsTab({ kind, roadmaps, onChange }) {
  const path = kind === 'mcq' ? '/admin/mcq' : '/admin/interview-questions';
  const [filters, setFilters] = useState({ roadmap: '', search: '', status: 'active', page: 1 });
  const [data, setData] = useState({ rows: [], total: 0, limit: 20 });
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const dialog = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get(path, { query: { ...filters, limit: 20 } });
      setData({ rows: res.data, total: res.meta.total, limit: res.meta.limit });
      setError('');
    } catch (e) {
      setError(showError(e, 'Could not load the questions.'));
    }
  }, [path, filters]);

  useEffect(() => {
    load();
  }, [load]);

  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));

  async function toggle(row) {
    try {
      if (row.isActive) await api.del(`${path}/${row.id}`);
      else await api.patch(`${path}/${row.id}`, { isActive: true });
      await load();
      onChange();
    } catch (e) {
      setError(showError(e, 'Could not update the question.'));
    }
  }

  function edit(row) {
    setEditing({ ...row });
    setError('');
    dialog.current?.showModal();
  }

  async function save() {
    try {
      const body =
        kind === 'mcq'
          ? { question: editing.question, options: editing.options, correctIndex: editing.correctIndex, explanation: editing.explanation }
          : { question: editing.question, modelAnswer: editing.modelAnswer, level: editing.level };
      await api.patch(`${path}/${editing.id}`, body);
      dialog.current?.close();
      await load();
    } catch (e) {
      setError(showError(e, 'Could not save the question.'));
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / data.limit));
  return (
    <section>
      <div className="admin-filters">
        <select value={filters.roadmap} onChange={(e) => set({ roadmap: e.target.value })} aria-label="Roadmap">
          <option value="">All roadmaps</option>
          {roadmaps.map((r) => <option key={r.slug} value={r.slug}>{r.title}</option>)}
        </select>
        <input type="search" placeholder="Search questions…" value={filters.search} onChange={(e) => set({ search: e.target.value })} aria-label="Search" />
        <select value={filters.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
          <option value="active">Active</option>
          <option value="hidden">Hidden</option>
          <option value="all">All</option>
        </select>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <p className="hint-inline">{data.total} questions</p>
      <div className="table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>Question</th><th>{kind === 'mcq' ? 'Answer' : 'Level'}</th><th>Roadmap</th><th className="col-actions">Actions</th></tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id} style={r.isActive ? undefined : { opacity: 0.55 }}>
                <td data-label="Question">{short(r.question)}</td>
                <td data-label={kind === 'mcq' ? 'Answer' : 'Level'}>{kind === 'mcq' ? r.options[r.correctIndex] : r.level}</td>
                <td data-label="Roadmap" className="slug">{r.roadmapSlug}</td>
                <td className="cell-actions col-actions">
                  <div className="row-actions">
                    <button type="button" className="btn btn-sm" onClick={() => edit(r)}>Edit</button>
                    <button type="button" className={`btn btn-sm${r.isActive ? ' btn-danger' : ''}`} onClick={() => toggle(r)}>{r.isActive ? 'Hide' : 'Restore'}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="admin-pager">
        <button type="button" className="btn btn-sm" disabled={filters.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>Previous</button>
        <span> Page {filters.page} of {pages} </span>
        <button type="button" className="btn btn-sm" disabled={filters.page >= pages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>Next</button>
      </p>

      <dialog ref={dialog} className="admin-dialog">
        <h2>Edit question</h2>
        {editing && (
          <>
            <label className="field">Question
              <textarea rows={3} value={editing.question} onChange={(e) => setEditing({ ...editing, question: e.target.value })} />
            </label>
            {kind === 'mcq' ? (
              <>
                {editing.options.map((o, i) => (
                  <label className="field" key={i}>
                    <span><input type="radio" name="correct" checked={editing.correctIndex === i} onChange={() => setEditing({ ...editing, correctIndex: i })} /> Option {String.fromCharCode(65 + i)}{editing.correctIndex === i ? ' (correct)' : ''}</span>
                    <input value={o} onChange={(e) => setEditing({ ...editing, options: editing.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                  </label>
                ))}
                <label className="field">Explanation
                  <textarea rows={3} value={editing.explanation} onChange={(e) => setEditing({ ...editing, explanation: e.target.value })} />
                </label>
              </>
            ) : (
              <>
                <label className="field">Model answer
                  <textarea rows={6} value={editing.modelAnswer} onChange={(e) => setEditing({ ...editing, modelAnswer: e.target.value })} />
                </label>
                <label className="field">Level
                  <select value={editing.level} onChange={(e) => setEditing({ ...editing, level: e.target.value })}>
                    <option value="fresher">Fresher</option>
                    <option value="junior">1-3 years</option>
                    <option value="mid">3-5 years</option>
                  </select>
                </label>
              </>
            )}
          </>
        )}
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={save}>Save</button>
        </div>
      </dialog>
    </section>
  );
}

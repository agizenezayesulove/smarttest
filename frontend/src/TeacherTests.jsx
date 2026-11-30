import React, { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  ListChecks,
  Pencil,
  Search,
  Trash2,
  Users,
  X
} from "lucide-react";

function StatCard({ Icon, label, value, tone, loading }) {
  return (
    <div className={`tt-stat ${tone}`}>
      <span className="tt-stat-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="tt-stat-label">{label}</span>
      {loading
        ? <span className="tt-stat-skeleton" aria-hidden="true" />
        : <strong className="tt-stat-value">{value}</strong>}
    </div>
  );
}

function EmptyState({ Icon, title, text, action }) {
  return (
    <div className="tt-empty">
      <span className="tt-empty-icon"><Icon size={24} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
      {action}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="tt-skeleton-card" aria-hidden="true">
      <div className="tt-sk-line short" />
      <div className="tt-sk-line wide" />
      <div className="tt-sk-line medium" />
      <div className="tt-sk-block" />
    </div>
  );
}

function createdTime(test) {
  const value = new Date(test.createdAt).getTime();
  return Number.isFinite(value) ? value : 0;
}

function TestCard({ test, onToggle, onEdit, onDelete }) {
  const hasAttempts = Number(test.attemptCount) > 0;
  return (
    <article className="tt-card">
      <div className="tt-card-top">
        <div className="tt-card-heading">
          <span className="tt-card-icon"><BookOpen size={17} aria-hidden="true" /></span>
          <div className="tt-card-copy">
            <h3>{test.title}</h3>
            <p>{test.subject || "No subject"}</p>
          </div>
        </div>
        <span className={`tt-status ${test.published ? "published" : "draft"}`}>
          {test.published ? <CheckCircle2 size={12} aria-hidden="true" /> : <ClipboardList size={12} aria-hidden="true" />}
          {test.published ? "Published" : "Draft"}
        </span>
      </div>

      {test.description && <p className="tt-desc">{test.description}</p>}

      <div className="tt-facts">
        <span><ListChecks size={13} aria-hidden="true" /> {test.questions.length} questions</span>
        <span><Clock size={13} aria-hidden="true" /> {test.durationMinutes} min</span>
        <span><Users size={13} aria-hidden="true" /> {test.attemptCount} attempts</span>
      </div>

    

      <div className="tt-card-actions">
        <button type="button" className="tt-action publish" onClick={() => onToggle(test._id, !test.published)}>
          {test.published ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
          {test.published ? "Unpublish" : "Publish"}
        </button>
        <button type="button" className="tt-action edit" onClick={() => onEdit(test._id)}>
          <Pencil size={14} aria-hidden="true" /> Edit
        </button>
        <button type="button" className="tt-action delete" onClick={() => onDelete(test._id)}>
          <Trash2 size={14} aria-hidden="true" /> Delete
        </button>
      </div>
    </article>
  );
}

export default function TeacherTests({ refresh, onChanged, onToast, onEdit, onCreate }) {
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("newest");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    api("/api/tests")
      .then(data => {
        if (!alive) return;
        setTests(Array.isArray(data) ? data : []);
      })
      .catch(e => {
        if (!alive) return;
        setTests([]);
        setError(e.message || "Unable to load your tests.");
        onToast(e.message || "Unable to load your tests.", "err");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [refresh]);

  async function toggle(id, published) {
    try {
      await api(`/api/tests/${id}/publish`, "PATCH", { published: published });
      onToast(published ? "Test is now available to students" : "Test is no longer available");
      onChanged();
    } catch (e) {
      onToast(e.message, "err");
    }
  }

  async function remove(id) {
    if (!window.confirm("Delete this test and all its scores? This cannot be undone.")) return;
    try {
      await api(`/api/tests/${id}`, "DELETE");
      onToast("Test deleted");
      onChanged();
    } catch (e) {
      onToast(e.message, "err");
    }
  }

  const stats = useMemo(() => ({
    total: tests.length,
    published: tests.filter(test => test.published).length,
    drafts: tests.filter(test => !test.published).length,
    attempts: tests.reduce((sum, test) => sum + (Number(test.attemptCount) || 0), 0)
  }), [tests]);

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = tests.filter(test => {
      if (needle) {
        const title = String(test.title || "").toLowerCase();
        const subject = String(test.subject || "").toLowerCase();
        if (!title.includes(needle) && !subject.includes(needle)) return false;
      }
      if (status === "published" && !test.published) return false;
      if (status === "draft" && test.published) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sort === "oldest") return createdTime(a) - createdTime(b);
      if (sort === "attempts") {
        return (Number(b.attemptCount) || 0) - (Number(a.attemptCount) || 0) || createdTime(b) - createdTime(a);
      }
      return createdTime(b) - createdTime(a);
    });
  }, [tests, search, status, sort]);

  const filtersActive = !!search.trim() || status !== "all" || sort !== "newest";

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setSort("newest");
  }

  return (
    <section className="card tt-page" aria-labelledby="ttTitle">
      <header className="tt-hero">
        <div className="tt-hero-copy">
          <span className="tt-eyebrow"><ClipboardList size={13} aria-hidden="true" /> Test management</span>
          <h2 id="ttTitle">My Tests</h2>
          <p>Create, publish and manage the exams your students take.</p>
        </div>
        <div className="tt-hero-actions">
          <span className="tt-total-pill">
            {loading ? "Loading…" : `${tests.length} total`}
          </span>
        </div>
      </header>

      <div className="tt-stats" aria-label="Test summary">
        <StatCard Icon={ClipboardList} label="Total Tests" value={stats.total} tone="navy" loading={loading} />
        <StatCard Icon={CheckCircle2} label="Published Tests" value={stats.published} tone="green" loading={loading} />
        <StatCard Icon={BookOpen} label="Draft Tests" value={stats.drafts} tone="blue" loading={loading} />
        <StatCard Icon={Users} label="Total Student Attempts" value={stats.attempts} tone="amber" loading={loading} />
      </div>

      {error ? (
        <div className="tt-alert" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <div>
            <strong>Unable to load your tests</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : loading ? (
        <div className="tt-grid" aria-label="Loading tests">
          {[1, 2, 3, 4].map(n => <SkeletonCard key={n} />)}
        </div>
      ) : !tests.length ? (
        <EmptyState
          Icon={ClipboardList}
          title="No tests yet. Create your first test."
          text="Use Create test in the navigation bar to add your first exam. Your published and draft tests will appear here."
        />
      ) : (
        <>
          <div className="tt-toolbar">
            <label className="tt-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search by title or subject"
                aria-label="Search by title or subject"
              />
              {search && (
                <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </label>

            <label className="tt-filter">
              <span>Status</span>
              <select value={status} onChange={event => setStatus(event.target.value)} aria-label="Filter by status">
                <option value="all">All Tests</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </label>

            <label className="tt-filter">
              <span>Sort</span>
              <select value={sort} onChange={event => setSort(event.target.value)} aria-label="Sort tests">
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="attempts">Most Attempts</option>
              </select>
            </label>

            <button type="button" className="tt-clear" onClick={clearFilters} disabled={!filtersActive}>
              Clear filters
            </button>
          </div>

          {rows.length ? (
            <div className="tt-grid">
              {rows.map(test => (
                <TestCard
                  key={test._id}
                  test={test}
                  onToggle={toggle}
                  onEdit={onEdit}
                  onDelete={remove}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              Icon={Search}
              title="No tests match your search or filters."
              text="Try another title or subject, or reset the status filter."
              action={
                <button type="button" className="tt-empty-action" onClick={clearFilters}>
                  Clear filters
                </button>
              }
            />
          )}
        </>
      )}
    </section>
  );
}

import React, { useEffect, useMemo, useState } from "react";
import { api, fmtDate, pctClass } from "./api";
import {
  AlertCircle,
  Award,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Eye,
  RotateCcw,
  Search,
  Target,
  TrendingUp,
  X
} from "lucide-react";

const RANGES = [
  { key: "all", label: "All scores" },
  { key: "high", label: "80% and above" },
  { key: "mid", label: "50% – 79%" },
  { key: "low", label: "Below 50%" }
];

const SORTS = [
  { key: "newest", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
  { key: "highest", label: "Highest score" },
  { key: "lowest", label: "Lowest score" }
];

function percentOf(attempt) {
  const value = Number(attempt && attempt.percentage);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
}

function titleOf(attempt) {
  return attempt && attempt.testId && attempt.testId.title ? attempt.testId.title : "-";
}

function subjectOf(attempt) {
  return attempt && attempt.testId && attempt.testId.subject ? attempt.testId.subject : "";
}

function timeOf(attempt) {
  const value = Date.parse(attempt && attempt.submittedAt);
  return Number.isFinite(value) ? value : 0;
}

// The current API does not store a pass mark or a result status. Only use one
// when it is actually present; never guess a threshold from the percentage.
function passInfo(attempt) {
  if (typeof attempt.passed === "boolean") {
    return { available: true, passed: attempt.passed, label: attempt.passed ? "Passed" : "Failed" };
  }

  const status = attempt.resultStatus || attempt.status;
  if (typeof status === "string" && status.trim()) {
    const key = status.trim().toLowerCase();
    if (["passed", "pass", "success"].includes(key)) return { available: true, passed: true, label: "Passed" };
    if (["failed", "fail"].includes(key)) return { available: true, passed: false, label: "Failed" };
  }

  const mark = attempt.passingMark ?? attempt.passMark ?? (attempt.testId && (attempt.testId.passingMark ?? attempt.testId.passMark));
  if (mark !== undefined && mark !== null && mark !== "") {
    const value = Number(mark);
    if (Number.isFinite(value)) {
      const passed = percentOf(attempt) >= value;
      return { available: true, passed, label: passed ? "Passed" : "Failed" };
    }
  }

  return { available: false, passed: null, label: "Score recorded" };
}

function StatCard({ Icon, label, value, note, tone }) {
  return (
    <div className={`ms-stat ${tone}`}>
      <span className="ms-stat-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="ms-stat-label">{label}</span>
      <strong className="ms-stat-value">{value}</strong>
      {note && <span className="ms-stat-note">{note}</span>}
    </div>
  );
}

function SkeletonBlock() {
  return (
    <div className="ms-skeleton" aria-hidden="true">
      <div className="ms-sk-line short" />
      <div className="ms-sk-line wide" />
      <div className="ms-sk-line" />
      <div className="ms-sk-line medium" />
    </div>
  );
}

function EmptyState({ Icon, title, text, children }) {
  return (
    <div className="ms-empty">
      <span className="ms-empty-icon"><Icon size={24} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
      {children}
    </div>
  );
}

export default function MyScores({ refresh, onReview }) {
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [range, setRange] = useState("all");
  const [sort, setSort] = useState("newest");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api("/api/tests/mine/all")
      .then(data => {
        if (!alive) return;
        setAttempts(Array.isArray(data) ? data : []);
        setError("");
      })
      .catch(e => {
        if (!alive) return;
        setAttempts([]);
        setError(e.message || "Unable to load your scores.");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // refresh is the existing reload trigger. The component has no onToast prop.
  }, [refresh]);

  // One scoped dataset drives the whole dashboard: cards, overview and results.
  const filteredAttempts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return attempts.filter(attempt => {
      if (needle) {
        const title = titleOf(attempt).toLowerCase();
        const subject = subjectOf(attempt).toLowerCase();
        if (!title.includes(needle) && !subject.includes(needle)) return false;
      }
      const percent = percentOf(attempt);
      if (range === "high" && percent < 80) return false;
      if (range === "mid" && (percent < 50 || percent >= 80)) return false;
      if (range === "low" && percent >= 50) return false;
      return true;
    });
  }, [attempts, search, range]);

  const stats = useMemo(() => {
    const count = filteredAttempts.length;
    const sum = filteredAttempts.reduce((total, attempt) => total + percentOf(attempt), 0);
    const average = count ? Math.round(sum / count) : 0;
    const highest = count ? Math.max(...filteredAttempts.map(percentOf)) : 0;
    const passes = filteredAttempts.map(passInfo);
    const passAvailable = passes.some(item => item.available);
    const passed = passes.filter(item => item.available && item.passed).length;
    return { count, average, highest, passed, passAvailable };
  }, [filteredAttempts]);

  const overview = useMemo(() => {
    if (!stats.count) return { label: "No results yet", tone: "neutral" };
    const level = pctClass(stats.average);
    if (level === "hi") return { label: "Strong performance", tone: "hi" };
    if (level === "lo") return { label: "Needs attention", tone: "lo" };
    return { label: "Steady progress", tone: "mid" };
  }, [stats]);

  const rows = useMemo(() => {
    return [...filteredAttempts].sort((a, b) => {
      if (sort === "oldest") return timeOf(a) - timeOf(b);
      if (sort === "highest") return percentOf(b) - percentOf(a) || timeOf(b) - timeOf(a);
      if (sort === "lowest") return percentOf(a) - percentOf(b) || timeOf(b) - timeOf(a);
      return timeOf(b) - timeOf(a);
    });
  }, [filteredAttempts, sort]);

  const scopeActive = !!search || range !== "all";
  const filtersActive = scopeActive || sort !== "newest";

  function clearFilters() {
    setSearch("");
    setRange("all");
    setSort("newest");
  }

  return (
    <section className="my-scores" aria-labelledby="myScoresTitle">
      <header className="ms-hero">
        <div className="ms-hero-copy">
          <span className="ms-eyebrow"><BarChart3 size={14} aria-hidden="true" /> Performance dashboard</span>
          <h2 id="myScoresTitle">My Scores</h2>
          <p>Track your exam performance, review your results, and monitor your learning progress.</p>
        </div>
        <span className="ms-hero-icon" aria-hidden="true"><TrendingUp size={28} /></span>
      </header>

      <div className="ms-stats" aria-label="Score summary">
        <StatCard
          Icon={ClipboardList}
          label="Total Exams Taken"
          value={stats.count}
          note={scopeActive ? `${stats.count} of ${attempts.length} shown` : undefined}
          tone="navy"
        />
        <StatCard Icon={TrendingUp} label="Average Score" value={`${stats.average}%`} tone="blue" />
        <StatCard Icon={Award} label="Highest Score" value={`${stats.highest}%`} tone="amber" />
        <StatCard
          Icon={CheckCircle2}
          label="Passed Exams"
          value={!stats.count ? 0 : stats.passAvailable ? stats.passed : "—"}
          note={!stats.count ? (scopeActive ? "No matches" : "No results yet") : stats.passAvailable ? `${stats.passed} reported` : "Not configured"}
          tone="green"
        />
      </div>

      <section className="ms-overview" aria-label="Performance overview">
        <div className="ms-overview-main">
          <span className="ms-overview-label">Overall performance</span>
          <div className="ms-overview-value">{stats.average}%</div>
          <span className={`ms-indicator ${overview.tone}`}>{overview.label}</span>
          <p>
            Average of {stats.count} completed {stats.count === 1 ? "exam" : "exams"}
            {scopeActive ? ` (of ${attempts.length} total)` : ""}. Based only on recorded attempts.
          </p>
        </div>
        <div className="ms-overview-side">
          <div className="ms-progress-head">
            <span>Visual progress</span>
            <strong>{stats.average}%</strong>
          </div>
          <div className="ms-progress" role="img" aria-label={`Average score ${stats.average} percent`}>
            <span style={{ width: `${stats.average}%` }} />
          </div>
          <div className="ms-overview-facts">
            <span><ClipboardList size={14} aria-hidden="true" /> {stats.count} completed{scopeActive ? ` / ${attempts.length}` : ""}</span>
            <span><Target size={14} aria-hidden="true" /> Highest {stats.highest}%</span>
          </div>
        </div>
      </section>

      {!loading && !error && !!attempts.length && (
        <div className="ms-toolbar">
          <label className="ms-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search by title or subject"
              aria-label="Search by title or subject"
            />
            {search && (
              <button type="button" className="ms-clear-icon" onClick={() => setSearch("")} aria-label="Clear search">
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </label>

          <label className="ms-field">
            <span>Score range</span>
            <select value={range} onChange={event => setRange(event.target.value)}>
              {RANGES.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
          </label>

          <label className="ms-field">
            <span>Sort by</span>
            <select value={sort} onChange={event => setSort(event.target.value)}>
              {SORTS.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
          </label>

          <button type="button" className="ms-clear" onClick={clearFilters} disabled={!filtersActive}>
            <RotateCcw size={14} aria-hidden="true" /> Clear filters
          </button>
        </div>
      )}

      {loading ? (
        <div className="ms-grid" aria-label="Loading exam results">
          {[1, 2, 3, 4].map(n => <SkeletonBlock key={n} />)}
        </div>
      ) : error ? (
        <EmptyState
          Icon={AlertCircle}
          title="Couldn't load your scores"
          text={error}
        />
      ) : !attempts.length ? (
        <EmptyState
          Icon={ClipboardList}
          title="You haven't taken any tests yet."
          text="Your completed exams and results will appear here after you submit a test."
        />
      ) : !rows.length ? (
        <EmptyState
          Icon={Search}
          title="No results match your search or filters."
          text="Try another title, change the score range, or clear the filters."
        >
          <button type="button" className="btn sm ms-empty-action" onClick={clearFilters}>
            <RotateCcw size={14} aria-hidden="true" /> Clear filters
          </button>
        </EmptyState>
      ) : (
        <>
          <div className="ms-table-wrap">
            <table className="ms-table">
              <thead>
                <tr>
                  <th>Test Name</th>
                  <th>Score</th>
                  <th>Percentage</th>
                  <th>Completion Date</th>
                  <th>Result Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(attempt => {
                  const percent = percentOf(attempt);
                  const pass = passInfo(attempt);
                  return (
                    <tr key={attempt._id}>
                      <td>
                        <div className="ms-test-name">{titleOf(attempt)}</div>
                        {subjectOf(attempt) && <div className="ms-test-subject">{subjectOf(attempt)}</div>}
                      </td>
                      <td><strong className="ms-score">{attempt.score}/{attempt.totalPoints}</strong></td>
                      <td>
                        <span className={"pct " + pctClass(percent)}>{percent}%</span>
                        <span className="ms-inline-bar"><span style={{ width: `${percent}%` }} /></span>
                      </td>
                      <td><span className="ms-date"><CalendarDays size={13} aria-hidden="true" /> {fmtDate(attempt.submittedAt)}</span></td>
                      <td>
                        {pass.available ? (
                          <span className={`ms-badge ${pass.passed ? "pass" : "fail"}`}>
                            {pass.passed ? <CheckCircle2 size={13} aria-hidden="true" /> : <AlertCircle size={13} aria-hidden="true" />}
                            {pass.label}
                          </span>
                        ) : (
                          <span className="ms-badge neutral" title="No pass mark or result status is available">{percent}% recorded</span>
                        )}
                      </td>
                      <td>
                        <button type="button" className="btn sm ms-view" onClick={() => onReview(attempt)}>
                          <Eye size={14} aria-hidden="true" /> View Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="ms-mobile-list">
            {rows.map(attempt => {
              const percent = percentOf(attempt);
              const pass = passInfo(attempt);
              return (
                <article className="ms-result-card" key={attempt._id}>
                  <div className="ms-result-top">
                    <span className="ms-result-title">{titleOf(attempt)}</span>
                    {pass.available ? (
                      <span className={`ms-badge ${pass.passed ? "pass" : "fail"}`}>{pass.label}</span>
                    ) : (
                      <span className="ms-badge neutral">{percent}% recorded</span>
                    )}
                  </div>
                  {subjectOf(attempt) && <div className="ms-test-subject">{subjectOf(attempt)}</div>}
                  <div className="ms-result-score">
                    <strong className={"pct " + pctClass(percent)}>{percent}%</strong>
                    <span>{attempt.score}/{attempt.totalPoints} points</span>
                  </div>
                  <div className="ms-result-meta"><CalendarDays size={13} aria-hidden="true" /> {fmtDate(attempt.submittedAt)}</div>
                  <button type="button" className="btn sm ms-view" onClick={() => onReview(attempt)}>
                    <Eye size={14} aria-hidden="true" /> View Details
                  </button>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

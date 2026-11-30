import React, { useEffect, useMemo, useState } from "react";
import { api, fmtDate } from "./api";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  GraduationCap,
  ListChecks,
  Play,
  Search,
  Target,
  TrendingUp,
  X
} from "lucide-react";

const TABS = [
  { key: "all", label: "All Tests" },
  { key: "available", label: "Available" },
  { key: "completed", label: "Completed" }
];

function StatCard({ Icon, label, value, tone }) {
  return (
    <div className={`st-stat ${tone}`}>
      <span className="st-stat-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="st-stat-label">{label}</span>
      <strong className="st-stat-value">{value}</strong>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="st-skeleton" aria-hidden="true">
      <div className="st-sk-line short" />
      <div className="st-sk-line wide" />
      <div className="st-sk-block" />
      <div className="st-sk-line" />
    </div>
  );
}

function EmptyState({ Icon, title, text }) {
  return (
    <div className="st-empty">
      <span className="st-empty-icon"><Icon size={24} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

export default function StudentTests({ refresh, onStart, onReview, onToast }) {
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api("/api/tests")
      .then(data => {
        if (!alive) return;
        setTests(Array.isArray(data) ? data : []);
        setError("");
      })
      .catch(e => {
        if (!alive) return;
        setTests([]);
        setError(e.message);
        onToast(e.message, "err");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // The refresh counter is the existing reload trigger; onToast is intentionally
    // not a dependency because App recreates it on every render.
  }, [refresh]);

  const stats = useMemo(() => {
    const completed = tests.filter(t => t.myAttempt);
    const totalPercentage = completed.reduce((sum, t) => sum + (Number(t.myAttempt.percentage) || 0), 0);
    return {
      all: tests.length,
      available: tests.length - completed.length,
      completed: completed.length,
      average: completed.length ? Math.round(totalPercentage / completed.length) : 0
    };
  }, [tests]);

  const visibleTests = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return tests.filter(t => {
      if (tab === "available" && t.myAttempt) return false;
      if (tab === "completed" && !t.myAttempt) return false;
      if (!needle) return true;
      const title = String(t.title || "").toLowerCase();
      const subject = String(t.subject || "").toLowerCase();
      return title.includes(needle) || subject.includes(needle);
    });
  }, [tests, tab, search]);

  return (
    <section className="student-tests" aria-labelledby="studentTestsTitle">
      <header className="st-hero">
        <div className="st-hero-copy">
          <span className="st-eyebrow"><GraduationCap size={14} aria-hidden="true" /> Student exams</span>
          <h2 id="studentTestsTitle">My Tests</h2>
          <p>Explore your exams, track your progress, and review your performance.</p>
        </div>
        <span className="st-hero-icon" aria-hidden="true"><ClipboardList size={28} /></span>
      </header>

      <div className="st-stats" aria-label="Exam activity summary">
        <StatCard Icon={ClipboardList} label="Total Tests" value={stats.all} tone="navy" />
        <StatCard Icon={Play} label="Available Tests" value={stats.available} tone="blue" />
        <StatCard Icon={CheckCircle2} label="Completed Tests" value={stats.completed} tone="green" />
        <StatCard Icon={TrendingUp} label="Average Score" value={`${stats.average}%`} tone="amber" />
      </div>

      <div className="st-toolbar">
        <div className="st-tabs" role="tablist" aria-label="Test categories">
          {TABS.map(item => (
            <button
              type="button"
              key={item.key}
              role="tab"
              aria-selected={tab === item.key}
              className={tab === item.key ? "active" : ""}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              <span>{stats[item.key]}</span>
            </button>
          ))}
        </div>

        <label className="st-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search by title or subject"
            aria-label="Search by title or subject"
          />
          {search && (
            <button type="button" className="st-clear" onClick={() => setSearch("")} aria-label="Clear search">
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </label>
      </div>

      {loading ? (
        <div className="st-grid" aria-label="Loading tests">
          {[1, 2, 3, 4].map(n => <SkeletonCard key={n} />)}
        </div>
      ) : visibleTests.length ? (
        <div className="st-grid">
          {visibleTests.map(t => {
            const done = !!t.myAttempt;
            const attempt = t.myAttempt;
            const percent = Math.max(0, Math.min(100, Number(attempt && attempt.percentage) || 0));
            return (
              <article className="st-card" key={t._id}>
                <div className="st-card-top">
                  <span className={`st-status ${done ? "completed" : "available"}`}>
                    {done ? <CheckCircle2 size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                    {done ? "Completed" : "Available"}
                  </span>
                  <span className="st-card-subject">
                    <BookOpen size={13} aria-hidden="true" /> {t.subject || "General"}
                  </span>
                </div>

                <h3>{t.title}</h3>
                {t.description && <p className="st-desc">{t.description}</p>}

                <div className="st-meta">
                  <span><ListChecks size={14} aria-hidden="true" /> {t.questions ? t.questions.length : 0} questions</span>
                  <span><Clock size={14} aria-hidden="true" /> {t.durationMinutes} min</span>
                  {done && <span><CalendarDays size={14} aria-hidden="true" /> {fmtDate(attempt.submittedAt)}</span>}
                </div>

                {done ? (
                  <div className="st-score">
                    <div className="st-score-main">
                      <Target size={18} aria-hidden="true" />
                      <strong>{percent}%</strong>
                      <span>{attempt.score}/{attempt.totalPoints} points</span>
                    </div>
                    <div className="st-score-bar"><span style={{ width: `${percent}%` }} /></div>
                  </div>
                ) : (
                  <p className="st-available-note">This exam is published for your class. You can start it now.</p>
                )}

                <div className="st-actions">
                  {done ? (
                    <button type="button" className="btn sm" onClick={() => onReview(t.myAttempt)}>
                      <CheckCircle2 size={15} aria-hidden="true" /> Review Answers
                    </button>
                  ) : (
                    <button type="button" className="btn primary sm" onClick={() => onStart(t)}>
                      <Play size={15} aria-hidden="true" /> Start Exam
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          Icon={error ? X : search ? Search : tab === "completed" ? CheckCircle2 : ClipboardList}
          title={error ? "Couldn't load your tests" : search ? "No tests match your search." : tab === "completed" ? "No completed tests yet" : "No tests available right now"}
          text={error
            ? "Your tests could not be loaded. Please try again in a moment."
            : search
              ? "Try another title or subject, or clear the search."
              : tab === "completed"
                ? "Finish an exam and your result will appear here."
                : "Your exams will appear here once your teacher publishes them."}
        />
      )}
    </section>
  );
}

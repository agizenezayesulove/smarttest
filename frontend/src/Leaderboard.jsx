import React, { useEffect, useState } from "react";
import { api, fmtDate, getApiUrl, pctClass } from "./api";
import {
  AlertCircle,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  Target,
  Trophy,
  X
} from "lucide-react";

const EXPORT_RANGE_LABELS = {
  top5: "Top 5",
  top10: "Top 10",
  top20: "Top 20",
  all: "All ranked students"
};

function StatCard({ Icon, label, value, tone }) {
  return (
    <div className={`lb-stat ${tone}`}>
      <span className="lb-stat-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="lb-stat-label">{label}</span>
      <strong className="lb-stat-value">{value}</strong>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="lb-skeleton" aria-hidden="true">
      <div className="lb-sk-line short" />
      <div className="lb-sk-line wide" />
      <div className="lb-sk-line medium" />
    </div>
  );
}

function EmptyState({ Icon, title, text }) {
  return (
    <div className="lb-empty">
      <span className="lb-empty-icon"><Icon size={24} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

function ErrorState({ message }) {
  return (
    <div className="lb-alert" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div>
        <strong>Something went wrong</strong>
        <p>{message}</p>
      </div>
    </div>
  );
}

function RankBadge({ rank }) {
  const top = rank <= 3;
  return (
    <span className={`lb-rank${top ? ` top top-${rank}` : ""}`} aria-label={`Rank ${rank}`}>
      {top ? <Award size={15} aria-hidden="true" /> : null}
      {rank}
    </span>
  );
}

function PercentCell({ value }) {
  const percent = Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 0;
  return (
    <div className="lb-pct">
      <span className={"pct " + pctClass(percent)}>{percent}%</span>
      <span className="lb-pct-bar"><span style={{ width: `${percent}%` }} /></span>
    </div>
  );
}

export default function Leaderboard({ refresh, focusTestId, isTeacher, onToast }) {
  const [overview, setOverview] = useState({ rows: [], testCount: 0 });
  const [tests, setTests] = useState([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState(null);
  const [eligible, setEligible] = useState(null);

  const [loadingTests, setLoadingTests] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [eligibleLoading, setEligibleLoading] = useState(false);
  const [overviewError, setOverviewError] = useState("");
  const [testsError, setTestsError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [eligibleError, setEligibleError] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportRange, setExportRange] = useState("top10");
  const [exportFormat, setExportFormat] = useState("xlsx");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportSuccess, setExportSuccess] = useState("");

  useEffect(() => {
    let alive = true;
    setLoadingTests(true);
    setOverviewError("");
    setTestsError("");

    api("/api/results/overview")
      .then(data => {
        if (!alive) return;
        setOverview(data && Array.isArray(data.rows) ? data : { rows: [], testCount: 0 });
      })
      .catch(e => {
        if (!alive) return;
        setOverview({ rows: [], testCount: 0 });
        setOverviewError(e.message || "Unable to load the leaderboard overview.");
      });

    api("/api/tests")
      .then(all => {
        if (!alive) return;
        const visible = isTeacher ? all : all.filter(t => t.published);
        setTests(visible);
        setSelected(focusTestId || (visible.length ? visible[0]._id : ""));
      })
      .catch(e => {
        if (!alive) return;
        setTests([]);
        setSelected("");
        setTestsError(e.message || "Unable to load tests.");
      })
      .finally(() => { if (alive) setLoadingTests(false); });

    return () => { alive = false; };
  }, [refresh, focusTestId, isTeacher]);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      setDetailError("");
      return;
    }
    let alive = true;
    setDetailLoading(true);
    setDetailError("");
    api(`/api/results/${selected}`)
      .then(data => { if (alive) setDetail(data); })
      .catch(e => {
        if (!alive) return;
        setDetail(null);
        setDetailError(e.message || "Unable to load this leaderboard.");
      })
      .finally(() => { if (alive) setDetailLoading(false); });
    return () => { alive = false; };
  }, [selected]);

  // Eligible students follow the test picked in "Leaderboard by test".
  // This is a name list only — no scores are fetched or displayed here.
  useEffect(() => {
    if (!isTeacher || !selected) {
      setEligible(null);
      setEligibleError("");
      return;
    }
    let alive = true;
    setEligibleLoading(true);
    setEligibleError("");
    api(`/api/results/${selected}/eligible`)
      .then(data => { if (alive) setEligible(data && data.test ? data : null); })
      .catch(e => {
        if (!alive) return;
        setEligible(null);
        setEligibleError(e.message || "Unable to load allowed students.");
      })
      .finally(() => { if (alive) setEligibleLoading(false); });
    return () => { alive = false; };
  }, [selected, isTeacher]);

  const selectedTest = tests.find(t => t._id === selected);
  const testTitle = (detail && detail.test && detail.test.title) || (selectedTest && selectedTest.title) || "";
  const rows = (detail && Array.isArray(detail.rows) ? detail.rows : []);
  const attemptedCount = detail ? (detail.attemptedCount ?? rows.length) : 0;
  const totalPoints = detail && detail.test ? detail.test.totalPoints : 0;
  const eligibleRows = eligible && Array.isArray(eligible.rows) ? eligible.rows : [];
  const eligibleTitle = (eligible && eligible.test && eligible.test.title) || testTitle;
  const topError = overviewError || testsError;

  // The export is generated by the teacher-only results endpoint. The browser
  // receives a file (not JSON), so this uses fetch directly instead of api().
  async function handleExport() {
    if (!selected) return;
    setExporting(true);
    setExportError("");
    setExportSuccess("");
    try {
      const params = new URLSearchParams({
        testId: selected,
        range: exportRange,
        format: exportFormat
      });
      const response = await fetch(getApiUrl(`/api/results/export?${params.toString()}`), {
        credentials: "include"
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || "Unable to prepare the export.");
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const fileNameMatch = disposition.match(/filename="?([^";]+)"?/);
      const fileName = fileNameMatch ? fileNameMatch[1] : `Top_Performing_Students.${exportFormat}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      const message = `${exportFormat.toUpperCase()} export downloaded · ${EXPORT_RANGE_LABELS[exportRange]}`;
      setExportSuccess(message);
      if (onToast) onToast(message);
    } catch (error) {
      const message = error.message || "Unable to prepare the export.";
      setExportError(message);
      if (onToast) onToast(message, true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="leaderboard" aria-labelledby="leaderboardTitle">
      <header className="lb-hero">
        <div className="lb-hero-copy">
          <span className="lb-eyebrow"><Trophy size={14} aria-hidden="true" /> Examination rankings</span>
          <h2 id="leaderboardTitle">Leaderboard</h2>
          <p>Compare exam results by test and review the students allowed to take each exam.</p>
        </div>
        <span className="lb-hero-icon" aria-hidden="true"><Trophy size={28} /></span>
      </header>

      {topError && <ErrorState message={topError} />}

      <section className="lb-card lb-picker" aria-labelledby="lbPickerTitle">
        <div className="lb-card-head">
          <div>
            <h3 id="lbPickerTitle">Leaderboard by test</h3>
            <p>Choose a test to see its ranking and summary.</p>
          </div>
          <div className="lb-picker-actions">
            <span className="lb-scope-pill">
              {overview.testCount} {overview.testCount === 1 ? "test" : "tests"} · {overview.rows.length} ranked
            </span>
            {isTeacher && (
              <button
                type="button"
                className="btn sm lb-export-toggle"
                onClick={() => setExportOpen(value => !value)}
                disabled={!selected || !rows.length}
                aria-expanded={exportOpen}
                title="Download the ranked students for this test"
              >
                <Download size={14} aria-hidden="true" /> Export
              </button>
            )}
          </div>
        </div>

        {loadingTests ? (
          <div className="lb-skeleton-inline" aria-hidden="true">
            <div className="lb-sk-line short" />
            <div className="lb-sk-block" />
          </div>
        ) : !tests.length ? (
          <EmptyState
            Icon={ClipboardList}
            title="No tests are available right now."
            text="Tests will appear here once they are published for your account."
          />
        ) : (
          <>
            <label className="lb-select">
              <span>Select a test</span>
              <select
                aria-label="Select a test"
                value={selected}
                onChange={event => {
                  setSelected(event.target.value);
                  setExportSuccess("");
                  setExportError("");
                }}
              >
                {tests.map(t => <option value={t._id} key={t._id}>{t.title}</option>)}
              </select>
            </label>
            {testTitle && (
              <div className="lb-selected-test">
                <BookOpen size={15} aria-hidden="true" />
                <span>{testTitle}</span>
              </div>
            )}
          </>
        )}

        {isTeacher && exportOpen && selected && (
          <div className="lb-export-panel" aria-label="Export leaderboard">
            <div className="lb-export-head">
              <div>
                <strong>Download ranked students</strong>
                <p>Exports the ranking shown above. Teacher access only.</p>
              </div>
              <button
                type="button"
                className="lb-export-close"
                onClick={() => setExportOpen(false)}
                aria-label="Close export options"
                title="Close export options"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {exportError && (
              <div className="lb-export-message error" role="alert">
                <AlertCircle size={14} aria-hidden="true" /> {exportError}
              </div>
            )}
            {exportSuccess && (
              <div className="lb-export-message success" role="status">
                <CheckCircle2 size={14} aria-hidden="true" /> {exportSuccess}
              </div>
            )}

            <div className="lb-export-controls">
              <label className="lb-export-field">
                <span>Test</span>
                <select
                  value={selected}
                  onChange={event => {
                    setSelected(event.target.value);
                    setExportSuccess("");
                    setExportError("");
                  }}
                  aria-label="Test to export"
                >
                  {tests.map(t => <option key={t._id} value={t._id}>{t.title}</option>)}
                </select>
              </label>
              <label className="lb-export-field">
                <span>Range</span>
                <select
                  value={exportRange}
                  onChange={event => setExportRange(event.target.value)}
                  aria-label="Export range"
                >
                  <option value="top5">Top 5</option>
                  <option value="top10">Top 10</option>
                  <option value="top20">Top 20</option>
                  <option value="all">All ranked students</option>
                </select>
              </label>
              <label className="lb-export-field">
                <span>Format</span>
                <select
                  value={exportFormat}
                  onChange={event => setExportFormat(event.target.value)}
                  aria-label="Export format"
                >
                  <option value="xlsx">Excel (.xlsx)</option>
                  <option value="csv">CSV (.csv)</option>
                  <option value="pdf">PDF (.pdf)</option>
                </select>
              </label>
              <button
                type="button"
                className="btn sm lb-export-download"
                onClick={handleExport}
                disabled={exporting || !selected}
              >
                {exporting
                  ? <Loader2 size={14} className="lb-spin" aria-hidden="true" />
                  : <FileSpreadsheet size={14} aria-hidden="true" />}
                {exporting ? "Preparing..." : "Download"}
              </button>
            </div>

            <p className="lb-export-note">
              Includes rank, full name, student identification code, school, class, test title, subject, total marks,
              obtained marks, percentage and completion date. The header and footer show the system and school name,
              generation date and selected range.
            </p>
          </div>
        )}
      </section>

      {detailLoading ? (
        <div className="lb-grid" aria-label="Loading leaderboard">
          {[1, 2, 3].map(n => <SkeletonCard key={n} />)}
        </div>
      ) : detailError ? (
        <ErrorState message={detailError} />
      ) : !detail ? (
        <EmptyState
          Icon={ClipboardList}
          title="No test selected"
          text="Choose a test above to load its leaderboard."
        />
      ) : (
        <>
          <div className="lb-stats" aria-label="Leaderboard summary">
            <StatCard Icon={ClipboardList} label="Total Attempts" value={attemptedCount} tone="blue" />
            <StatCard Icon={Award} label="Total Points" value={totalPoints} tone="amber" />
            <StatCard Icon={GraduationCap} label="Students Shown" value={rows.length} tone="green" />
          </div>

          <section className="lb-card" aria-labelledby="lbResultsTitle">
            <div className="lb-card-head">
              <div>
                <h3 id="lbResultsTitle">Top performers</h3>
                <p>{testTitle} · {attemptedCount} {attemptedCount === 1 ? "attempt" : "attempts"} recorded</p>
              </div>
              <span className="lb-count-pill">{rows.length} ranked</span>
            </div>

            {rows.length ? (
              <>
                <div className="lb-table-wrap">
                  <table className="lb-table">
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Student Name</th>
                        <th>Student Code</th>
                        <th>Class</th>
                        <th>School</th>
                        <th>Score</th>
                        <th>Percentage</th>
                        <th>Submission Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(r => (
                        <tr key={r.studentId}>
                          <td><RankBadge rank={r.rank} /></td>
                          <td><span className="lb-student">{r.name}</span></td>
                          <td>{r.code || "-"}</td>
                          <td>{r.className || "-"}</td>
                          <td>{r.school || "-"}</td>
                          <td><strong className="lb-score">{r.score}/{r.totalPoints}</strong></td>
                          <td><PercentCell value={r.percentage} /></td>
                          <td><span className="lb-date"><CalendarDays size={13} aria-hidden="true" /> {fmtDate(r.submittedAt)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="lb-mobile-list">
                  {rows.map(r => (
                    <article className="lb-rank-card" key={r.studentId}>
                      <div className="lb-rank-card-top">
                        <RankBadge rank={r.rank} />
                        <span className="lb-student">{r.name}</span>
                      </div>
                      <div className="lb-rank-card-meta">
                        <span>{r.code || "-"}</span>
                        <span>{r.className || "-"}</span>
                        <span>{r.school || "-"}</span>
                      </div>
                      <div className="lb-rank-card-score">
                        <strong className="lb-score">{r.score}/{r.totalPoints}</strong>
                        <PercentCell value={r.percentage} />
                      </div>
                      <div className="lb-rank-card-date"><CalendarDays size={13} aria-hidden="true" /> {fmtDate(r.submittedAt)}</div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <EmptyState
                Icon={Target}
                title="No student has taken it yet."
                text="Attempts will appear here as soon as students submit this test."
              />
            )}
          </section>
        </>
      )}

      {isTeacher && (
        <section className="lb-card" aria-labelledby="lbEligibleTitle">
          <div className="lb-card-head">
            <div>
              <h3 id="lbEligibleTitle">Students allowed for this test</h3>
              <p>
                Students permitted to take <strong>{eligibleTitle || "the selected test"}</strong>, based on its class
                selection. This list does not display scores.
              </p>
            </div>
            <span className="lb-count-pill">{eligibleRows.length} eligible</span>
          </div>

          {!selected ? (
            <EmptyState
              Icon={GraduationCap}
              title="No test selected"
              text="Choose a test above to see the students allowed to take it."
            />
          ) : eligibleLoading ? (
            <div className="lb-grid" aria-label="Loading allowed students">
              {[1, 2].map(n => <SkeletonCard key={n} />)}
            </div>
          ) : eligibleError ? (
            <ErrorState message={eligibleError} />
          ) : !eligible || !eligibleRows.length ? (
            <EmptyState
              Icon={GraduationCap}
              title="No student matches the selected classes."
              text="Update the class selection on the test to allow students to take it."
            />
          ) : (
            <>
              <div className="lb-table-wrap">
                <table className="lb-table">
                  <thead>
                    <tr>
                      <th>Number</th>
                      <th>Student Name</th>
                      <th>Student Code</th>
                      <th>Class</th>
                      <th>School</th>
                    </tr>
                  </thead>
                  <tbody>
                    {eligibleRows.map((r, index) => (
                      <tr key={r.studentId}>
                        <td><span className="lb-number">{index + 1}</span></td>
                        <td><span className="lb-student">{r.name}</span></td>
                        <td>{r.code || "-"}</td>
                        <td>{r.className || "-"}</td>
                        <td>{r.school || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="lb-mobile-list">
                {eligibleRows.map((r, index) => (
                  <article className="lb-rank-card lb-eligible-card" key={r.studentId}>
                    <div className="lb-rank-card-top">
                      <span className="lb-number">{index + 1}</span>
                      <span className="lb-student">{r.name}</span>
                    </div>
                    <div className="lb-rank-card-meta">
                      <span>{r.code || "-"}</span>
                      <span>{r.className || "-"}</span>
                      <span>{r.school || "-"}</span>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </section>
  );
}

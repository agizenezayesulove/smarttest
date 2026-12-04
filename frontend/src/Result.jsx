import React from "react";

export default function Result({ data, onBack, onScores }) {
  const r = data.result || data;
  const review = data.review || [];
  const count = r.questionCount || (r.answers ? r.answers.length : r.correctCount);

  let message = "📚 Review what you missed";
  if (r.percentage >= 80) message = "🎉 Excellent work!";
  else if (r.percentage >= 50) message = "👍 Good job";

  return (
    <div className="card">
      <div className="score-hero">
        <div className="num">{r.percentage}%</div>
        <div className="lbl">{r.score} / {r.totalPoints} points · {r.correctCount} of {count} answers correct</div>
        <div style={{ marginTop: 8 }}>{message}</div>
      </div>

      {r.autoSubmitted && (
        <div className="monitor-warning" role="status">
          Submitted automatically by camera monitoring: {r.autoSubmitReason || "Monitoring policy"}
        </div>
      )}

      <h3>Answer review</h3>
      {review.length ? review.map(v => {
        const type = String(v.type || "mcq");
        let givenLabel = "";
        let correctLabel = "";
        let isCorrect = v.correct === true;

        if (type === "mcq" || type === "true_false") {
          givenLabel = v.given < 0 ? "(no answer)" : (v.options && v.options[v.given]) || "";
          correctLabel = (v.options && v.options[v.correctIndex]) || "";
        } else if (type === "matching") {
          const pairs = v.matchingPairs || [];
          const given = v.given || [];
          givenLabel = pairs.map((p, idx) => {
            const sm = given[idx] >= 0 ? pairs[given[idx]]?.right : "(no match)";
            return `${p.left} → ${sm}`;
          }).join("; ");
          correctLabel = pairs.map(p => `${p.left} → ${p.right}`).join("; ");
        } else if (type === "fill_in_gaps") {
          const gaps = v.gaps || [];
          const given = v.given || [];
          givenLabel = gaps.map((gap, idx) => {
            const ans = given[idx] || "";
            const isGapCorrect = gap.correct;
            return `"${gap.text}" → "${ans}"${isGapCorrect ? " ✅" : " ❌"}`;
          }).join("; ");
          correctLabel = gaps.map(g => `"${g.text}" → "${g.answers.join(" / ")}"`).join("; ");
        } else if (type === "short_answer") {
          givenLabel = v.given || "(no answer)";
          correctLabel = "See marking guide (teacher-graded)";
          isCorrect = v.correct === true; // null means not yet graded
        }

        return (
          <div className={"review " + (isCorrect ? "good" : "")} key={v.question}>
            <strong>{v.question}. {v.text}</strong>
            <div>Your answer: <b>{givenLabel}</b> {isCorrect ? "✅" : v.correct === null ? "⏳" : "❌"}</div>
            {!isCorrect && v.correct !== null && <div>Correct answer: <b>{correctLabel}</b></div>}
            {type === "short_answer" && <div>Marking guide: <i>{v.markingGuide || ""}</i></div>}
            <div>Points: {v.earned}/{v.points}</div>
          </div>
        );
      }) : <p className="empty">No saved answers for this attempt.</p>}

      <div className="form-actions">
        <button type="button" className="btn primary" onClick={onBack}>Back to tests</button>
        <button type="button" className="btn" onClick={onScores}>My scores</button>
      </div>
    </div>
  );
}

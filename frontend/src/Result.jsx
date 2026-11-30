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
      {review.length ? review.map(v => (
        <div className={"review " + (v.correct ? "good" : "")} key={v.question}>
          <strong>{v.question}. {v.text}</strong>
          <div>Your answer: <b>{v.given < 0 ? "(no answer)" : v.options[v.given]}</b> {v.correct ? "✅" : "❌"}</div>
          {!v.correct && <div>Correct answer: <b>{v.options[v.correctIndex]}</b></div>}
          <div>Points: {v.earned}/{v.points}</div>
        </div>
      )) : <p className="empty">No saved answers for this attempt.</p>}

      <div className="form-actions">
        <button type="button" className="btn primary" onClick={onBack}>Back to tests</button>
        <button type="button" className="btn" onClick={onScores}>My scores</button>
      </div>
    </div>
  );
}

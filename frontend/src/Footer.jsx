import React from "react";

const FEATURES = [
  "Create tests manually or upload PDF, Word, Excel, TXT or JSON",
  "Publish only to the school and classes you tick",
  "Edit, publish, unpublish and delete your tests",
  "Take tests on a computer, touch screen or phone",
  "Teacher-approved camera and microphone check before a test",
  "Camera-only devices allowed only when the teacher chooses it",
  "Auto-cancel when the face leaves or many voices are heard",
  "Teacher-configured AI camera monitoring, off by default",
  "Live preview, face status and warning countdown for students",
  "Incident history and teacher monitoring dashboard",
  "Automatic submission when the timer ends",
  "Instant grading with correct answers shown",
  "Personal score history with answer review",
  "Teacher-only leaderboard, overall and per test",
  "List of students allowed for each test, without scores",
  "School and class matching in any letter case"
];

export default function Footer({ me, onTab, onLogout }) {
  const teacher = !!(me && me.role === "teacher");
  const links = !me
    ? []
    : teacher
      ? [
          ["tests", "My tests"],
          ["create", "Create test"],
          ["results", "Leaderboard"],
          ["monitoring", "Monitoring"],
          ["profile", "My school & classes"]
        ]
      : [
          ["tests", "Available tests"],
          ["scores", "My scores"]
        ];

  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-about">
          <strong>HD SCORES</strong>
          <p>
            Create tests, give them to the right classes, and let students answer on any device.
            Results and rankings are ready as soon as a test is submitted.
          </p>
        </div>

        {links.length > 0 && (
          <nav className="footer-col" aria-label="Quick links">
            <h3>Quick links</h3>
            {links.map(([key, label]) => (
              <button type="button" key={key} onClick={() => onTab(key)}>{label}</button>
            ))}
            <button type="button" onClick={onLogout}>Log out</button>
          </nav>
        )}

        <div className="footer-col footer-features">
          <h3>All features</h3>
          <ul>
            {FEATURES.map(feature => <li key={feature}>{feature}</li>)}
          </ul>
        </div>

        <div className="footer-col">
          <h3>Help</h3>
          <p>
            {me
              ? "Use Quick links to jump to any section, or the tabs at the top of the page. Only your role's features are shown."
              : "Log in or sign up to open the teacher and student tools listed above."}
          </p>
          <p className="footer-hint">Mouse · Pen · Touch screen · Phone</p>
        </div>
      </div>
      <div className="footer-bottom">
        HD SCORES · Built for teachers and students
      </div>
    </footer>
  );
}

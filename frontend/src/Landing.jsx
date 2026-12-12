import React from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  ClipboardList,
  FileText,
  GraduationCap,
  LineChart,
  Lock,
  Monitor,
  ShieldCheck,
  Sparkles,
  Trophy,
  Upload,
  Users,
  Zap
} from "lucide-react";
import ThemeToggle from "./ThemeToggle";

const NAV_LINKS = [
  { id: "features", label: "Features" },
  { id: "how-it-works", label: "How it works" },
  { id: "for-teachers", label: "For teachers" },
  { id: "for-students", label: "For students" }
];

const FEATURES = [
  {
    Icon: ClipboardList,
    title: "Flexible test builder",
    text: "Multiple choice, short answer, matching and fill-in-the-gaps questions, with points and explanations for every item."
  },
  {
    Icon: Upload,
    title: "Import in seconds",
    text: "Upload PDF, Word, Excel, TXT or JSON files and turn them into structured questions you can review before publishing."
  },
  {
    Icon: Zap,
    title: "Instant auto-grading",
    text: "Every submission is scored automatically. Students see results immediately and you see the class picture at a glance."
  },
  {
    Icon: ShieldCheck,
    title: "Secure by design",
    text: "Role-based access, protected sessions and class-scoped exams keep every test in front of the right students."
  },
  {
    Icon: Monitor,
    title: "Live exam monitoring",
    text: "Optional camera and microphone checks, warning countdowns and an incident timeline help you protect exam integrity."
  },
  {
    Icon: LineChart,
    title: "Progress you can see",
    text: "Score history, averages and leaderboards turn every exam into clear, actionable feedback for the whole class."
  }
];

const STEPS = [
  {
    Icon: FileText,
    title: "Create your test",
    text: "Build it question by question or import an existing document. Set the duration, points and class audience."
  },
  {
    Icon: Users,
    title: "Share it with your classes",
    text: "Publish to the school and classes you choose. Students open it on a computer, tablet or phone — no installs."
  },
  {
    Icon: BarChart3,
    title: "Review the results",
    text: "Grading happens automatically. Review answers, follow class performance and spot who needs support."
  }
];

const TEACHER_POINTS = [
  "Create, edit, publish and unpublish tests",
  "Publish only to the classes you teach",
  "Monitor live exams and incident history",
  "Leaderboards for the whole class or one test"
];

const STUDENT_POINTS = [
  "See every exam available to your class",
  "Take tests on any computer or phone",
  "Get your score and correct answers instantly",
  "Track your history and review past attempts"
];

function scrollToSection(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function HeroPreview() {
  return (
    <div className="lp-visual" aria-hidden="true">
      <div className="lp-window">
        <div className="lp-window-bar">
          <span className="lp-dots"><i /><i /><i /></span>
          <span className="lp-window-title">HD SCORES · Teacher workspace</span>
        </div>
        <div className="lp-window-body">
          <div className="lp-mini-nav">
            <span className="lp-mini-logo"><BookOpen size={13} /></span>
            <span className="lp-mini-item on" />
            <span className="lp-mini-item" />
            <span className="lp-mini-item" />
            <span className="lp-mini-item" />
          </div>
          <div className="lp-mini-main">
            <div className="lp-mini-head">
              <div>
                <span className="lp-mini-eyebrow">Overview</span>
                <strong>Class 3A · General knowledge</strong>
              </div>
              <span className="lp-mini-avatar">TT</span>
            </div>
            <div className="lp-mini-stats">
              <div><span>Tests</span><strong>24</strong><em>+6 this month</em></div>
              <div><span>Students</span><strong>182</strong><em>12 classes</em></div>
              <div><span>Average</span><strong>84%</strong><em>+4% this term</em></div>
            </div>
            <div className="lp-mini-panel">
              <div className="lp-mini-panel-head"><span>Average score</span><em>Last 7 exams</em></div>
              <div className="lp-mini-chart">
                {[46, 62, 54, 74, 66, 88, 92].map((height, index) => (
                  <span key={index} style={{ height: `${height}%` }} className={index === 6 ? "on" : ""} />
                ))}
              </div>
            </div>
            <div className="lp-mini-panel lp-mini-table">
              <div className="lp-mini-row">
                <span className="lp-mini-user"><i>AU</i> Alice Umutoni</span>
                <span className="lp-mini-status"><CheckCircle2 size={11} /> Completed</span>
                <strong>92%</strong>
              </div>
              <div className="lp-mini-row">
                <span className="lp-mini-user"><i>JM</i> Jean Mugabo</span>
                <span className="lp-mini-status"><Clock size={11} /> In progress</span>
                <strong className="soft">—</strong>
              </div>
              <div className="lp-mini-row">
                <span className="lp-mini-user"><i>CM</i> Chantal M.</span>
                <span className="lp-mini-status"><CheckCircle2 size={11} /> Completed</span>
                <strong>87%</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="lp-float lp-float-live">
        <span className="lp-float-icon"><Monitor size={14} /></span>
        <span><strong>Live monitoring</strong><em>3 exams in progress</em></span>
      </div>
      <div className="lp-float lp-float-score">
        <span className="lp-float-icon gold"><Trophy size={14} /></span>
        <span><strong>Top score</strong><em>96% · Class 3A</em></span>
      </div>
    </div>
  );
}

export default function Landing({ onSignIn, onGetStarted }) {
  return (
    <div className="lp">
      <a className="lp-skip" href="#lp-main">Skip to content</a>

      <header className="lp-header">
        <div className="lp-header-inner">
          <div className="lp-brand" aria-label="HD SCORES">
            <span className="lp-brand-mark" aria-hidden="true"><BookOpen size={20} /></span>
            <span className="lp-brand-copy">
              <strong>HD SCORES</strong>
              <small>Secure exam platform</small>
            </span>
          </div>

          <nav className="lp-nav" aria-label="Landing navigation">
            {NAV_LINKS.map((link) => (
              <button
                type="button"
                key={link.id}
                onClick={() => scrollToSection(link.id)}
              >
                {link.label}
              </button>
            ))}
          </nav>

          <div className="lp-header-actions">
            <ThemeToggle className="lp-theme-toggle" />
            <button type="button" className="lp-btn lp-btn-ghost" onClick={onSignIn}>
              Sign in
            </button>
            <button type="button" className="lp-btn lp-btn-primary" onClick={onGetStarted}>
              Get started <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="lp-main" className="lp-main">
        <section className="lp-hero" aria-labelledby="lp-hero-title">
          <div className="lp-hero-inner">
            <div className="lp-hero-copy">
              <span className="lp-eyebrow">
                <Sparkles size={14} aria-hidden="true" /> Exams, without the busywork
              </span>
              <h1 id="lp-hero-title">
                Run secure exams.<br />
                See results <span className="lp-highlight">instantly.</span>
              </h1>
              <p>
                HD SCORES brings test creation, secure delivery, live monitoring and
                automatic grading into one calm workspace — built for teachers and
                students in every classroom.
              </p>

              <div className="lp-hero-actions">
                <button type="button" className="lp-btn lp-btn-primary lp-btn-lg" onClick={onGetStarted}>
                  Get started free <ArrowRight size={17} aria-hidden="true" />
                </button>
                <button type="button" className="lp-btn lp-btn-outline lp-btn-lg" onClick={onSignIn}>
                  Sign in to your account
                </button>
              </div>

              <ul className="lp-trust" aria-label="Platform highlights">
                <li><CheckCircle2 size={15} aria-hidden="true" /> No installs</li>
                <li><CheckCircle2 size={15} aria-hidden="true" /> Works on any device</li>
                <li><CheckCircle2 size={15} aria-hidden="true" /> Auto-graded results</li>
              </ul>
            </div>

            <HeroPreview />
          </div>

          <div className="lp-capabilities" aria-label="Core capabilities">
            <div><span className="lp-cap-icon"><ShieldCheck size={17} /></span><strong>Secure sessions</strong><em>Role-based access</em></div>
            <div><span className="lp-cap-icon"><Zap size={17} /></span><strong>Instant grading</strong><em>Results on submit</em></div>
            <div><span className="lp-cap-icon"><Monitor size={17} /></span><strong>Live monitoring</strong><em>Camera & voice checks</em></div>
            <div><span className="lp-cap-icon"><Lock size={17} /></span><strong>Class-scoped exams</strong><em>Only the right students</em></div>
          </div>
        </section>

        <section id="features" className="lp-section lp-features" aria-labelledby="lp-features-title">
          <header className="lp-section-head">
            <span className="lp-eyebrow"><Zap size={14} aria-hidden="true" /> Everything you need</span>
            <h2 id="lp-features-title">One platform for the whole exam cycle</h2>
            <p>From the first question to the final leaderboard, HD SCORES keeps every step simple, secure and fast.</p>
          </header>

          <div className="lp-feature-grid">
            {FEATURES.map(({ Icon, title, text }) => (
              <article className="lp-feature" key={title}>
                <span className="lp-feature-icon"><Icon size={20} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="lp-section lp-steps" aria-labelledby="lp-steps-title">
          <header className="lp-section-head">
            <span className="lp-eyebrow"><Sparkles size={14} aria-hidden="true" /> How it works</span>
            <h2 id="lp-steps-title">From idea to insight in three steps</h2>
            <p>No training required. Create an account, build your first test and share it with your class.</p>
          </header>

          <ol className="lp-step-grid">
            {STEPS.map(({ Icon, title, text }, index) => (
              <li className="lp-step" key={title}>
                <span className="lp-step-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="lp-step-icon"><Icon size={20} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-section lp-roles" aria-labelledby="lp-roles-title">
          <header className="lp-section-head">
            <span className="lp-eyebrow"><GraduationCap size={14} aria-hidden="true" /> Built for both sides</span>
            <h2 id="lp-roles-title">A focused workspace for every role</h2>
            <p>The same platform adapts to how teachers teach and how students learn.</p>
          </header>

          <div className="lp-role-grid">
            <article id="for-teachers" className="lp-role lp-role-teacher">
              <span className="lp-role-icon"><ClipboardList size={22} aria-hidden="true" /></span>
              <h3>For teachers</h3>
              <p>Create tests quickly, publish them to the right classes and follow every result in one place.</p>
              <ul>
                {TEACHER_POINTS.map((point) => (
                  <li key={point}><CheckCircle2 size={15} aria-hidden="true" /> {point}</li>
                ))}
              </ul>
              <button type="button" className="lp-btn lp-btn-outline" onClick={onGetStarted}>
                Start teaching <ArrowRight size={15} aria-hidden="true" />
              </button>
            </article>

            <article id="for-students" className="lp-role lp-role-student">
              <span className="lp-role-icon"><GraduationCap size={22} aria-hidden="true" /></span>
              <h3>For students</h3>
              <p>Open your tests on any device, answer with confidence and see your score as soon as you submit.</p>
              <ul>
                {STUDENT_POINTS.map((point) => (
                  <li key={point}><CheckCircle2 size={15} aria-hidden="true" /> {point}</li>
                ))}
              </ul>
              <button type="button" className="lp-btn lp-btn-outline" onClick={onGetStarted}>
                Start learning <ArrowRight size={15} aria-hidden="true" />
              </button>
            </article>
          </div>
        </section>

        <section className="lp-cta" aria-labelledby="lp-cta-title">
          <div className="lp-cta-inner">
            <div>
              <span className="lp-cta-eyebrow"><ShieldCheck size={14} aria-hidden="true" /> Ready when you are</span>
              <h2 id="lp-cta-title">Give your next exam a calmer, faster home</h2>
              <p>Create an account and publish your first test in minutes. No credit card, no installation.</p>
            </div>
            <div className="lp-cta-actions">
              <button type="button" className="lp-btn lp-btn-light lp-btn-lg" onClick={onGetStarted}>
                Get started <ArrowRight size={17} aria-hidden="true" />
              </button>
              <button type="button" className="lp-btn lp-btn-ghost-light lp-btn-lg" onClick={onSignIn}>
                Sign in
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

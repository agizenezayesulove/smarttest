import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { api } from "./api";
import { installUniversalInput } from "./input";
import { ThemeProvider } from "./themeContext";

// One input path for mouse, pen, touch screens and phones.
installUniversalInput();
import Auth from "./Auth";
import Shell from "./Shell";
import Footer from "./Footer";
import TeacherTests from "./TeacherTests";
import CreateTest, { blankTest, blankAntiCheating } from "./CreateTest";
import { blankCameraMonitoring, cameraMonitoringOf } from "./monitoring";
import StudentTests from "./StudentTests";
import TakeExam from "./TakeExam";
import Result from "./Result";
import MyScores from "./MyScores";
import Leaderboard from "./Leaderboard";
import TeacherProfile from "./TeacherProfile";
import TeacherMonitoring from "./TeacherMonitoring";

function App() {
  // undefined = still checking login, null = logged out, object = logged in
  const [me, setMe] = useState(undefined);
  const [tab, setTab] = useState("tests");
  const [notice, setNotice] = useState(null);
  const [draft, setDraft] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [exam, setExam] = useState(null);
  const [result, setResult] = useState(null);
  const [focusTestId, setFocusTestId] = useState(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    api("/api/me").then(setMe).catch(() => setMe(null));
  }, []);

  function toast(text, error) {
    setNotice({ text: text, error: !!error });
    setTimeout(() => setNotice(null), 3500);
  }

  function go(next, testId) {
    setResult(null);
    setFocusTestId(testId || null);
    // Rankings are for teachers only; a student can never reach that view.
    if ((next === "results" || next === "monitoring") && me && me.role !== "teacher") next = "tests";
    if (next === "create") {
      setDraft(blankTest(me));
      setEditingId(null);
    }
    setTab(next);
  }

  function changed() {
    setRefresh(n => n + 1);
  }

  async function editTest(id) {
    try {
      const t = await api(`/api/tests/${id}`);
      setDraft({
        title: t.title,
        subject: t.subject,
        description: t.description,
        durationMinutes: t.durationMinutes,
        audienceSchool: t.audienceSchool || (me.school || ""),
        audienceClasses: t.audienceClasses || (me.classes || []).slice(),
        antiCheating: t.antiCheating || blankAntiCheating(),
        cameraMonitoring: cameraMonitoringOf(t.cameraMonitoring || blankCameraMonitoring()),
        disableQuestionCopying: t.disableQuestionCopying === true,
        questions: t.questions
      });
      setEditingId(id);
      setResult(null);
      setTab("create");
    } catch (e) {
      toast(e.message, true);
    }
  }

  async function submitExam(test, answers, durationSeconds, auto, meta) {
    try {
      const payload = { answers: answers, durationSeconds: durationSeconds };
      if (meta && typeof meta === "object") Object.assign(payload, meta);
      const data = await api(`/api/tests/${test._id}/submit`, "POST", payload);
      setExam(null);
      setResult(data);
      toast(data.message);
    } catch (e) {
      toast(e.message, true);
    }
  }

  async function logout() {
    try { await api("/api/auth/logout", "POST"); } catch (e) { /* ignore */ }
    setMe(null);
    setTab("tests");
    setFocusTestId(null);
    setDraft(null);
    setEditingId(null);
    setExam(null);
    setResult(null);
  }

  if (me === undefined) return <div className="empty app-loading">Loading HD SCORES...</div>;

  const noticeBox = notice
    ? <div id="toast" className={"toast show " + (notice.error ? "err" : "ok")}>{notice.text}</div>
    : null;

  if (!me) {
    return (
      <>
        <Auth
          onLogin={(user, message) => { setMe(user); setTab("tests"); if (message) toast(message); }}
          onToast={toast}
        />
        <Footer />
        {noticeBox}
      </>
    );
  }

  let content;
  if (result) {
    content = <Result data={result} onBack={() => go("tests")} onScores={() => go("scores")} />;
  } else if (exam) {
    content = (
      <TakeExam
        test={exam}
        onCancel={() => setExam(null)}
        onAutoCancel={(message) => { setExam(null); toast(message, true); }}
        onSubmit={(answers, seconds, auto, meta) => submitExam(exam, answers, seconds, auto, meta)}
      />
    );
  } else if (tab === "tests" || (me.role === "student" && tab !== "scores")) {
    content = me.role === "teacher" ? (
      <TeacherTests
        refresh={refresh}
        onChanged={changed}
        onToast={toast}
        onEdit={editTest}
        onCreate={() => go("create")}
        onResults={(id) => go("results", id)}
      />
    ) : (
      <StudentTests
        refresh={refresh}
        onToast={toast}
        onStart={setExam}
        onReview={setResult}
      />
    );
  } else if (tab === "create") {
    content = (
      <CreateTest
        draft={draft}
        setDraft={setDraft}
        editId={editingId}
        me={me}
        onToast={toast}
        onSaved={() => { setDraft(null); setEditingId(null); changed(); go("tests"); }}
      />
    );
  } else if (tab === "scores") {
    content = <MyScores refresh={refresh} onReview={setResult} />;
  } else if (tab === "monitoring" && me.role === "teacher") {
    content = <TeacherMonitoring refresh={refresh} onToast={toast} />;
  } else if (tab === "profile" && me.role === "teacher") {
    content = (
      <TeacherProfile
        me={me}
        onSaved={(user) => { setMe(user); changed(); }}
        onToast={toast}
      />
    );
  } else {
    content = <Leaderboard refresh={refresh} focusTestId={focusTestId} isTeacher={me.role === "teacher"} onToast={toast} />;
  }

  return (
    <ThemeProvider>
      <>
        <Shell me={me} tab={tab} onTab={go} onLogout={logout}>{content}</Shell>
        {noticeBox}
      </>
    </ThemeProvider>
  );
}

createRoot(document.getElementById("root")).render(<App />);

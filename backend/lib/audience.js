function key(value) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

function isLegacy(test) {
  const school = key(test && test.audienceSchool);
  const classes = Array.isArray(test && test.audienceClasses) ? test.audienceClasses.map(key).filter(Boolean) : [];
  return !school && !classes.length;
}

// Matches a student to the classes the teacher selected on the test itself.
// Tests with no selected class return true here so already-earned scores stay
// in the teacher's leaderboard; canStudentSee() still hides them from students.
function audienceMatches(test, user) {
  if (!test || isLegacy(test)) return true;
  const school = key(test.audienceSchool);
  const classes = (test.audienceClasses || []).map(key).filter(Boolean);
  return school === key(user.school) && classes.includes(key(user.className));
}

function canStudentSee(test, user) {
  if (!test || !test.published) return false;
  // A published test with no selected class is visible to nobody. A teacher
  // must choose the classes; scores already recorded still stay in the board.
  if (isLegacy(test)) return false;
  return audienceMatches(test, user);
}

// Students allowed by one test, used for the teacher's leaderboard.
function allowedStudentsWhere(test) {
  if (!test || isLegacy(test)) return { role: "student" };
  return {
    role: "student",
    schoolKey: key(test.audienceSchool),
    classKey: { $in: (test.audienceClasses || []).map(key).filter(Boolean) }
  };
}

// Mongo is case-sensitive, so stored values like "L5SOD" must still match l5sod.
function regexEqual(value) {
  const escaped = String(value == null ? "" : value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("^" + escaped + "$", "i");
}

// Mongo filter for tests a student may see. Only tests with a matching
// school and selected class are returned; tests without a class are hidden.
function studentTestWhere(user) {
  return {
    published: true,
    audienceSchool: regexEqual(user.school),
    audienceClasses: { $in: [key(user.className)].filter(Boolean).map(regexEqual) }
  };
}

// A teacher can only target their own school and classes.
function normalizeAudience(body, user, options) {
  const useDefaults = !!(options && options.useTeacherClasses);
  const school = key(user.school);
  const teacherClasses = Array.isArray(user.classes) ? user.classes : [];
  const requested = Array.isArray(body.audienceClasses)
    ? body.audienceClasses
    : String(body.audienceClasses || "").split(/[;,]/);
  const requestedKeys = requested.map(key).filter(Boolean);
  const unknown = requestedKeys.filter(value => !teacherClasses.some(item => key(item) === value));
  if (unknown.length) {
    return { error: "You can only publish to classes you teach: " + teacherClasses.join(", ") };
  }
  // Store lowercase keys so Mongo filtering matches student class keys.
  // Nothing is selected automatically: the teacher must choose the audience.
  // Only an explicit legacy republish may fall back to all taught classes.
  const selected = requestedKeys.length
    ? requestedKeys
    : useDefaults ? teacherClasses.map(key).filter(Boolean) : [];
  return { school: school, classes: selected };
}

module.exports = {
  key,
  isLegacy,
  audienceMatches,
  canStudentSee,
  allowedStudentsWhere,
  studentTestWhere,
  normalizeAudience
};

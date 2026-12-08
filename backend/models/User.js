const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["teacher", "student"], required: true },
  // Profile image: profileImage is the canonical permanent URL; profilePicture
  // is kept in sync for backward compatibility with existing clients/records.
  profilePicture: { type: String, default: "" },
  profileImage: { type: String, default: "" },
  profileImagePublicId: { type: String, default: "" },
  // A student code is unique only inside one school + class.
  // The old global `unique: true` index was removed by scripts/fix-student-code-index.js.
  code: { type: String, trim: true, uppercase: true, default: undefined },
  // School: the student's school, or the teacher's school.
  school: { type: String, trim: true, default: "" },
  // Student: the class they are in. Teacher: the classes they teach.
  className: { type: String, trim: true, default: "" },
  classes: { type: [String], default: [] },
  // Lowercase keys make matching case-insensitive.
  schoolKey: { type: String, default: "" },
  classKey: { type: String, default: "" },
  classKeys: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now }
});

userSchema.pre("validate", function () {
  if (!this.code) this.code = undefined;
  this.schoolKey = String(this.school || "").trim().toLowerCase();
  this.classKey = String(this.className || "").trim().toLowerCase();
  this.classKeys = (Array.isArray(this.classes) ? this.classes : [])
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);
});

userSchema.index(
  { schoolKey: 1, classKey: 1, code: 1 },
  {
    name: "studentCodePerSchoolClass",
    unique: true,
    partialFilterExpression: { role: "student", code: { $type: "string" } }
  }
);

module.exports = mongoose.model("User", userSchema);

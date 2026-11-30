const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const mongoose = require("mongoose");
const User = require("./models/User");
const Test = require("./models/Test");
const { hashPassword } = require("./lib/auth");

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URL);
    console.log("MongoDB connected");

    let teacher = await User.findOne({ email: "teacher@exam.local" });
    if (!teacher) {
      teacher = await User.create({
        name: "Test Teacher",
        email: "teacher@exam.local",
        passwordHash: hashPassword("teacher123"),
        role: "teacher",
        // The demo teacher teaches Demo School / 3A, so the leaderboard is not empty.
        school: "Demo School",
        classes: ["3A"]
      });
      console.log("Created teacher: teacher@exam.local / teacher123");
    } else if (!teacher.school || !(teacher.classes || []).length) {
      // Older demo databases predate these fields. Only the demo account is repaired;
      // other teachers with no school/classes intentionally see an empty leaderboard.
      teacher.school = teacher.school || "Demo School";
      teacher.classes = (teacher.classes || []).length ? teacher.classes : ["3A"];
      await teacher.save();
      console.log("Updated demo teacher school/classes");
    }

    const students = [
      { name: "Alice Umutoni", email: "student@exam.local", code: "S001", school: "Demo School" },
      { name: "Jean Mugabo", email: "student2@exam.local", code: "S002", school: "Demo School" }
    ];
    for (const s of students) {
      if (!(await User.findOne({ email: s.email }))) {
        await User.create({ ...s, passwordHash: hashPassword("student123"), role: "student", className: "3A" });
        console.log("Created student:", s.email, "/ student123");
      }
    }

    const title = "Sample Test";
    if (!(await Test.findOne({ title, teacherId: teacher._id }))) {
      await Test.create({
        title,
        subject: "General Knowledge",
        description: "A short test to try the system. 3 questions.",
        teacherId: teacher._id,
        durationMinutes: 10,
        published: true,
        audienceSchool: teacher.school || "Demo School",
        audienceClasses: (teacher.classes || []).length ? teacher.classes : ["3A"],
        questions: [
          {
            text: "Which country is Kigali the capital of?",
            options: ["Rwanda", "Uganda", "Kenya", "Tanzania"],
            correctIndex: 0,
            points: 2
          },
          { text: "2 + 3 = ?", options: ["4", "5", "6", "7"], correctIndex: 1, points: 1 },
          {
            text: "What is the color of the sky on a clear day?",
            options: ["Blue", "Black", "Red", "Yellow"],
            correctIndex: 0,
            points: 2
          }
        ]
      });
      console.log("Created sample test:", title);
    }

    console.log("Seed done.");
    await mongoose.disconnect();
  } catch (e) {
    console.error("SEED ERROR:", e.message);
    process.exit(1);
  }
})();

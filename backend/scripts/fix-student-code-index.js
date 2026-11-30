const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const User = require("../models/User");

// One-time migration:
// - removes the old global unique index on `code`
// - fills schoolKey / classKey for existing students
// - creates the unique index on (schoolKey, classKey, code)
(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URL);
    console.log("MongoDB connected:", process.env.MONGO_URL);

    const indexes = await User.collection.indexes();
    if (indexes.some((i) => i.name === "code_1")) {
      await User.collection.dropIndex("code_1");
      console.log("Dropped old global unique index: code_1");
    } else {
      console.log("Old global index code_1 was not present");
    }

    const students = await User.find({ role: "student" });
    for (const student of students) {
      student.school = String(student.school || "").trim();
      student.className = String(student.className || "").trim();
      student.code = student.code ? String(student.code).trim().toUpperCase() : undefined;
      await student.save();
    }
    console.log("Normalized", students.length, "student(s)");

    const duplicates = await User.aggregate([
      { $match: { role: "student", code: { $type: "string" } } },
      {
        $group: {
          _id: { schoolKey: "$schoolKey", classKey: "$classKey", code: "$code" },
          count: { $sum: 1 },
          names: { $push: "$name" }
        }
      },
      { $match: { count: { $gt: 1 } } }
    ]);
    if (duplicates.length) {
      console.error("Duplicate codes in the same school and class:");
      console.error(JSON.stringify(duplicates, null, 2));
      throw new Error("Resolve the duplicates above before creating the new index");
    }

    await User.syncIndexes();
    console.log("Indexes now:", (await User.collection.indexes()).map((i) => i.name).join(", "));
    console.log("Done. Student codes are unique per school + class.");
  } catch (e) {
    console.error("MIGRATION ERROR:", e.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();

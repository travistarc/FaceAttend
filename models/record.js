const mongoose = require("mongoose");

const recordSchema = new mongoose.Schema({
  AttendanceRecord: String,
  owner: String,
  data: {
    Name: [String],
    RollNo: [Number], 
    Time: [String],
    Class: [String],
    Status: [String] // Added to track Present, Absent, On Leave status
  }
}, { strict: false });

module.exports = new mongoose.model("Attendance", recordSchema, "attendance");

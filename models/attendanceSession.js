const mongoose = require("mongoose");

const attendanceSessionSchema = new mongoose.Schema({
  classId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Class',
    required: true
  },
  lecturerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  startTime: {
    type: Date,
    required: true
  },
  endTime: {
    type: Date
  },
  status: {
    type: String,
    enum: ['active', 'grace_period', 'scanning', 'completed'],
    default: 'grace_period'
  },
  settings: {
    enableGracePeriod: Boolean,
    gracePeriodMinutes: Number,
    enableMultipleScans: Boolean,
    scanIntervalMinutes: Number,
    minimumPresencePercentage: Number
  },
  enrolledStudents: [{
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    name: String,
    rollNumber: String,
    attendanceStatus: {
      type: String,
      enum: ['present', 'absent', 'late'],
      default: 'absent'
    },
    scansDetected: [{
      scanNumber: Number,
      detectedAt: Date,
      scanTime: Date,
      late: {
        type: Boolean,
        default: false
      }
    }],
    totalScans: {
      type: Number,
      default: 0
    },
    presenceCount: {
      type: Number,
      default: 0
    },
    presencePercentage: {
      type: Number,
      default: 0
    },
    finalStatus: {
      type: String,
      enum: ['present', 'absent', 'late'],
      default: 'absent'
    },
    lateDetection: {
      type: Boolean,
      default: false
    }
  }],
  scanHistory: [{
    scanNumber: Number,
    scanTime: Date,
    detectedStudents: [String], // Array of student IDs
    totalDetected: Number
  }],
  totalScans: {
    type: Number,
    default: 0
  },
  gracePeriodEnd: Date,
  nextScanTime: Date,
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model("AttendanceSession", attendanceSessionSchema);

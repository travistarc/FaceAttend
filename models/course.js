const mongoose = require("mongoose");

const courseSchema = new mongoose.Schema({
  courseCode: {
    type: String,
    required: true,
    unique: true,
    uppercase: true
  },
  courseName: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: false
  },
  creditHours: {
    type: Number,
    required: true,
    min: 1,
    max: 6,
    default: 3
  },
  programme: {
    type: String,
    required: true,
    enum: ['RSW', 'RDS', 'RSD', 'RIT', 'ALL'] // ALL means course available for all programmes
  },
  semester: {
    type: Number,
    required: true,
    min: 1,
    max: 8
  },
  isActive: {
    type: Boolean,
    default: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Update the updatedAt field before saving
courseSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

// Create indexes for better query performance
courseSchema.index({ courseCode: 1 });
courseSchema.index({ programme: 1 });
courseSchema.index({ semester: 1 });
courseSchema.index({ isActive: 1 });

module.exports = mongoose.model('Course', courseSchema);

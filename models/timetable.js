var mongoose = require('mongoose');
var Schema = mongoose.Schema;

var timetableSchema = new Schema({
    slotId: {
        type: String,
        required: true,
        unique: true
    },
    date: {
        type: Date,
        required: true
    },
    startTime: {
        type: String,
        required: true
    },
    endTime: {
        type: String,
        required: true
    },
    subject: {
        type: String,
        required: true
    },
    location: {
        type: String,
        required: true
    },
    type: {
        type: String,
        enum: ['Lecture', 'Tutorial', 'Lab', 'Seminar', 'Exam'],
        default: 'Lecture'
    },
    classId: {
        type: Schema.Types.ObjectId,
        ref: 'Class',
        required: false
    },
    teacherId: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: false
    },
    isActive: {
        type: Boolean,
        default: true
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
timetableSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

// Create indexes for better query performance
timetableSchema.index({ date: 1, startTime: 1 });
timetableSchema.index({ teacherId: 1, date: 1 });
timetableSchema.index({ classId: 1, date: 1 });

module.exports = mongoose.model('timetable', timetableSchema);
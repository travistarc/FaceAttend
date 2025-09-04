var mongoose = require('mongoose');
var Schema = mongoose.Schema;

var appealSchema = new Schema({
    studentId: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    studentName: {
        type: String,
        required: true
    },
    studentRollno: {
        type: String,
        required: true
    },
    studentEmail: {
        type: String,
        required: true
    },
    classId: {
        type: Schema.Types.ObjectId,
        ref: 'Class',
        required: true
    },
    className: {
        type: String,
        required: true
    },
    currentAttendance: {
        type: Number,
        required: true
    },
    reason: {
        type: String,
        required: true,
        enum: ['Medical', 'Family', 'Technical', 'Other']
    },
    explanation: {
        type: String,
        required: true
    },
    requiredAttendance: {
        type: Number,
        required: true
    },
    documentUrl: {
        type: String,
        required: true
    },
    status: {
        type: String,
        enum: ['pending', 'recommended', 'not-recommended', 'approved', 'rejected'],
        default: 'pending'
    },
    response: {
        type: String
    },
    respondedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User'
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

module.exports = mongoose.model('Appeal', appealSchema); 
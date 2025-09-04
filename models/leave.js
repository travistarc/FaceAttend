var mongoose = require('mongoose');
var Schema = mongoose.Schema;

var leaveSchema = new Schema({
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
        required: false
    },
    className: {
        type: String,
        required: true
    },
    fromDate: {
        type: Date,
        required: true
    },
    toDate: {
        type: Date,
        required: true
    },
    reason: {
        type: String,
        required: true,
        enum: ['Medical', 'Family Emergency', 'Personal', 'Sports Event', 'Academic', 'Other']
    },
    explanation: {
        type: String,
        required: true
    },
    documentUrl: {
        type: String,
        required: false
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected', 'expired'],
        default: 'pending'
    },
    response: {
        type: String
    },
    respondedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User'
    },
    respondedAt: {
        type: Date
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

// Pre-save middleware to update the updatedAt field
leaveSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

// Post-save middleware to update attendance records when leave is approved
leaveSchema.post('save', async function(doc, next) {
    // Only trigger when status changes to approved (not for expired leaves)
    if (doc.status === 'approved') {
        try {
            console.log(`🔄 POST-SAVE HOOK TRIGGERED: Leave ${doc._id} approved for ${doc.studentName}`);
            console.log(`   Leave period: ${doc.fromDate.toDateString()} to ${doc.toDate.toDateString()}`);
            console.log(`   Class: ${doc.className}`);
            
            // Import the api functions
            const api = require('../api/api');
            await api.updateAttendanceForApprovedLeave(doc._id);
            console.log(`✅ POST-SAVE HOOK COMPLETED: Automatically updated attendance for approved leave: ${doc._id}`);
        } catch (error) {
            console.error('❌ ERROR in leave post-save hook:', error);
        }
    } else if (doc.status === 'expired') {
        console.log(`⏰ POST-SAVE HOOK: Leave ${doc._id} expired for ${doc.studentName} - no attendance update needed`);
    } else {
        console.log(`ℹ️  POST-SAVE HOOK: Leave ${doc._id} status is "${doc.status}" - no attendance update needed`);
    }
    next();
});

// Method to calculate leave duration in days
leaveSchema.methods.getDuration = function() {
    const fromDate = new Date(this.fromDate);
    const toDate = new Date(this.toDate);
    const diffTime = Math.abs(toDate - fromDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1; // +1 to include both start and end dates
    return diffDays;
};

module.exports = mongoose.model('Leave', leaveSchema);
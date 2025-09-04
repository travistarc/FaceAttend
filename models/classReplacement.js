var mongoose = require('mongoose');
var Schema = mongoose.Schema;

var classReplacementSchema = new Schema({
    // Original class information
    originalSlotId: {
        type: String,
        required: true
    },
    originalDate: {
        type: Date,
        required: true
    },
    originalStartTime: {
        type: String,
        required: true
    },
    originalEndTime: {
        type: String,
        required: true
    },
    originalLocation: {
        type: String,
        required: true
    },
    subject: {
        type: String,
        required: true
    },
    
    // New replacement class information
    newDate: {
        type: Date,
        required: true
    },
    newStartTime: {
        type: String,
        required: true
    },
    newEndTime: {
        type: String,
        required: true
    },
    newLocation: {
        type: String,
        required: true
    },
    
    // Request details
    reason: {
        type: String,
        required: true
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    
    // User information
    requestedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    requestedByName: {
        type: String,
        required: true
    },
    
    // Approval information
    reviewedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: false
    },
    reviewedByName: {
        type: String,
        required: false
    },
    reviewDate: {
        type: Date,
        required: false
    },
    reviewComments: {
        type: String,
        required: false
    },
    
    // Timestamps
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
classReplacementSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

// Create indexes for better query performance
classReplacementSchema.index({ originalSlotId: 1 });
classReplacementSchema.index({ requestedBy: 1 });
classReplacementSchema.index({ status: 1 });
classReplacementSchema.index({ createdAt: -1 });

module.exports = mongoose.model('classReplacement', classReplacementSchema);

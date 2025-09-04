var mongoose = require('mongoose');
var Schema = mongoose.Schema;

var programmeSchema = new Schema({
    programmeCode: {
        type: String,
        required: true,
        unique: true,
        uppercase: true
    },
    programmeName: {
        type: String,
        required: true
    },
    faculty: {
        type: String,
        required: true
    },
    duration: {
        type: Number,
        required: true, // Duration in years
        min: 1,
        max: 10
    },
    totalSemesters: {
        type: Number,
        required: true,
        min: 2,
        max: 20
    },
    isActive: {
        type: Boolean,
        default: true
    },
    createdBy: {
        type: Schema.Types.ObjectId,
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
programmeSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

// Create indexes for better query performance
programmeSchema.index({ programmeCode: 1 });
programmeSchema.index({ faculty: 1 });
programmeSchema.index({ isActive: 1 });

module.exports = mongoose.model('programme', programmeSchema);

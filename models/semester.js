var mongoose = require('mongoose');
var Schema = mongoose.Schema;

var semesterSchema = new Schema({
    semesterNumber: {
        type: Number,
        required: true,
        min: 1
    },
    programmeId: {
        type: Schema.Types.ObjectId,
        ref: 'programme',
        required: true
    },
    academicYear: {
        type: String,
        required: true // e.g., "2024/2025"
    },
    semesterType: {
        type: String,
        enum: ['Long', 'Short'],
        required: true
    },
    totalWeeks: {
        type: Number,
        required: true,
        validate: {
            validator: function(v) {
                if (this.semesterType === 'Long') return v === 14;
                if (this.semesterType === 'Short') return v === 7;
                return false;
            },
            message: 'Long semester must be 14 weeks, Short semester must be 7 weeks'
        }
    },
    startDate: {
        type: Date,
        required: true
    },
    endDate: {
        type: Date,
        required: true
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
semesterSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

// Validate that end date is after start date
semesterSchema.pre('save', function(next) {
    if (this.endDate <= this.startDate) {
        next(new Error('End date must be after start date'));
    } else {
        next();
    }
});

// Create compound indexes for better query performance
semesterSchema.index({ programmeId: 1, semesterNumber: 1, academicYear: 1 }, { unique: true });
semesterSchema.index({ academicYear: 1 });
semesterSchema.index({ isActive: 1 });

module.exports = mongoose.model('semester', semesterSchema);

var mongoose = require('mongoose');
var Schema = mongoose.Schema;

// Master Timetable Schema - One per programme/semester
var timetableSchema = new Schema({
    timetableCode: {
        type: String,
        required: true,
        unique: true
    },
    programmeId: {
        type: String, // Changed from ObjectId to String for fixed IDs
        required: true
    },
    programmeCode: {
        type: String,
        required: true
    },
    programmeName: {
        type: String,
        required: true
    },
    semesterId: {
        type: String, // Changed from ObjectId to String for fixed IDs
        required: true
    },
    semesterNumber: {
        type: Number,
        required: true
    },
    semesterType: {
        type: String,
        required: true
    },
    totalWeeks: {
        type: Number,
        required: true
    },
    academicYear: {
        type: String,
        required: true
    },
    createdBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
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

// Timetable Slot Schema - Individual time slots
var timetableSlotSchema = new Schema({
    slotId: {
        type: String
    },
    timetableId: {
        type: Schema.Types.ObjectId,
        ref: 'timetableNew',
        required: true
    },
    weekNumber: {
        type: Number,
        required: true,
        min: 1,
        max: 14
    },
    dayOfWeek: {
        type: String,
        enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        required: true
    },
    date: {
        type: Date,
        required: true
    },
    startTime: {
        type: String,
        required: true,
        validate: {
            validator: function(v) {
                return /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(v);
            },
            message: 'Start time must be in HH:MM format'
        }
    },
    endTime: {
        type: String,
        required: true,
        validate: {
            validator: function(v) {
                return /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(v);
            },
            message: 'End time must be in HH:MM format'
        }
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
        enum: ['Lecture', 'Tutorial', 'Practical'],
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
    isRecurring: {
        type: Boolean,
        default: true // If true, this slot repeats for other weeks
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

timetableSlotSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

// Generate unique slot ID
timetableSlotSchema.pre('save', function(next) {
    if (!this.slotId) {
        const date = this.date.toISOString().split('T')[0].replace(/-/g, '');
        const time = this.startTime.replace(':', '');
        // Include location in slotId to make it unique when multiple slots have same time
        const locationStr = this.location.replace(/[^a-zA-Z0-9]/g, ''); // Remove special characters
        this.slotId = `${this.timetableId.toString()}_W${this.weekNumber}_${date}_${time}_${locationStr}`;
    }
    next();
});

// Validate that end time is after start time
timetableSlotSchema.pre('save', function(next) {
    const startHour = parseInt(this.startTime.split(':')[0]);
    const startMin = parseInt(this.startTime.split(':')[1]);
    const endHour = parseInt(this.endTime.split(':')[0]);
    const endMin = parseInt(this.endTime.split(':')[1]);
    
    const startTotalMin = startHour * 60 + startMin;
    const endTotalMin = endHour * 60 + endMin;
    
    if (endTotalMin <= startTotalMin) {
        next(new Error('End time must be after start time'));
    } else {
        next();
    }
});

// Create indexes for better query performance
timetableSchema.index({ programmeId: 1, semesterId: 1 });
timetableSchema.index({ academicYear: 1 });
timetableSchema.index({ timetableCode: 1 });

timetableSlotSchema.index({ timetableId: 1, weekNumber: 1 });
timetableSlotSchema.index({ date: 1, startTime: 1 });
timetableSlotSchema.index({ teacherId: 1, date: 1 });
timetableSlotSchema.index({ classId: 1, date: 1 });

const TimetableNew = mongoose.model('timetableNew', timetableSchema);
const TimetableSlot = mongoose.model('timetableSlot', timetableSlotSchema);

module.exports = {
    Timetable: TimetableNew,
    TimetableSlot
};

var mongoose = require('mongoose');
var Schema = mongoose.Schema;

var barringStatusSchema = new Schema({
    isReleased: {
        type: Boolean,
        default: false
    },
    lastModifiedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User'
    },
    lastModifiedAt: {
        type: Date,
        default: Date.now
    }
});

// Update the lastModifiedAt field before saving
barringStatusSchema.pre('save', function(next) {
    this.lastModifiedAt = Date.now();
    next();
});

module.exports = mongoose.model('BarringStatus', barringStatusSchema);

const leaveModel = require('../models/leave');
const userModel = require('../models/user'); // Import user model for population

/**
 * Auto-expire leave applications that have been pending for over 30 days
 * @returns {Promise<number>} Number of expired leave applications
 */
async function expirePendingLeaves() {
    try {
        console.log('Checking for leave applications pending over 30 days...');
        
        // Calculate the date 30 days ago
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        // Find pending leave applications older than 30 days
        const pendingLeaves = await leaveModel.find({
            status: 'pending',
            createdAt: { $lt: thirtyDaysAgo }
        }).populate('studentId', 'name rollnumber');
        
        if (pendingLeaves.length === 0) {
            console.log('No leave applications found that need to be expired');
            return 0;
        }
        
        console.log(`Found ${pendingLeaves.length} leave applications pending over 30 days:`);
        
        // Update all pending leaves older than 30 days to 'expired'
        const updateResult = await leaveModel.updateMany(
            {
                status: 'pending',
                createdAt: { $lt: thirtyDaysAgo }
            },
            {
                $set: {
                    status: 'expired',
                    response: 'Application automatically expired after 30 days',
                    respondedAt: new Date(),
                    updatedAt: new Date()
                }
            }
        );
        
        console.log(`Successfully expired ${updateResult.modifiedCount} leave applications`);
        
        // Log details of expired applications
        if (pendingLeaves.length > 0) {
            console.log('Details of expired applications:');
            pendingLeaves.forEach((leave, index) => {
                const daysPending = Math.floor((new Date() - leave.createdAt) / (1000 * 60 * 60 * 24));
                console.log(`   ${index + 1}. ${leave.studentName} (${leave.studentRollno}) - ${leave.className}`);
                console.log(`      Submitted: ${leave.createdAt.toDateString()} (${daysPending} days ago)`);
                console.log(`      Period: ${leave.fromDate.toDateString()} to ${leave.toDate.toDateString()}`);
                console.log(`      Reason: ${leave.reason}`);
            });
        }
        
        return updateResult.modifiedCount;
        
    } catch (error) {
        console.error('Error in expiring pending leaves:', error);
        throw error;
    }
}

/**
 * Check if a leave application can be approved or rejected
 * (not expired and still pending)
 * @param {Object} leave - Leave application document
 * @returns {boolean} Whether the leave can be processed
 */
function canProcessLeave(leave) {
    if (leave.status !== 'pending') {
        return false;
    }
    
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    return leave.createdAt >= thirtyDaysAgo;
}

/**
 * Get days remaining before a pending leave application expires
 * @param {Object} leave - Leave application document
 * @returns {number} Days remaining (negative if already expired)
 */
function getDaysUntilExpiry(leave) {
    if (leave.status !== 'pending') {
        return null;
    }
    
    const now = new Date();
    const thirtyDaysFromCreation = new Date(leave.createdAt);
    thirtyDaysFromCreation.setDate(thirtyDaysFromCreation.getDate() + 30);
    
    const timeDiff = thirtyDaysFromCreation - now;
    return Math.ceil(timeDiff / (1000 * 60 * 60 * 24));
}

module.exports = {
    expirePendingLeaves,
    canProcessLeave,
    getDaysUntilExpiry
};

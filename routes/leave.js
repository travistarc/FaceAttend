var express = require('express');
var router = express.Router();
var User = require('../models/user');
var Class = require('../models/class');
var Leave = require('../models/leave');
var multer = require('multer');
var path = require('path');
const roleUtils = require('../utils/roleUtils');
const { requireLecturerAccess, requireStudentAccess, requireAuthentication } = require('../utils/authMiddleware');
const fileValidation = require('../utils/fileValidation');

// Configure multer for file uploads
var storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'public/uploads/leaves/');
    },
    filename: function (req, file, cb) {
        cb(null, Date.now() + '-' + file.originalname);
    }
});

var upload = multer({ 
    storage: storage,
    fileFilter: fileValidation.createFileFilter('LEAVE_DOCUMENT'),
    limits: fileValidation.createLimits('LEAVE_DOCUMENT')
});

// Middleware to check if user is authenticated
function isLoggedIn(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    res.redirect('/login');
}

// Middleware to check if user is a student
function isStudent(req, res, next) {
    if (req.user && req.user.who === '1') {
        return next();
    }
    const error = new Error('Access denied. Only students can access this resource.');
    error.status = 403;
    return next(error);
}

// Middleware to check if user is a lecturer
function isTeacher(req, res, next) {
    if (req.user && roleUtils.hasLecturerAccess(req.user)) {
        return next();
    }
    const error = new Error('Access denied. Only lecturers can access this resource.');
    error.status = 403;
    return next(error);
}

// GET route to display leave application form
router.get('/apply', isLoggedIn, isStudent, function(req, res) {
    // Get all classes that the student is enrolled in
    Class.find({ students: req.user._id })
        .populate('owner', 'name')
        .exec(function(err, classes) {
            if (err) {
                console.error('Error fetching classes:', err);
                return res.render('error', { 
                    message: 'Error loading classes', 
                    error: err 
                });
            }
            
            res.render('user/apply-leave', { 
                classes: classes,
                user: req.user,
                success: req.flash('success'),
                error: req.flash('error')
            });
        });
});

// POST route to handle leave application submission
router.post('/apply', isLoggedIn, isStudent, function(req, res, next) {
    upload.single('document')(req, res, function(err) {
        if (err) {
            const errorMessage = fileValidation.handleMulterError(err);
            req.flash('error', errorMessage);
            return res.redirect('/leave/apply');
        }
        
        if (!req.file) {
            req.flash('error', 'Please upload a supporting document for your leave application');
            return res.redirect('/leave/apply');
        }
        
        next();
    });
}, function(req, res) {
    const { classId, fromDate, toDate, reason, explanation } = req.body;
    
    // Validation
    if (!classId || !fromDate || !toDate || !reason || !explanation) {
        req.flash('error', 'All fields are required');
        return res.redirect('/leave/apply');
    }
    
    const from = new Date(fromDate);
    const to = new Date(toDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    // Validate dates
    if (from > to) {
        req.flash('error', 'From date cannot be after to date');
        return res.redirect('/leave/apply');
    }
    
    if (from < today) {
        req.flash('error', 'Leave application can only be submitted for future dates');
        return res.redirect('/leave/apply');
    }
    
    // Check if student is enrolled in the selected class
    Class.findById(classId, function(err, classData) {
        if (err) {
            console.error('Error finding class:', err);
            req.flash('error', 'Error processing application');
            return res.redirect('/leave/apply');
        }
        
        if (!classData) {
            req.flash('error', 'Selected class not found');
            return res.redirect('/leave/apply');
        }
        
        if (!classData.students.includes(req.user._id)) {
            req.flash('error', 'You are not enrolled in this class');
            return res.redirect('/leave/apply');
        }
        
        // Check for overlapping leave applications
        Leave.findOne({
            studentId: req.user._id,
            classId: classId,
            $or: [
                { fromDate: { $lte: to }, toDate: { $gte: from } }
            ],
            status: { $in: ['pending', 'approved'] }
        }, function(err, existingLeave) {
            if (err) {
                console.error('Error checking existing leaves:', err);
                req.flash('error', 'Error processing application');
                return res.redirect('/leave/apply');
            }
            
            if (existingLeave) {
                req.flash('error', 'You already have a leave application for overlapping dates in this class');
                return res.redirect('/leave/apply');
            }
            
            // Create new leave application
            const newLeave = new Leave({
                studentId: req.user._id,
                studentName: req.user.name,
                studentRollno: req.user.rollnumber,
                studentEmail: req.user.email,
                classId: classId,
                className: classData.name,
                fromDate: from,
                toDate: to,
                reason: reason,
                explanation: explanation,
                documentUrl: req.file ? '/uploads/leaves/' + req.file.filename : null
            });
            
            newLeave.save(function(err, savedLeave) {
                if (err) {
                    console.error('Error saving leave application:', err);
                    req.flash('error', 'Error saving leave application');
                    return res.redirect('/leave/apply');
                }
                
                req.flash('success', 'Leave application submitted successfully!');
                res.redirect('/leave/my-applications');
            });
        });
    });
});

// GET route to view student's leave applications
router.get('/my-applications', isLoggedIn, isStudent, async function(req, res) {
    try {
        // Check for expired leaves before loading the page
        const { expirePendingLeaves } = require('../utils/leaveExpiry');
        await expirePendingLeaves();
        console.log('🔍 Checked for expired leaves on student my-applications page load');

        const leaves = await Leave.find({ studentId: req.user._id })
            .populate('classId', 'name')
            .populate('respondedBy', 'name')
            .sort({ createdAt: -1 });

        res.render('user/my-leave-applications', { 
            leaves: leaves,
            user: req.user,
            success: req.flash('success'),
            error: req.flash('error')
        });

    } catch (error) {
        console.error('Error fetching leave applications:', error);
        res.render('error', { 
            message: 'Error loading leave applications', 
            error: error 
        });
    }
});

// GET route to view specific leave application details
router.get('/application/:id', isLoggedIn, function(req, res) {
    Leave.findById(req.params.id)
        .populate('classId', 'name owner')
        .populate('respondedBy', 'name')
        .exec(function(err, leave) {
            if (err) {
                console.error('Error fetching leave application:', err);
                return res.render('error', { 
                    message: 'Error loading leave application', 
                    error: err 
                });
            }
            
            if (!leave) {
                req.flash('error', 'Leave application not found');
                return res.redirect('/leave/my-applications');
            }
            
            // Check if user has permission to view this application
            const isStudent = req.user.who === '1' && leave.studentId.equals(req.user._id);
            const isTeacher = roleUtils.hasLecturerAccess(req.user) && leave.classId.owner.equals(req.user._id);
            
            if (!isStudent && !isTeacher) {
                const error = new Error('Access denied. You do not have permission to view this application.');
                error.status = 403;
                return next(error);
            }
            
            res.render('user/leave-application-details', { 
                leave: leave,
                user: req.user,
                isTeacher: roleUtils.hasLecturerAccess(req.user),
                success: req.flash('success'),
                error: req.flash('error')
            });
        });
});

// GET route for teachers to view all leave applications for their classes
router.get('/manage', isLoggedIn, isTeacher, async function(req, res) {
    try {
        // Check for expired leaves before loading the page
        const { expirePendingLeaves } = require('../utils/leaveExpiry');
        await expirePendingLeaves();
        console.log('Checked for expired leaves on teacher manage page load');

        // Get all classes owned by the teacher
        const classes = await Class.find({ owner: req.user._id });
        const classIds = classes.map(c => c._id);
        
        // Get all leave applications for these classes
        const leaves = await Leave.find({ classId: { $in: classIds } })
            .populate('classId', 'name')
            .populate('respondedBy', 'name')
            .sort({ createdAt: -1 });

        res.render('user/manage-leave-applications', { 
            leaves: leaves,
            classes: classes,
            user: req.user,
            success: req.flash('success'),
            error: req.flash('error')
        });

    } catch (error) {
        console.error('Error fetching classes or leave applications:', error);
        res.render('error', { 
            message: 'Error loading leave applications', 
            error: error 
        });
    }
});

// POST route for teachers to respond to leave applications
router.post('/respond/:id', isLoggedIn, isTeacher, async function(req, res) {
    const { action, response } = req.body;
    
    if (!action || (action === 'reject' && !response)) {
        req.flash('error', 'Please provide a response for rejection');
        return res.redirect(`/leave/application/${req.params.id}`);
    }
    
    try {
        const leave = await Leave.findById(req.params.id).populate('classId', 'owner');
        
        if (!leave) {
            req.flash('error', 'Leave application not found');
            return res.redirect('/leave/manage');
        }
        
        // Check if teacher owns the class
        if (!leave.classId.owner.equals(req.user._id)) {
            req.flash('error', 'You do not have permission to respond to this application');
            return res.redirect('/leave/manage');
        }
        
        // Check if leave is still pending and not expired
        if (leave.status !== 'pending') {
            if (leave.status === 'expired') {
                req.flash('error', 'This leave application has expired and cannot be processed');
            } else {
                req.flash('error', 'This application has already been processed');
            }
            return res.redirect('/leave/manage');
        }
        
        // Import leave expiry utilities to check if leave can still be processed
        const { canProcessLeave } = require('../utils/leaveExpiry');
        
        if (!canProcessLeave(leave)) {
            // Mark as expired if it's over 30 days old
            leave.status = 'expired';
            leave.response = 'Application automatically expired after 30 days';
            leave.respondedAt = new Date();
            await leave.save();
            
            req.flash('error', 'This leave application has expired (over 30 days old) and cannot be processed');
            return res.redirect('/leave/manage');
        }
        
        // Update leave application
        leave.status = action === 'approve' ? 'approved' : 'rejected';
        leave.response = response || 'Application ' + leave.status;
        leave.respondedBy = req.user._id;
        leave.respondedAt = new Date();
        
        // Save using async/await to ensure post-save hooks trigger properly
        await leave.save();
        console.log(`Leave ${action === 'approve' ? 'approved' : 'rejected'}: ${req.params.id} - Post-save hook should trigger now`);
        
        req.flash('success', `Leave application ${leave.status} successfully!`);
        res.redirect('/leave/manage');
        
    } catch (err) {
        console.error('Error processing leave response:', err);
        req.flash('error', 'Error processing response');
        res.redirect('/leave/manage');
    }
});

// GET route to view leave applications for a specific class
router.get('/class/:classId', isLoggedIn, isTeacher, function(req, res) {
    const classId = req.params.classId;
    
    // Verify teacher owns the class
    Class.findById(classId, function(err, classData) {
        if (err) {
            console.error('Error fetching class:', err);
            return res.render('error', { 
                message: 'Error loading class', 
                error: err 
            });
        }
        
        if (!classData || !classData.owner.equals(req.user._id)) {
            req.flash('error', 'You do not have permission to view this class');
            return res.redirect('/leave/manage');
        }
        
        Leave.find({ classId: classId })
            .populate('respondedBy', 'name')
            .sort({ createdAt: -1 })
            .exec(function(err, leaves) {
                if (err) {
                    console.error('Error fetching leave applications:', err);
                    return res.render('error', { 
                        message: 'Error loading leave applications', 
                        error: err 
                    });
                }
                
                res.render('user/class-leave-applications', { 
                    leaves: leaves,
                    classData: classData,
                    user: req.user,
                    success: req.flash('success'),
                    error: req.flash('error')
                });
            });
    });
});

module.exports = router; 
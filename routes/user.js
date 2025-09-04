var express = require('express');
var router = express.Router();
var passport = require('passport');
var mongoose = require('mongoose');
var userModel = require('../models/user');
var imgModel = require('../models/image');
var classModel = require('../models/class');
var User = require('../models/user');
var multer = require('multer');
var appealModel = require('../models/appeal');
var recordModel = require('../models/record');
var leaveModel = require('../models/leave');
var classReplacementModel = require('../models/classReplacement');
var courseModel = require('../models/course');
var barringStatusModel = require('../models/barringStatus');

const MailSender = require('../mail')

var api = require('../api/api')
const roleUtils = require('../utils/roleUtils');
const fileValidation = require('../utils/fileValidation');
const { requireLecturerAccess, requireStudentAccess, requireAuthentication } = require('../utils/authMiddleware');

var fs = require('fs');
var path = require('path');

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

// Global variables for statistics
let totalClasses = 0;
let totalStudents = 0;

// Function that calculates the total classes and total students for this specific teacher
function calc(teacherId) {
  // These will be calculated correctly in the dashboard route itself
  return;
}

// Class Replacement Requests page
router.get('/replacement-requests', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async function (req, res) {
  console.log('=== REPLACEMENT REQUESTS DEBUG ===');
  console.log('User authenticated:', req.isAuthenticated());
  console.log('User ID:', req.user ? req.user._id : 'undefined');
  console.log('User who:', req.user ? req.user.who : 'undefined');
  console.log('User name:', req.user ? req.user.name : 'undefined');
  
  try {
    console.log('Fetching all replacement requests...');
    
    // Fetch all replacement requests from the database
    const allRequests = await classReplacementModel.find({})
      .populate('requestedBy', 'name')
      .populate('reviewedBy', 'name')
      .sort({ createdAt: -1 });
    
    console.log('Found', allRequests.length, 'total requests');
    
    // Helper function to convert 24-hour time to 12-hour format with AM/PM
    function formatTimeAMPM(time24) {
      if (!time24) return '';
      const [hours, minutes] = time24.split(':');
      const hour12 = parseInt(hours) % 12 || 12;
      const ampm = parseInt(hours) >= 12 ? 'PM' : 'AM';
      return `${hour12}:${minutes} ${ampm}`;
    }
    
    // Format the data for display
    const formattedRequests = allRequests.map(request => ({
      _id: request._id,
      originalSlotId: request.originalSlotId,
      subject: request.subject,
      requestedBy: request.requestedBy ? request.requestedBy.name : 'Unknown',
      originalDate: request.originalDate.toISOString().split('T')[0],
      originalStartTime: formatTimeAMPM(request.originalStartTime),
      originalEndTime: formatTimeAMPM(request.originalEndTime),
      originalTime: `${formatTimeAMPM(request.originalStartTime)} - ${formatTimeAMPM(request.originalEndTime)}`,
      originalLocation: request.originalLocation,
      newDate: request.newDate.toISOString().split('T')[0],
      newStartTime: formatTimeAMPM(request.newStartTime),
      newEndTime: formatTimeAMPM(request.newEndTime),
      newTime: `${formatTimeAMPM(request.newStartTime)} - ${formatTimeAMPM(request.newEndTime)}`,
      newLocation: request.newLocation,
      reason: request.reason,
      status: request.status,
      statusBadgeClass: request.status === 'pending' ? 'badge-warning' : 
                       request.status === 'approved' ? 'badge-success' : 'badge-danger',
      createdAt: request.createdAt,
      submittedDate: request.createdAt.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric' 
      }),
      submittedDateTime: request.createdAt.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }),
      reviewedBy: request.reviewedBy ? request.reviewedBy.name : null,
      reviewDate: request.reviewDate ? request.reviewDate.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }) : null,
      reviewComments: request.reviewComments,
      canApprove: roleUtils.hasLecturerAccess(req.user) && request.status === 'pending' // Only lecturers/programme leaders can approve pending requests
    }));
    
    console.log('Rendering replacement-requests page with', formattedRequests.length, 'requests');
    res.render('user/replacement-requests', { 
      title: "Class Replacement Requests",
      user: req.user,
      requests: formattedRequests
    });
  } catch (error) {
    console.error('Error loading replacement requests:', error);
    res.render('user/replacement-requests', { 
      title: "Class Replacement Requests",
      user: req.user,
      error: 'Error loading replacement requests data',
      requests: []
    });
  }
});

// Own Requests page   
router.get('/own-requests', isLoggedIn, requireLecturerAccess, async function (req, res) {
  console.log('=== OWN REQUESTS DEBUG ===');
  console.log('User authenticated:', req.isAuthenticated());
  console.log('User ID:', req.user ? req.user._id : 'undefined');
  console.log('User who:', req.user ? req.user.who : 'undefined');
  console.log('User name:', req.user ? req.user.name : 'undefined');
  
  try {
    console.log('Fetching replacement requests for user:', req.user._id);
    
    // Fetch user's own replacement requests from the database
    const ownRequests = await classReplacementModel.find({ requestedBy: req.user._id })
      .populate('reviewedBy', 'name')
      .sort({ createdAt: -1 });
    
    console.log('Found', ownRequests.length, 'requests for user');
    
    // Helper function to convert 24-hour time to 12-hour format with AM/PM
    function formatTimeAMPM(time24) {
      if (!time24) return '';
      const [hours, minutes] = time24.split(':');
      const hour12 = parseInt(hours) % 12 || 12;
      const ampm = parseInt(hours) >= 12 ? 'PM' : 'AM';
      return `${hour12}:${minutes} ${ampm}`;
    }

    // Format the data for display
    const formattedRequests = ownRequests.map(request => ({
      _id: request._id,
      originalSlotId: request.originalSlotId,
      subject: request.subject,
      originalDate: request.originalDate.toISOString().split('T')[0],
      originalStartTime: formatTimeAMPM(request.originalStartTime),
      originalEndTime: formatTimeAMPM(request.originalEndTime),
      originalTime: `${formatTimeAMPM(request.originalStartTime)} - ${formatTimeAMPM(request.originalEndTime)}`,
      originalLocation: request.originalLocation,
      newDate: request.newDate.toISOString().split('T')[0],
      newStartTime: formatTimeAMPM(request.newStartTime),
      newEndTime: formatTimeAMPM(request.newEndTime),
      newTime: `${formatTimeAMPM(request.newStartTime)} - ${formatTimeAMPM(request.newEndTime)}`,
      newLocation: request.newLocation,
      reason: request.reason,
      status: request.status,
      statusBadgeClass: request.status === 'pending' ? 'badge-warning' : 
                       request.status === 'approved' ? 'badge-success' : 'badge-danger',
      createdAt: request.createdAt,
      submittedDate: request.createdAt.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric' 
      }),
      submittedDateTime: request.createdAt.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }),
      reviewedBy: request.reviewedBy ? request.reviewedBy.name : null,
      reviewDate: request.reviewDate ? request.reviewDate.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }) : null,
      reviewComments: request.reviewComments
    }));
    
    console.log('Rendering own-requests page with', formattedRequests.length, 'requests');
    res.render('user/own-requests', { 
      title: "My Replacement Requests",
      user: req.user,
      requests: formattedRequests
    });
  } catch (error) {
    console.error('Error loading own requests:', error);
    res.render('user/own-requests', { 
      title: "My Replacement Requests",
      user: req.user,
      error: 'Error loading own requests data',
      requests: []
    });
  }
});


// LEAVE MANAGEMENT MODULE
// student view leave applications
router.get('/standalone-demo/student-leaves', isLoggedIn, roleUtils.requireStudentAccessStrict, async function (req, res) {
  try {
    // Check for expired leaves before loading the page
    const { expirePendingLeaves } = require('../utils/leaveExpiry');
    await expirePendingLeaves();
    console.log('Checked for expired leaves on student page load');

    // Get real leave applications from database for the logged-in student
    const leaves = await leaveModel.find({ studentId: req.user._id })
      .populate('classId', 'name')
      .populate('respondedBy', 'name')
      .sort({ createdAt: -1 });
      
    // Calculate statistics
    const totalLeaves = leaves.length;
    const approvedLeaves = leaves.filter(leave => leave.status === 'approved').length;
    const pendingLeaves = leaves.filter(leave => leave.status === 'pending').length;
    const rejectedLeaves = leaves.filter(leave => leave.status === 'rejected').length;
    const expiredLeaves = leaves.filter(leave => leave.status === 'expired').length;
    
    res.render('user/student-leaves', { 
      leaves: leaves,
      user: req.user,
      stats: {
        total: totalLeaves,
        approved: approvedLeaves,
        pending: pendingLeaves,
        rejected: rejectedLeaves,
        expired: expiredLeaves
      },
      success: req.flash('success'),
      error: req.flash('error')
    });
    
  } catch (error) {
    console.error('Error in student leaves page:', error);
    req.flash('error', 'Error loading leave applications');
    res.redirect('/user/dashboard');
  }
});



// route for viewing individual leave details
router.get('/standalone-demo/leave-details/:id', isLoggedIn, roleUtils.requireStudentAccessStrict, function (req, res) {
  const leaveId = req.params.id;
  
  // Get leave application from database
  leaveModel.findById(leaveId)
    .populate('respondedBy', 'name')
    .exec(function(err, leave) {
      if (err) {
        console.error('Error fetching leave application:', err);
        req.flash('error', 'Error loading leave application');
        return res.redirect('/user/standalone-demo/student-leaves');
      }
      
      if (!leave) {
        req.flash('error', 'Leave application not found');
        return res.redirect('/user/standalone-demo/student-leaves');
      }
      
      // Check if student owns this leave application
      if (!leave.studentId.equals(req.user._id)) {
        req.flash('error', 'You can only view your own leave applications');
        return res.redirect('/user/standalone-demo/student-leaves');
      }
  
      res.render('user/leave-details', { 
        leave: leave,
        application: leave,
        user: req.user,
        isTeacher: false, // Always false since only students can access this route
        success: req.flash('success'),
        error: req.flash('error')
      });
    });
});

// Route for teachers to respond to leave applications
router.post('/standalone-demo/respond-leave/:id', isLoggedIn, async function(req, res) {
  const leaveId = req.params.id;
  const { action, response } = req.body;
  
  // Only programme leaders can respond to leave applications
  if (!roleUtils.isProgrammeLeader(req.user)) {
    req.flash('error', 'You do not have permission to respond to leave applications');
    return res.redirect('/user/dashboard');
  }
  
  // Validation
  if (!action) {
    req.flash('error', 'Please select an action');
    return res.redirect(`/user/standalone-demo/review-leave/${leaveId}`);
  }
  if (action === 'reject' && (!response || !response.trim())) {
    req.flash('error', 'Response note is required for rejection');
    return res.redirect(`/user/standalone-demo/review-leave/${leaveId}`);
  }
  if (!['approve', 'reject'].includes(action)) {
    req.flash('error', 'Invalid action');
    return res.redirect(`/user/standalone-demo/review-leave/${leaveId}`);
  }
  
  try {
    // Get leave application from database
    const leave = await leaveModel.findById(leaveId);
    
    if (!leave) {
      req.flash('error', 'Leave application not found');
      return res.redirect('/user/standalone-demo/lecturer-leaves');
    }
    
    // Check if leave is still pending and not expired
    if (leave.status !== 'pending') {
      if (leave.status === 'expired') {
        req.flash('error', 'This leave application has expired and cannot be processed');
      } else {
        req.flash('error', 'This application has already been processed');
      }
      return res.redirect(`/user/standalone-demo/review-leave/${leaveId}`);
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
      return res.redirect(`/user/standalone-demo/review-leave/${leaveId}`);
    }
    
    // Update leave application
    leave.status = action === 'approve' ? 'approved' : 'rejected';
    leave.response = action === 'reject' ? response.trim() : '';
    leave.respondedBy = req.user._id;
    leave.respondedAt = new Date();
    
    // Save using async/await to ensure post-save hooks trigger properly
    await leave.save();
    console.log(`Leave ${action === 'approve' ? 'approved' : 'rejected'}: ${leaveId} - Post-save hook should trigger now`);
    
    const statusText = action === 'approve' ? 'approved' : 'rejected';
    req.flash('success', `Leave application ${statusText} successfully!`);
    res.redirect(`/user/standalone-demo/review-leave/${leaveId}`);
    
  } catch (err) {
    console.error('Error processing leave response:', err);
    req.flash('error', 'Error processing response');
    res.redirect(`/user/standalone-demo/review-leave/${leaveId}`);
  }
});



// route for submit-leave
router.get('/standalone-demo/submit-leave', isLoggedIn, roleUtils.requireStudentAccessStrict, function(req, res) {
  res.render('user/submit-leave', { 
    title: "Submit Leave Application",
    user: req.user,
    success: req.flash('success'),
    error: req.flash('error')
  });
});

// POST route for submit-leave
router.post('/standalone-demo/submit-leave', isLoggedIn, roleUtils.requireStudentAccessStrict, function(req, res, next) {
  upload.single('document')(req, res, function(err) {
    if (err) {
      const errorMessage = fileValidation.handleMulterError(err);
      req.flash('error', errorMessage);
      return res.redirect('/user/standalone-demo/submit-leave');
    }
    
    if (!req.file) {
      req.flash('error', 'Please upload a supporting document for your leave application');
      return res.redirect('/user/standalone-demo/submit-leave');
    }
    
    next();
  });
}, function(req, res) {
  try {
    const { fromDate, toDate, reason, explanation, declaration } = req.body;
    
    // Validation
    if (!fromDate || !toDate || !reason || !explanation) {
      req.flash('error', 'All required fields must be filled out');
      return res.redirect('/user/standalone-demo/submit-leave');
    }
    
    if (!declaration) {
      req.flash('error', 'You must accept the declaration to submit the application');
      return res.redirect('/user/standalone-demo/submit-leave');
    }
    
    if (!req.file) {
      req.flash('error', 'Supporting document is required');
      return res.redirect('/user/standalone-demo/submit-leave');
    }
    
    // Date validation - strip time component to make leaves whole-day events
    const from = new Date(fromDate);
    from.setHours(0, 0, 0, 0); // Start of day for fromDate
    const to = new Date(toDate);
    to.setHours(23, 59, 59, 999); // End of day for toDate (covers full day)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    // Allow dates 4 months before and after today (matching frontend validation)
    const fourMonthsBefore = new Date(today.getFullYear(), today.getMonth() - 4, today.getDate());
    fourMonthsBefore.setHours(0, 0, 0, 0);
    const fourMonthsAfter = new Date(today.getFullYear(), today.getMonth() + 4, today.getDate());
    fourMonthsAfter.setHours(23, 59, 59, 999);
    
    if (from < fourMonthsBefore || from > fourMonthsAfter) {
      req.flash('error', 'From date must be within 4 months before and 4 months after today');
      return res.redirect('/user/standalone-demo/submit-leave');
    }
    
    if (to < fourMonthsBefore || to > fourMonthsAfter) {
      req.flash('error', 'To date must be within 4 months before and 4 months after today');
      return res.redirect('/user/standalone-demo/submit-leave');
    }
    
    if (from > to) {
      req.flash('error', 'To date cannot be earlier than from date');
      return res.redirect('/user/standalone-demo/submit-leave');
    }
    
    // Check for overlapping leave applications
    leaveModel.findOne({
      studentId: req.user._id,
      $or: [
        { fromDate: { $lte: to }, toDate: { $gte: from } }
      ],
      status: { $in: ['pending', 'approved'] }
    }, function(err, existingLeave) {
      if (err) {
        console.error('Error checking existing leaves:', err);
        req.flash('error', 'Error processing application');
        return res.redirect('/user/standalone-demo/submit-leave');
      }
      
      if (existingLeave) {
        req.flash('error', 'You already have a leave application for overlapping dates');
        return res.redirect('/user/standalone-demo/submit-leave');
      }
      
      // Create new leave application
      const newLeave = new leaveModel({
        studentId: req.user._id,
        studentName: req.user.name,
        studentRollno: req.user.rollnumber,
        studentEmail: req.user.email,
        classId: null, // No specific class since we removed class selection
        className: 'General Leave Application',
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
          return res.redirect('/user/standalone-demo/submit-leave');
        }
        
        req.flash('success', `Leave application submitted successfully! Application ID: ${savedLeave._id}`);
  res.redirect('/user/standalone-demo/student-leaves');
      });
    });
    
  } catch (error) {
    console.error('Error submitting leave application:', error);
    req.flash('error', 'An error occurred while submitting your application. Please try again.');
    res.redirect('/user/standalone-demo/submit-leave');
  }
});

// Lecturer view all leave applications
router.get('/standalone-demo/lecturer-leaves', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async function (req, res) {
  try {
    // Check for expired leaves before loading the page
    const { expirePendingLeaves } = require('../utils/leaveExpiry');
    await expirePendingLeaves();
    console.log('🔍 Checked for expired leaves on lecturer page load');

    // Query all leave applications from the database
    const leaves = await leaveModel.find({})
      .populate('studentId', 'name rollnumber email')
      .populate('respondedBy', 'name')
      .sort({ createdAt: -1 });

    // Calculate statistics
    const stats = {
      total: leaves.length,
      pending: leaves.filter(leave => leave.status === 'pending').length,
      approved: leaves.filter(leave => leave.status === 'approved').length,
      rejected: leaves.filter(leave => leave.status === 'rejected').length,
      expired: leaves.filter(leave => leave.status === 'expired').length
    };

    res.render('user/lecturer-leaves', { 
      leaves: leaves,
      stats: stats,
      user: req.user,
      isTeacher: true,
      error: req.flash('error'),
      success: req.flash('success')
    });

  } catch (error) {
    console.error('Error fetching leave applications:', error);
    req.flash('error', 'Error loading leave applications');
    res.render('user/lecturer-leaves', { 
      leaves: [],
      stats: { total: 0, pending: 0, approved: 0, rejected: 0, expired: 0 },
      user: req.user,
      isTeacher: true,
      error: req.flash('error'),
      error: req.flash('error'),
      success: req.flash('success')
    });
  }
});

// Programme leader review leave application 
router.get('/standalone-demo/review-leave/:id', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, function (req, res) {
  const leaveId = req.params.id;
  
  // Get leave application from database
  leaveModel.findById(leaveId)
    .populate('studentId', 'name rollnumber email')
    .populate('respondedBy', 'name')
    .exec(function(err, leave) {
      if (err) {
        console.error('Error fetching leave application:', err);
        req.flash('error', 'Error loading leave application');
        return res.redirect('/user/standalone-demo/lecturer-leaves');
      }
      
      if (!leave) {
        req.flash('error', 'Leave application not found');
        return res.redirect('/user/standalone-demo/lecturer-leaves');
      }
      
      res.render('user/review-leave', { 
        leave: leave,
        user: req.user,
        isTeacher: true,
        error: req.flash('error'),
        success: req.flash('success')
      });
    });
});



// Timetable view for students 
router.get('/standalone-demo/student-timetable', isLoggedIn, requireStudentAccess, async function (req, res) {
  console.log('=== STUDENT TIMETABLE ROUTE CALLED ===');
  console.log('User:', req.user ? req.user._id : 'No user');
  console.log('Query params:', req.query);
  
  try {
    // Get filter parameters from query
    const selectedTimetableId = req.query.timetableId || null;
    const selectedWeek = req.query.week || 1;
    const filterSubject = req.query.subject || null;
    const filterType = req.query.type || null;
    
    // Fetch programmes and timetables for dropdowns
    const programmes = await api.getAllProgrammes();
    const allTimetables = await api.getAllTimetables();
    const courseModel = require('../models/course');
    const courses = await courseModel.find({}).sort({ courseName: 1 });
    
    console.log('Student timetable - All timetables count:', allTimetables.length);
    console.log('Student timetable - Available timetables:', allTimetables.map(t => ({
      id: t._id,
      programmeCode: t.programmeCode,
      academicYear: t.academicYear,
      semesterNumber: t.semesterNumber
    })));
    
    // Filter timetables to only show those matching the student's programme
    const studentProgrammeCode = req.user && req.user.class ? req.user.class : null;
    console.log('Student programme code:', studentProgrammeCode);
    console.log('Full user object:', req.user);
    
    const filteredTimetables = allTimetables.filter(timetable => {
      if (!studentProgrammeCode) return false; // Show no timetables if no programme code found
      return timetable.programmeCode === studentProgrammeCode;
    });
    
    console.log('Filtered timetables for programme:', studentProgrammeCode, 'Count:', filteredTimetables.length);
    
    // Add selected property to filtered timetables for easier template rendering
    const timetablesWithSelection = filteredTimetables.map(timetable => {
      // Create a new object with all timetable properties
      const timetableObj = typeof timetable.toObject === 'function' ? timetable.toObject() : timetable;
      const isSelected = timetable._id.toString() === selectedTimetableId;
      return {
        ...timetableObj,
        selected: isSelected
      };
    });
    
    let timetableData = [];
    let selectedTimetable = null;
    let weekOptions = [];
    
    if (selectedTimetableId) {
      selectedTimetable = filteredTimetables.find(t => t._id.toString() === selectedTimetableId);
      if (selectedTimetable) {
        // Generate week options based on semester type
        const totalWeeks = selectedTimetable.totalWeeks;
        for (let i = 1; i <= totalWeeks; i++) {
          weekOptions.push({
            value: i,
            label: `Week ${i}`,
            selected: i == selectedWeek
          });
        }
        
        // Fetch timetable slots for selected week
        timetableData = await api.getTimetableSlots(selectedTimetableId, selectedWeek);
      }
    }
    
    // Helper function to convert 24-hour time to 12-hour format with AM/PM
    function formatTimeAMPM(time24) {
      if (!time24) return '';
      const [hours, minutes] = time24.split(':');
      const hour12 = parseInt(hours) % 12 || 12;
      const ampm = parseInt(hours) >= 12 ? 'PM' : 'AM';
      return `${hour12}:${minutes} ${ampm}`;
    }

    // Convert database data to display format
    const formattedData = timetableData.map(slot => ({
      _id: slot._id,
      slotId: slot.slotId || `${slot._id.toString().substring(0, 8)}`,
      date: slot.date.toISOString().split('T')[0],
      dayOfWeek: slot.dayOfWeek,
      startTime: formatTimeAMPM(slot.startTime),
      endTime: formatTimeAMPM(slot.endTime),
      subject: slot.subject,
      location: slot.location,
      type: slot.type,
      teacherName: slot.teacherId ? slot.teacherId.name : '',
      className: slot.classId ? slot.classId.name : ''
    }));
    
    // Apply additional filters
    let filteredData = formattedData;
    
    if (filterSubject && filterSubject !== 'All Subjects') {
      filteredData = filteredData.filter(slot => 
        slot.subject.toLowerCase().includes(filterSubject.toLowerCase())
      );
    }
    
    if (filterType && filterType !== 'All Types') {
      filteredData = filteredData.filter(slot => slot.type === filterType);
    }
    
    // Get unique subjects and types for filter dropdowns
    const subjects = [...new Set(formattedData.map(slot => slot.subject))];
    const types = [...new Set(formattedData.map(slot => slot.type))];
    
    console.log('=== BEFORE RENDER ===');
    console.log('Number of timetablesWithSelection:', timetablesWithSelection.length);
    console.log('TimetablesWithSelection sample:', timetablesWithSelection.map(t => ({
      id: t._id,
      programmeCode: t.programmeCode,
      academicYear: t.academicYear,
      semesterNumber: t.semesterNumber,
      selected: t.selected
    })));

    // Render the enhanced student timetable view
    res.render('user/standalone-demo/student-timetable', { 
      title: "Student Timetable",
      role: "Student",
      user: req.user,
      programmes: programmes,
      courses: courses,
      timetables: timetablesWithSelection,
      selectedTimetable: selectedTimetable,
      selectedTimetableId: selectedTimetableId,
      selectedWeek: selectedWeek,
      weekOptions: weekOptions,
      timetableData: filteredData,
      subjects: subjects,
      types: types,
      filters: {
        filterSubject,
        filterType
      },
      login: true
    });
  } catch (error) {
    console.error('Error loading student timetable:', error);
    res.render('user/standalone-demo/student-timetable', { 
      title: "Student Timetable",
      role: "Student",
      user: req.user,
      programmes: [],
      courses: [],
      timetables: [],
      timetableData: [],
      subjects: [],
      types: [],
      error: 'Error loading timetable data',
      login: true
    });
  }
});

// Timetable view for lecturers
router.get('/standalone-demo/timetable', async function (req, res) {
  try {
    // Get current week's start and end dates
    const today = new Date();
    const currentDay = today.getDay(); // 0 = Sunday, 1 = Monday, etc.
    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - currentDay); // Start from Sunday
    startOfWeek.setHours(0, 0, 0, 0);
    
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6); // End on Saturday
    endOfWeek.setHours(23, 59, 59, 999);
    
    // Get filter parameters from query
    const selectedWeek = req.query.week || 1;
    const filterDate = req.query.date || null;
    const filterSubject = req.query.subject || null;
    const filterType = req.query.type || null;
    
    // Fetch actual timetable data from database
    let timetableData;
    
    if (filterDate) {
      // Get timetable for specific date
      timetableData = await api.getTimetableByDate(filterDate);
    } else {
      // Get timetable for current week
      const startDateStr = startOfWeek.toISOString().split('T')[0];
      const endDateStr = endOfWeek.toISOString().split('T')[0];
      timetableData = await api.getTimetableByWeek(startDateStr, endDateStr);
    }
    
    // Helper function to convert 24-hour time to 12-hour format with AM/PM
    function formatTimeAMPM(time24) {
      if (!time24) return '';
      const [hours, minutes] = time24.split(':');
      const hour12 = parseInt(hours) % 12 || 12;
      const ampm = parseInt(hours) >= 12 ? 'PM' : 'AM';
      return `${hour12}:${minutes} ${ampm}`;
    }

    // Convert database data to display format
    const formattedData = timetableData.map(entry => ({
      slotId: entry.slotId || `${entry._id ? entry._id.toString().substring(0, 8) : 'N/A'}`,
      date: entry.date.toISOString().split('T')[0],
      startTime: formatTimeAMPM(entry.startTime),
      endTime: formatTimeAMPM(entry.endTime),
      subject: entry.subject,
      location: entry.location,
      type: entry.type,
      teacherName: entry.teacherId ? entry.teacherId.name : '',
      className: entry.classId ? entry.classId.name : ''
    }));
    
    // Apply additional filters
    let filteredData = formattedData;
    
    if (filterSubject && filterSubject !== 'All Subjects') {
      filteredData = filteredData.filter(slot => 
        slot.subject.toLowerCase().includes(filterSubject.toLowerCase())
      );
    }
    
    if (filterType && filterType !== 'All Types') {
      filteredData = filteredData.filter(slot => slot.type === filterType);
    }
    
    // Get unique subjects and types for filter dropdowns
    const subjects = [...new Set(formattedData.map(slot => slot.subject))];
    const types = [...new Set(formattedData.map(slot => slot.type))];
    
    // Render the timetable view with actual data
    res.render('user/standalone-demo/timetable', { 
      title: "Timetable",
      role: "Lecturer",
      timetableData: filteredData,
      subjects: subjects,
      types: types,
      filters: {
        selectedWeek,
        filterDate,
        filterSubject,
        filterType
      },
      weekDates: {
        start: startOfWeek.toISOString().split('T')[0],
        end: endOfWeek.toISOString().split('T')[0]
      }
    });
  } catch (error) {
    console.error('Error loading timetable:', error);
    res.render('user/standalone-demo/timetable', { 
      title: "Timetable",
      role: "Lecturer",
      timetableData: [],
      subjects: [],
      types: [],
      error: 'Error loading timetable data'
    });
  }
});

// Enhanced Timetable view for lecturers with programme/semester support
router.get('/timetable', isLoggedIn, requireLecturerAccess, async function (req, res) {
  try {
    // Get filter parameters from query
    const selectedTimetableId = req.query.timetableId || null;
    const selectedWeek = req.query.week || 1;
    const filterSubject = req.query.subject || null;
    const filterType = req.query.type || null;
    
    // Fetch programmes and timetables for dropdowns
    const programmes = await api.getAllProgrammes();
    const allTimetables = await api.getAllTimetables();
    const courses = await courseModel.find({}).sort({ courseName: 1 });
    
    // Add selected property to timetables for easier template rendering
    const timetablesWithSelection = allTimetables.map(timetable => {
      // Create a new object with all timetable properties
      const timetableObj = typeof timetable.toObject === 'function' ? timetable.toObject() : timetable;
      const isSelected = timetable._id.toString() === selectedTimetableId;
      return {
        ...timetableObj,
        selected: isSelected
      };
    });
    
    let timetableData = [];
    let selectedTimetable = null;
    let weekOptions = [];
    
    if (selectedTimetableId) {
      selectedTimetable = allTimetables.find(t => t._id.toString() === selectedTimetableId);
      if (selectedTimetable) {
        // Generate week options based on semester type
        const totalWeeks = selectedTimetable.totalWeeks;
        for (let i = 1; i <= totalWeeks; i++) {
          weekOptions.push({
            value: i,
            label: `Week ${i}`,
            selected: i == selectedWeek
          });
        }
        
        // Fetch timetable slots for selected week
        timetableData = await api.getTimetableSlots(selectedTimetableId, selectedWeek);
      }
    }
    
    // Helper function to convert 24-hour time to 12-hour format with AM/PM
    function formatTimeAMPM(time24) {
      if (!time24) return '';
      const [hours, minutes] = time24.split(':');
      const hour12 = parseInt(hours) % 12 || 12;
      const ampm = parseInt(hours) >= 12 ? 'PM' : 'AM';
      return `${hour12}:${minutes} ${ampm}`;
    }

    // Convert database data to display format
    const formattedData = timetableData.map(slot => ({
      _id: slot._id,
      slotId: slot.slotId || `${slot._id.toString().substring(0, 8)}`,
      date: slot.date.toISOString().split('T')[0],
      dayOfWeek: slot.dayOfWeek,
      startTime: formatTimeAMPM(slot.startTime),
      endTime: formatTimeAMPM(slot.endTime),
      subject: slot.subject,
      location: slot.location,
      type: slot.type,
      teacherName: slot.teacherId ? slot.teacherId.name : '',
      className: slot.classId ? slot.classId.name : ''
    }));
    
    // Apply additional filters
    let filteredData = formattedData;
    
    if (filterSubject && filterSubject !== 'All Subjects') {
      filteredData = filteredData.filter(slot => 
        slot.subject.toLowerCase().includes(filterSubject.toLowerCase())
      );
    }
    
    if (filterType && filterType !== 'All Types') {
      filteredData = filteredData.filter(slot => slot.type === filterType);
    }
    
    // Get unique subjects and types for filter dropdowns
    const subjects = [...new Set(formattedData.map(slot => slot.subject))];
    const types = [...new Set(formattedData.map(slot => slot.type))];
    
    // Render the enhanced timetable view
    res.render('user/timetable', { 
      title: "Timetable Management",
      role: "Lecturer",
      user: req.user,
      programmes: programmes,
      courses: courses,
      timetables: timetablesWithSelection,
      selectedTimetable: selectedTimetable,
      selectedTimetableId: selectedTimetableId,
      selectedWeek: selectedWeek,
      weekOptions: weekOptions,
      timetableData: filteredData,
      subjects: subjects,
      types: types,
      filters: {
        filterSubject,
        filterType
      }
    });
  } catch (error) {
    console.error('Error loading timetable:', error);
    res.render('user/timetable', { 
      title: "Timetable Management",
      role: "Lecturer",
      user: req.user,
      programmes: [],
      courses: [],
      timetables: [],
      timetableData: [],
      subjects: [],
      types: [],
      error: 'Error loading timetable data'
    });
  }
});

// API endpoint to get semesters by programme
router.get('/api/semesters/:programmeId', async function (req, res) {
  try {
    const programmeId = req.params.programmeId;
    const semesters = await api.getSemestersByProgramme(programmeId);
    
    res.json({
      success: true,
      data: semesters
    });
  } catch (error) {
    console.error('Error fetching semesters:', error);
    res.status(500).json({
      success: false,
      error: 'Error fetching semesters'
    });
  }
});

// API endpoint to create a new timetable
router.post('/api/timetables', async function (req, res) {
  try {
    const timetableData = {
      ...req.body,
      createdBy: req.user ? req.user._id : new mongoose.Types.ObjectId() // Use dummy ID for demo
    };
    
    console.log('Creating timetable with data:', timetableData);
    
    const newTimetable = await api.createTimetableForProgramme(timetableData);
    
    res.json({
      success: true,
      data: newTimetable,
      message: 'Timetable created successfully'
    });
  } catch (error) {
    console.error('Error creating timetable:', error);
    res.status(400).json({
      success: false,
      error: error.message || 'Error creating timetable'
    });
  }
});

// API endpoint to delete a timetable
router.delete('/api/timetables/:id', async function (req, res) {
  try {
    const timetableId = req.params.id;
    
    console.log('Deleting timetable with ID:', timetableId);
    
    // Delete all slots associated with this timetable
    await api.deleteTimetableSlotsByTimetableId(timetableId);
    
    // Delete the timetable itself
    await api.deleteTimetable(timetableId);
    
    res.json({
      success: true,
      message: 'Timetable deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting timetable:', error);
    res.status(400).json({
      success: false,
      error: error.message || 'Error deleting timetable'
    });
  }
});

// API endpoint to add a slot to a timetable
router.post('/api/timetables/:id/slots', async function (req, res) {
  try {
    const timetableId = req.params.id;
    const { weekNumber, subject, startTime, endTime, location, teacherName, type, dayOfWeek, date } = req.body;
    
    console.log('Adding slot to timetable:', timetableId, 'Week:', weekNumber);
    console.log('Slot data received:', req.body);
    
    // Validate required fields
    if (!weekNumber || !subject || !startTime || !endTime || !location) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: weekNumber, subject, startTime, endTime, location'
      });
    }
    
    // Validate type field
    const allowedTypes = ['Lecture', 'Tutorial', 'Practical'];
    if (type && !allowedTypes.includes(type)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid type. Allowed types are: Lecture, Tutorial, Practical'
      });
    }

    // Validate time range (9 AM to 8 PM)
    const addSlotTimeValidation = validateTimeRange(startTime, endTime);
    if (!addSlotTimeValidation.valid) {
      return res.status(400).json({
        success: false,
        error: addSlotTimeValidation.error
      });
    }
    
    // Time validation
    const timeValidation = validateTimeRange(startTime, endTime);
    if (!timeValidation.valid) {
      return res.status(400).json({
        success: false,
        error: timeValidation.error
      });
    }
    
    const slotData = {
      subject,
      startTime,
      endTime,
      location,
      teacherName: teacherName || '',
      type: type || 'Lecture',
      dayOfWeek, // This can be undefined, will be calculated if not provided
      date // This can be undefined, will be calculated if not provided
    };
    
    const newSlot = await api.addSlotToWeek(timetableId, parseInt(weekNumber), slotData);
    
    res.json({
      success: true,
      data: newSlot,
      message: 'Slot added successfully'
    });
  } catch (error) {
    console.error('Error adding slot:', error);
    res.status(400).json({
      success: false,
      error: error.message || 'Error adding slot'
    });
  }
});

// API endpoint to create recurring slots for Week 1 Setup
router.post('/api/timetables/:id/slots/recurring', async function (req, res) {
  try {
    const timetableId = req.params.id;
    const { weekNumber, slots } = req.body;
    
    console.log('Creating recurring slots for timetable:', timetableId, 'Week:', weekNumber);
    console.log('Slots data received:', slots);
    
    // Validate required fields
    if (!weekNumber || !slots || !Array.isArray(slots) || slots.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: weekNumber and slots array'
      });
    }
    
    // Validate each slot
    const allowedTypes = ['Lecture', 'Tutorial', 'Practical'];
    for (const slot of slots) {
      if (!slot.subject || !slot.startTime || !slot.endTime || !slot.location) {
        return res.status(400).json({
          success: false,
          error: 'Each slot must have subject, startTime, endTime, and location'
        });
      }
      
      // Validate type field for each slot
      if (slot.type && !allowedTypes.includes(slot.type)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid type. Allowed types are: Lecture, Tutorial, Practical'
        });
      }
      
      // Time validation for each slot
      const recurringTimeValidation = validateTimeRange(slot.startTime, slot.endTime);
      if (!recurringTimeValidation.valid) {
        return res.status(400).json({
          success: false,
          error: `Slot "${slot.subject}": ${recurringTimeValidation.error}`
        });
      }
    }
    
    const createdSlots = await api.createRecurringSlots(timetableId, parseInt(weekNumber), slots);
    
    res.json({
      success: true,
      data: createdSlots,
      message: `${createdSlots.length} recurring slots created successfully`
    });
  } catch (error) {
    console.error('Error creating recurring slots:', error);
    
    // Check if the error contains clash or validation details
    if (error.message.includes('Slot clashes detected:') || error.message.includes('Recurring slot clashes detected:')) {
      // Return clash-specific error for better frontend handling
      res.status(409).json({
        success: false,
        error: error.message,
        errorType: 'SLOT_CLASH'
      });
    } else if (error.message.includes('Validation errors:')) {
      // Return validation-specific error
      res.status(400).json({
        success: false,
        error: error.message,
        errorType: 'VALIDATION_ERROR'
      });
    } else {
      // Return generic error
      res.status(400).json({
        success: false,
        error: error.message || 'Error creating recurring slots'
      });
    }
  }
});

// API endpoint to update a timetable slot
router.put('/api/slots/:id', async function (req, res) {
  try {
    const slotId = req.params.id;
    const updateData = req.body;
    
    console.log('Updating slot:', slotId, 'with data:', updateData);
    console.log('Request body:', JSON.stringify(req.body, null, 2));
    console.log('Content-Type:', req.headers['content-type']);
    
    // Validate type field if provided
    if (updateData.type) {
      const allowedTypes = ['Lecture', 'Tutorial', 'Practical'];
      if (!allowedTypes.includes(updateData.type)) {
        console.log('Invalid type validation failed:', updateData.type);
        return res.status(400).json({
          success: false,
          error: 'Invalid type. Allowed types are: Lecture, Tutorial, Practical'
        });
      }
    }
    
    // Validate time format if provided
    if (updateData.startTime || updateData.endTime) {
      const timePattern = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;
      if (updateData.startTime && !timePattern.test(updateData.startTime)) {
        console.log('Invalid start time validation failed:', updateData.startTime);
        return res.status(400).json({
          success: false,
          error: 'Invalid start time format. Use HH:MM format'
        });
      }
      if (updateData.endTime && !timePattern.test(updateData.endTime)) {
        console.log('Invalid end time validation failed:', updateData.endTime);
        return res.status(400).json({
          success: false,
          error: 'Invalid end time format. Use HH:MM format'
        });
      }
    }
    
    // Time validation for updated times
    if (updateData.startTime && updateData.endTime) {
      const editTimeValidation = validateTimeRange(updateData.startTime, updateData.endTime);
      if (!editTimeValidation.valid) {
        return res.status(400).json({
          success: false,
          error: editTimeValidation.error
        });
      }
    }
    
    const updatedSlot = await api.updateTimetableSlot(slotId, updateData);
    
    if (!updatedSlot) {
      console.log('Slot not found:', slotId);
      return res.status(404).json({
        success: false,
        error: 'Slot not found'
      });
    }
    
    console.log('Slot updated successfully:', updatedSlot._id);
    res.json({
      success: true,
      data: updatedSlot,
      message: 'Slot updated successfully'
    });
  } catch (error) {
    console.error('Error updating slot:', error);
    console.error('Error details:', error.message, error.stack);
    res.status(400).json({
      success: false,
      error: error.message || 'Error updating slot'
    });
  }
});

// API endpoint to delete a timetable slot
router.delete('/api/slots/:id', async function (req, res) {
  try {
    const slotId = req.params.id;
    
    console.log('Deleting slot:', slotId);
    
    const deletedSlot = await api.deleteTimetableSlot(slotId);
    
    if (!deletedSlot) {
      return res.status(404).json({
        success: false,
        error: 'Slot not found'
      });
    }
    
    res.json({
      success: true,
      data: deletedSlot,
      message: 'Slot deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting slot:', error);
    res.status(400).json({
      success: false,
      error: error.message || 'Error deleting slot'
    });
  }
});

// API endpoint to check for slot clashes
router.post('/api/check-slot-clash', async function (req, res) {
  try {
    const { date, startTime, endTime, location, excludeSlotId } = req.body;
    
    console.log('Checking slot clash:', { date, startTime, endTime, location, excludeSlotId });
    
    // Validate required fields
    if (!date || !startTime || !endTime || !location) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: date, startTime, endTime, location'
      });
    }
    
    // Validate time range (9 AM to 8 PM)
    const timeValidation = validateTimeRange(startTime, endTime);
    if (!timeValidation.valid) {
      return res.status(400).json({
        success: false,
        error: timeValidation.error
      });
    }
    
    const clashResult = await api.checkSlotClash(new Date(date), startTime, endTime, location, excludeSlotId);
    
    res.json({
      success: true,
      data: clashResult
    });
  } catch (error) {
    console.error('Error checking slot clash:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Error checking slot clash'
    });
  }
});

// Class Replacement API Endpoints

// API endpoint to cancel a class and create replacement request
router.post('/api/cancel-class', isLoggedIn, async function (req, res) {
  console.log('=== CANCEL CLASS API DEBUG ===');
  console.log('User authenticated:', req.isAuthenticated());
  console.log('User ID:', req.user ? req.user._id : 'undefined');
  console.log('User who:', req.user ? req.user.who : 'undefined');
  console.log('User name:', req.user ? req.user.name : 'undefined');
  console.log('Request body:', req.body);
  
  try {
    // Check if user is a teacher (who = "0")
    if (!roleUtils.hasLecturerAccess(req.user)) {
      console.log('Access denied - user is not a teacher');
      return res.status(403).json({
        success: false,
        error: 'Only teachers can cancel classes'
      });
    }
    
    const { slotId, newDate, newStartTime, newEndTime, newLocation, reason } = req.body;
    
    // Validate required fields
    if (!slotId || !newDate || !newStartTime || !newEndTime || !newLocation || !reason) {
      console.log('Validation failed - missing required fields');
      return res.status(400).json({
        success: false,
        error: 'All fields are required'
      });
    }

    // Validate time range (9 AM to 8 PM) for replacement times
    const cancelTimeValidation = validateTimeRange(newStartTime, newEndTime);
    if (!cancelTimeValidation.valid) {
      console.log('Time validation failed:', cancelTimeValidation.error);
      return res.status(400).json({
        success: false,
        error: cancelTimeValidation.error
      });
    }
    
    // Get the original slot information
    console.log('Fetching slot information for slotId:', slotId);
    const originalSlot = await api.getTimetableSlotBySlotId(slotId);
    
    if (!originalSlot) {
      console.log('Original slot not found for slotId:', slotId);
      return res.status(404).json({
        success: false,
        error: 'Original class slot not found'
      });
    }
    
    console.log('Original slot found:', {
      subject: originalSlot.subject,
      date: originalSlot.date,
      startTime: originalSlot.startTime,
      endTime: originalSlot.endTime,
      location: originalSlot.location
    });
    
    // Create replacement request
    const replacementRequest = new classReplacementModel({
      requestedBy: req.user._id,
      requestedByName: req.user.name,
      
      // Original class information
      originalSlotId: slotId,
      originalDate: originalSlot.date,
      originalStartTime: originalSlot.startTime,
      originalEndTime: originalSlot.endTime,
      originalLocation: originalSlot.location,
      subject: originalSlot.subject,
      
      // New class information
      newDate: new Date(newDate),
      newStartTime: newStartTime,
      newEndTime: newEndTime,
      newLocation: newLocation,
      reason: reason,
      
      status: 'pending'
    });
    
    console.log('Saving replacement request...');
    const savedRequest = await replacementRequest.save();
    console.log('Replacement request saved with ID:', savedRequest._id);
    
    res.json({
      success: true,
      data: savedRequest,
      requestId: savedRequest._id, // Frontend expects this field
      message: 'Class replacement request submitted successfully'
    });
    
  } catch (error) {
    console.error('Error creating replacement request:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error while processing request'
    });
  }
});

// API endpoint to get own replacement requests
router.get('/api/own-requests', isLoggedIn, async function (req, res) {
  console.log('=== OWN REQUESTS API DEBUG ===');
  console.log('User authenticated:', req.isAuthenticated());
  console.log('User ID:', req.user ? req.user._id : 'undefined');
  
  try {
    // Check if user is a teacher (who = "0")
    if (!roleUtils.hasLecturerAccess(req.user)) {
      return res.status(403).json({
        success: false,
        error: 'Only teachers can access this endpoint'
      });
    }
    
    console.log('Fetching replacement requests for user:', req.user._id);
    const requests = await classReplacementModel.find({ requestedBy: req.user._id })
      .populate('reviewedBy', 'name')
      .sort({ createdAt: -1 });
    
    console.log('Found', requests.length, 'requests for user');
    
    res.json({
      success: true,
      data: requests
    });
    
  } catch (error) {
    console.error('Error fetching own requests:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error while fetching requests'
    });
  }
});

// API endpoint to get all replacement requests (for approval)
router.get('/api/replacement-requests', isLoggedIn, async function (req, res) {
  console.log('=== ALL REPLACEMENT REQUESTS API DEBUG ===');
  console.log('User authenticated:', req.isAuthenticated());
  console.log('User ID:', req.user ? req.user._id : 'undefined');
  
  try {
    // Check if user is a teacher (who = "0")
    if (!roleUtils.hasLecturerAccess(req.user)) {
      return res.status(403).json({
        success: false,
        error: 'Only teachers can access this endpoint'
      });
    }
    
    console.log('Fetching all replacement requests...');
    const requests = await classReplacementModel.find({})
      .populate('requestedBy', 'name')
      .populate('reviewedBy', 'name')
      .sort({ createdAt: -1 });
    
    console.log('Found', requests.length, 'total requests');
    
    res.json({
      success: true,
      data: requests
    });
    
  } catch (error) {
    console.error('Error fetching replacement requests:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error while fetching requests'
    });
  }
});

// API endpoint to review (approve/reject) replacement request
router.post('/api/review-replacement/:requestId', isLoggedIn, async function (req, res) {
  console.log('=== REVIEW REPLACEMENT API DEBUG ===');
  console.log('User authenticated:', req.isAuthenticated());
  console.log('User ID:', req.user ? req.user._id : 'undefined');
  console.log('Request ID:', req.params.requestId);
  console.log('Request body:', req.body);
  
  try {
    // Check if user is a teacher (who = "0")
    if (!roleUtils.hasLecturerAccess(req.user)) {
      return res.status(403).json({
        success: false,
        error: 'Only teachers can review replacement requests'
      });
    }
    
    const { requestId } = req.params;
    const { action, comments } = req.body;
    
    // Validate action
    if (!action || !['approve', 'reject'].includes(action)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid action. Must be "approve" or "reject"'
      });
    }
    
    console.log('Finding replacement request with ID:', requestId);
    const request = await classReplacementModel.findById(requestId);
    
    if (!request) {
      console.log('Replacement request not found');
      return res.status(404).json({
        success: false,
        error: 'Replacement request not found'
      });
    }
    
    if (request.status !== 'pending') {
      console.log('Request already reviewed, current status:', request.status);
      return res.status(400).json({
        success: false,
        error: 'This request has already been reviewed'
      });
    }
    
    // If rejecting, just update the status
    if (action === 'reject') {
      request.status = 'rejected';
      request.reviewedBy = req.user._id;
      request.reviewedByName = req.user.name || req.user.username;
      request.reviewDate = new Date();
      if (comments) {
        request.reviewComments = comments;
      }
      
      console.log('Rejecting request');
      const updatedRequest = await request.save();
      
      return res.json({
        success: true,
        data: updatedRequest,
        message: 'Request rejected successfully'
      });
    }
    
    // For approval, check for slot clashes first
    if (action === 'approve') {
      console.log('Checking for slot clashes before approval...');
      
      // Check if the new slot will clash with existing slots
      const clashResult = await api.checkSlotClash(
        request.newDate,
        request.newStartTime,
        request.newEndTime,
        request.newLocation,
        null // Don't exclude any slots during clash check
      );
      
      if (clashResult.hasClash) {
        console.log('Slot clash detected:', clashResult.message);
        return res.status(409).json({
          success: false,
          error: 'Cannot approve request due to slot clash',
          clashDetails: clashResult.message,
          suggestion: 'Please reject this request and ask the teacher to choose a different time or location.'
        });
      }
      
      console.log('No slot clashes detected, proceeding with approval...');
      
      // Find the original slot using the originalSlotId
      const originalSlot = await api.getTimetableSlotBySlotId(request.originalSlotId);
      
      if (!originalSlot) {
        console.log('Original slot not found:', request.originalSlotId);
        return res.status(404).json({
          success: false,
          error: 'Original slot not found. Cannot process replacement.'
        });
      }
      
      console.log('Original slot found:', originalSlot.slotId);
      
      // Calculate which week the new slot should be in
      // Get the timetable information from the original slot
      const timetableId = originalSlot.timetableId;
      const timetable = await api.getTimetableById(timetableId);
      
      if (!timetable) {
        console.log('Timetable not found for original slot');
        return res.status(404).json({
          success: false,
          error: 'Timetable not found. Cannot process replacement.'
        });
      }
      
      // Calculate the week number for the new date
      const newWeekNumber = await calculateWeekNumber(request.newDate, timetable);
      console.log('Calculated week number for new slot:', newWeekNumber);
      
      // Create the new slot data
      const newSlotData = {
        subject: originalSlot.subject,
        startTime: request.newStartTime,
        endTime: request.newEndTime,
        location: request.newLocation,
        teacherName: originalSlot.teacherName || '',
        type: originalSlot.type || 'Lecture',
        date: request.newDate,
        teacherId: originalSlot.teacherId,
        classId: originalSlot.classId,
        isRecurring: false // Replacement slots are typically not recurring
      };
      
      // Delete the original slot (soft delete by setting isActive = false)
      console.log('Deleting original slot...');
      await api.deleteTimetableSlot(originalSlot._id);
      
      // Create the new slot
      console.log('Creating new slot...');
      const newSlot = await api.addSlotToWeek(timetableId, newWeekNumber, newSlotData);
      
      // Update the replacement request status
      request.status = 'approved';
      request.reviewedBy = req.user._id;
      request.reviewedByName = req.user.name || req.user.username;
      request.reviewDate = new Date();
      if (comments) {
        request.reviewComments = comments;
      }
      
      console.log('Saving approved request...');
      const updatedRequest = await request.save();
      
      console.log('Request approved successfully');
      return res.json({
        success: true,
        data: updatedRequest,
        message: 'Request approved successfully. Original slot deleted and new slot created.',
        originalSlotDeleted: originalSlot._id,
        newSlotCreated: newSlot._id
      });
    }
    
  } catch (error) {
    console.error('Error reviewing replacement request:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error while reviewing request: ' + error.message
    });
  }
});

// Helper function to calculate week number based on date and timetable
async function calculateWeekNumber(targetDate, timetable) {
  try {
    console.log('Calculating week number for target date:', targetDate);
    console.log('Timetable ID:', timetable._id);
    
    // Find any slot from Week 1 to get the actual Week 1 date
    const TimetableSlot = require('../models/timetableNew').TimetableSlot;
    let week1Slot = await TimetableSlot.findOne({ 
      timetableId: timetable._id, 
      weekNumber: 1, 
      isActive: true 
    }).sort({ date: 1 }); // Get the earliest slot from Week 1
    
    let week1StartDate;
    
    if (week1Slot) {
      // Use the actual Week 1 slot date to calculate the Monday of that week
      const week1Date = new Date(week1Slot.date);
      const dayOfWeek = week1Date.getDay(); // 0 = Sunday, 1 = Monday, etc.
      
      // Calculate how many days to subtract to get to Monday (1)
      const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      
      week1StartDate = new Date(week1Date);
      week1StartDate.setDate(week1Date.getDate() - daysToMonday);
      
      console.log('Found Week 1 slot date:', week1Date.toDateString());
      console.log('Calculated Week 1 Monday:', week1StartDate.toDateString());
    } else {
      console.log('No Week 1 slots found, trying Week 2...');
      
      // Try to find Week 2 slots and calculate backwards
      const week2Slot = await TimetableSlot.findOne({ 
        timetableId: timetable._id, 
        weekNumber: 2, 
        isActive: true 
      }).sort({ date: 1 });
      
      if (week2Slot) {
        console.log('Found Week 2 slot, checking year compatibility...');
        const week2Date = new Date(week2Slot.date);
        const targetYear = new Date(targetDate).getFullYear();
        const slotYear = week2Date.getFullYear();
        
        console.log('Week 2 slot year:', slotYear);
        console.log('Target date year:', targetYear);
        
        // KEY FIX: Check if years are different
        if (targetYear !== slotYear) {
          console.log('Different years detected! Using year-specific fallback instead of backward calculation.');
          
          if (targetYear >= 2025) {
            week1StartDate = new Date('2025-07-14'); // July 14, 2025 (Monday)
            console.log('Using 2025 academic year fallback Monday:', week1StartDate.toDateString());
          } else {
            week1StartDate = new Date('2024-09-16');
            console.log('Using 2024 academic year fallback Monday:', week1StartDate.toDateString());
          }
        } else {
          // Same year, safe to calculate backwards
          console.log('Same year, calculating Week 1 backwards...');
          const dayOfWeek = week2Date.getDay();
          const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
          
          // Calculate Week 2 Monday
          const week2Monday = new Date(week2Date);
          week2Monday.setDate(week2Date.getDate() - daysToMonday);
          
          // Week 1 Monday is 7 days before Week 2 Monday
          week1StartDate = new Date(week2Monday);
          week1StartDate.setDate(week2Monday.getDate() - 7);
          
          console.log('Week 2 slot date:', week2Date.toDateString());
          console.log('Week 2 Monday:', week2Monday.toDateString());
          console.log('Calculated Week 1 Monday (backwards):', week1StartDate.toDateString());
        }
      } else {
        console.log('No Week 2 slots found either, using 2025 fallback...');
        
        // For 2025 dates, use July 14, 2025 as Week 1 Monday
        const targetYear = new Date(targetDate).getFullYear();
        if (targetYear >= 2025) {
          week1StartDate = new Date('2025-07-14'); // July 14, 2025 (Monday)
          console.log('Using 2025 academic year fallback Monday:', week1StartDate.toDateString());
        } else {
          // For older dates, use the old fallback
          week1StartDate = new Date('2024-09-16');
          console.log('Using 2024 academic year fallback Monday:', week1StartDate.toDateString());
        }
      }
    }
    
    // Calculate the difference in days from Week 1 Monday
    const targetDateObj = new Date(targetDate);
    const timeDiff = targetDateObj.getTime() - week1StartDate.getTime();
    const dayDiff = Math.floor(timeDiff / (1000 * 60 * 60 * 24));
    
    // Calculate week number (1-based)
    const weekNumber = Math.floor(dayDiff / 7) + 1;
    
    console.log('Target date:', targetDateObj.toDateString());
    console.log('Week 1 Monday:', week1StartDate.toDateString());
    console.log('Day difference:', dayDiff);
    console.log('Calculated week number:', weekNumber);
    
    // Ensure week number is within valid range (1-14)
    const finalWeek = Math.max(1, Math.min(weekNumber, 14));
    console.log('Final week number (clamped 1-14):', finalWeek);
    
    return finalWeek;
  } catch (error) {
    console.error('Error calculating week number:', error);
    return 1; // Default to week 1 if calculation fails
  }
}




// Get dashboard
router.get('/dashboard', isLoggedIn, requireLecturerAccess, function (req, res, next) {
  console.log('=== DASHBOARD ACCESS DEBUG ===');
  console.log('User:', req.user ? req.user.name : 'Not logged in');
  console.log('User who:', req.user ? req.user.who : 'undefined');
  console.log('User role:', req.user ? roleUtils.getRoleDisplayName(req.user) : 'undefined');
  console.log('hasLecturerAccess:', req.user ? roleUtils.hasLecturerAccess(req.user) : 'undefined');
  
  calc(req.user.id)
  console.log('User has lecturer access, proceeding to teacher dashboard');

  calc(req.user.id);
  var obj = api.forTeacherClasses(req.user._id)
    
    obj.then(classes => {
      console.log(`Found ${classes.length} classes for user ${req.user.name}`);
      //console.log(classes)
      
      // Calculate correct statistics for this teacher
      var correctTotalClasses = classes.length;
      
      // Calculate unique students across all this teacher's classes
      var allStudents = new Set();
      classes.forEach(classData => {
        classData.studentDetails.forEach(student => {
          if (student._id) {
            allStudents.add(student._id.toString());
          }
        });
      });
      var correctTotalStudents = allStudents.size;
      
      var totalC = 0
      var totalP = 0;
      var totalLectures = 0;
      
      // Calculate total lectures across all classes
      for (i = 0; i < classes.length; i++) {
        totalLectures += classes[i].totLec
      }
      
      // Calculate overall attendance using Method 2 (total present / total lectures)
      var totalPresentAllClasses = 0;
      var totalLecturesAllClasses = 0;
      
      classes.forEach(classData => {
        classData.studentDetails.forEach(student => {
          totalPresentAllClasses += parseInt(student.counts);
          totalLecturesAllClasses += classData.totLec;
        });
      });
      
      if (totalLecturesAllClasses === 0) {
        var avgPercent = 0
      }
      else {
        var avgPercent = ((totalPresentAllClasses / totalLecturesAllClasses) * 100).toFixed(2).toString()
      }

      totClassAttStats = []
      for (i = 0; i < classes.length; i++) {
        var obj = { className: classes[i].name, classAttPer: classes[i].totalPercent.toString(), classAttLec: classes[i].totLec }
        totClassAttStats.push(obj)
      }
      //console.log(totClassAttStats)

      topAttPerStuPerClass = []
      for (i = 0; i < classes.length; i++) {
        min = 0
        for (j = 0; j < classes[i].studentDetails.length; j++) {
          var a = classes[i].studentDetails[j]
          var b = classes[i].studentDetails[min]
          if (parseFloat(a.percent) < parseFloat(b.percent)) {
            min = j
          }
        }
        var b = classes[i].studentDetails[min]
        if (b) {
          // Include all students, even those with 0% attendance - they need attention too!
          topAttPerStuPerClass.push({ className: classes[i].name, studentName: b.name, studentCounts: b.counts, classCounts: classes[i].totLec, studentPercent: b.percent.toString() })
        }
      }
      
      // Sort by attendance percentage (lowest first) for the dashboard
      topAttPerStuPerClass.sort(api.dynamicSort("studentPercent"));

      // Get all records from all classes taught by this teacher (instead of filtering by teacher's user ID)
      var classIds = classes.map(classData => classData._id);
      console.log('DEBUG: Teacher\'s class IDs:', classIds);
      
      // Create a mapping of class ID to enrolled student count
      var classEnrollmentMap = {};
      classes.forEach(classData => {
        classEnrollmentMap[classData._id] = classData.studentDetails.length;
      });
      console.log('DEBUG: Class enrollment mapping:', classEnrollmentMap);

      recordModel.find({ 'data.Class': { $in: classIds } }).then(lectures => {
        console.log('DEBUG: Total lectures found from all teacher\'s classes =', lectures.length);
        
        var monthly_attendance_data = {} // For line chart: monthly attendance percentages
        var weekly_attendance_data = {} // For bar chart: weekly patterns
        var monthly_lecture_counts = {} // To calculate percentages

        for (lecture of lectures) {
          // Get date information
          var time_string = lecture._doc.AttendanceRecord;
          var date;
          
          // Parse date from different formats
          if (!time_string || time_string === null || time_string === undefined) {
            date = new Date(); // Default to current date
          } else if (typeof time_string === 'string') {
            if (time_string.includes('/')) {
              // DD/MM/YYYY format
              var dateParts = time_string.split('/');
              if (dateParts.length >= 3) {
                var day = parseInt(dateParts[0]);
                var month = parseInt(dateParts[1]) - 1; // Month is 0-indexed
                var year = parseInt(dateParts[2].split(' ')[0]);
                date = new Date(year, month, day);
              } else {
                date = new Date(time_string);
              }
            } else {
              date = new Date(time_string);
            }
          } else {
            date = new Date();
          }
          
          // Get month-year for line chart
          var year_month = date.getFullYear() + ": " + date.toLocaleString('default', { month: 'short' });
          
          // Get day of week for bar chart
          var dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          var dayOfWeek = dayNames[date.getDay()];
          
          // Count total lectures per month
          monthly_lecture_counts[year_month] = monthly_lecture_counts[year_month] || 0;
          monthly_lecture_counts[year_month]++;
          
          // Calculate attendance percentage using actual enrolled students
          var studentsPresent = lecture._doc.data.Name.length;
          var classId = lecture._doc.data.Class;
          var totalEnrolledStudents = classEnrollmentMap[classId] || 1; // Use actual enrollment, fallback to 1
          
          // Calculate proper attendance percentage: (present students / enrolled students) * 100
          var attendancePercentage = (studentsPresent / totalEnrolledStudents) * 100;
          
          console.log(`DEBUG: Lecture - Class: ${classId}, Present: ${studentsPresent}, Enrolled: ${totalEnrolledStudents}, Attendance: ${attendancePercentage.toFixed(1)}%`);
          
          // Accumulate monthly attendance data
          if (!monthly_attendance_data[year_month]) {
            monthly_attendance_data[year_month] = { total: 0, count: 0 };
          }
          monthly_attendance_data[year_month].total += attendancePercentage;
          monthly_attendance_data[year_month].count++;
          
          // Accumulate weekly attendance data
          if (!weekly_attendance_data[dayOfWeek]) {
            weekly_attendance_data[dayOfWeek] = { total: 0, count: 0 };
          }
          weekly_attendance_data[dayOfWeek].total += attendancePercentage;
          weekly_attendance_data[dayOfWeek].count++;
        }
        
        console.log('DEBUG: Monthly attendance data (corrected):', monthly_attendance_data);
        console.log('DEBUG: Weekly attendance data (corrected):', weekly_attendance_data);
        
        // Calculate average monthly attendance percentages
        var line_data_as_object = {};
        for (var month in monthly_attendance_data) {
          var avgAttendance = monthly_attendance_data[month].total / monthly_attendance_data[month].count;
          line_data_as_object[month] = Math.round(avgAttendance * 10) / 10; // Round to 1 decimal place
        }
        
        // Calculate average weekly attendance percentages
        var bar_data_as_object = {};
        for (var day in weekly_attendance_data) {
          var avgAttendance = weekly_attendance_data[day].total / weekly_attendance_data[day].count;
          bar_data_as_object[day] = Math.round(avgAttendance * 10) / 10; // Round to 1 decimal place
        }
        
        console.log('DEBUG: CORRECTED Final line_data_as_object (monthly %):', line_data_as_object);
        console.log('DEBUG: CORRECTED Final bar_data_as_object (weekly %):', bar_data_as_object);
        
        // Sort weekly data by day order
        var dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        var sortedWeeklyData = {};
        dayOrder.forEach(day => {
          if (bar_data_as_object[day] !== undefined) {
            sortedWeeklyData[day] = bar_data_as_object[day];
          }
        });
        bar_data_as_object = sortedWeeklyData;
        // converting object to arrays for line graph
        var line_x = Object.keys(line_data_as_object)
        var line_y = Object.values(line_data_as_object)
        // converting object to arrays for bar graph
        var bar_x = Object.keys(bar_data_as_object)
        var bar_y = Object.values(bar_data_as_object)
        
        // Only provide default data if absolutely no lectures found
        if (line_x.length === 0) {
          line_x = ["No Data"];
          line_y = [0];
        }
        
        if (bar_x.length === 0) {
          bar_x = ["No Data"];
          bar_y = [0];
        }
        
        // show maximum last 8 months of data for line graph
        line_x = line_x.slice(-8);
        line_y = line_y.slice(-8);
        // show maximum last 8 months of data for bar graph
        bar_x = bar_x.slice(-8);
        bar_y = bar_y.slice(-8);
        res.render('dashboard/teacher-dashboard', {
          user: req.user,
          classrooms: classes,
          totClass: correctTotalClasses,
          totStu: correctTotalStudents,
          totLec: totalLectures,
          avgPercent: avgPercent,
          topAttPerStuPerClass: topAttPerStuPerClass,
          totClassAttStats: totClassAttStats,
          line_x: JSON.stringify(line_x),
          line_y: line_y,
          bar_x: JSON.stringify(bar_x),
          bar_y: bar_y,
        });

      })
    }).catch(error => {
      console.error('Error in teacher dashboard - api.forTeacherClasses:', error);
      res.status(500).render('error', { 
        message: 'Error loading teacher dashboard',
        error: error
      });
    });
});

// Student lecture history route - shows all lectures with attendance status for a specific class
router.get('/lecture-history/:classId', isLoggedIn, requireStudentAccess, async function (req, res, next) {
  try {

    const studentId = req.user._id;
    const studentName = req.user.name;
    const studentRollNo = req.user.rollnumber;
    const classId = req.params.classId;

    // Get the specific class information
    const classInfo = await classModel.findById(classId);
    
    if (!classInfo) {
      return res.render('user/lecture-history', { 
        lectures: [], 
        error: "Class not found." 
      });
    }

    // Check if student is enrolled in this class
    if (!classInfo.students.includes(studentId)) {
      return res.render('user/lecture-history', { 
        lectures: [], 
        error: "You are not enrolled in this class." 
      });
    }

    // Get all attendance records for this specific class
    const attendanceRecords = await recordModel.find({
      'data.Class': classId
    }); // Remove sorting here - we'll sort after processing

    // Process each record to determine attendance status
    const lectureHistory = [];
    
    for (const record of attendanceRecords) {
      // Skip records without data
      if (!record.data) continue;
      
      // Check if student was present (by name or roll number)
      const isPresentByName = record.data.Name && record.data.Name.includes(studentName);
      const isPresentByRoll = record.data.RollNo && record.data.RollNo.includes(parseInt(studentRollNo));
      const isPresent = isPresentByName || isPresentByRoll;

      // Get attendance status and time
      let detectedTime = "-";
      let attendanceStatus = "Absent";
      
      if (isPresent) {
        // Find the student's index in the Name array
        const nameIndex = record.data.Name.indexOf(studentName);
        const rollIndex = record.data.RollNo ? record.data.RollNo.indexOf(parseInt(studentRollNo)) : -1;
        
        // Use whichever index we found
        const studentIndex = nameIndex !== -1 ? nameIndex : rollIndex;
        
        if (studentIndex !== -1) {
          // Get the status (Present, On Leave, etc.)
          if (record.data.Status && record.data.Status[studentIndex]) {
            attendanceStatus = record.data.Status[studentIndex];
          } else {
            attendanceStatus = "Present"; // Default for legacy records
          }
          
          // Get the time
          if (record.data.Time && record.data.Time[studentIndex]) {
            detectedTime = record.data.Time[studentIndex];
          }
        }
      }

      // Format the date consistently with improved parsing
      let formattedDate;
      let parsedDateObj = null; // Store the parsed date for sorting
      try {
        const dateStr = record.AttendanceRecord;
        let dateObj;
        
        // Check if it's already in the new format (contains AM/PM and day name)
        if (dateStr.includes('AM') || dateStr.includes('PM')) {
          // Already formatted - extract date and time for sorting
          formattedDate = dateStr;
          try {
            // Extract date and time from formatted string: "06/08/2025 (Wed) 11:56:10 AM"
            const fullMatch = dateStr.match(/(\d{2})\/(\d{2})\/(\d{4}) \(\w+\) (\d{1,2}):(\d{2}):(\d{2}) (AM|PM)/);
            if (fullMatch) {
              const [, day, month, year, hour, minute, second, ampm] = fullMatch;
              let hour24 = parseInt(hour);
              if (ampm === 'PM' && hour24 !== 12) hour24 += 12;
              if (ampm === 'AM' && hour24 === 12) hour24 = 0;
              
              parsedDateObj = new Date(parseInt(year), parseInt(month) - 1, parseInt(day), hour24, parseInt(minute), parseInt(second));
            }
          } catch (e) {
            parsedDateObj = new Date(0);
          }
        } else {
          // Parse old format dates more carefully
          // Could be: "31/07/2025", "Sun Jul 13 2025", or other formats
          
          if (dateStr.includes('/')) {
            // Handle DD/MM/YYYY or MM/DD/YYYY format
            const parts = dateStr.split('/');
            if (parts.length === 3) {
              const day = parseInt(parts[0]);
              const month = parseInt(parts[1]);
              const year = parseInt(parts[2]);
              
              // If day > 12, it's definitely DD/MM/YYYY format
              // If month > 12, it's definitely MM/DD/YYYY format  
              if (day > 12) {
                // DD/MM/YYYY format
                dateObj = new Date(year, month - 1, day);
              } else if (month > 12) {
                // MM/DD/YYYY format
                dateObj = new Date(year, day - 1, month);
              } else {
                // Ambiguous case - assume DD/MM/YYYY for consistency
                dateObj = new Date(year, month - 1, day);
              }
            } else {
              // Fallback to JavaScript parsing
              dateObj = new Date(dateStr);
            }
          } else {
            // Handle other formats like "Sun Jul 13 2025"
            dateObj = new Date(dateStr);
          }
          
          if (isNaN(dateObj.getTime())) {
            // If parsing failed, use as-is
            formattedDate = dateStr;
            parsedDateObj = new Date(0); // Fallback date for sorting
          } else {
            parsedDateObj = dateObj; // Store parsed date for sorting
            // Format as dd/mm/yyyy (Day) hh:mm:ss AM/PM
            const day = dateObj.getDate().toString().padStart(2, '0');
            const month = (dateObj.getMonth() + 1).toString().padStart(2, '0');
            const year = dateObj.getFullYear();
            const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' }); // 3-letter day
            
            const hours = dateObj.getHours();
            const minutes = dateObj.getMinutes().toString().padStart(2, '0');
            const seconds = dateObj.getSeconds().toString().padStart(2, '0');
            const ampm = hours >= 12 ? 'PM' : 'AM';
            const hours12 = hours % 12 || 12;
            const timeStr = `${hours12}:${minutes}:${seconds} ${ampm}`;
            
            formattedDate = `${day}/${month}/${year} (${dayName}) ${timeStr}`;
          }
        }
      } catch (error) {
        // If any error in parsing, use original
        formattedDate = record.AttendanceRecord;
        parsedDateObj = new Date(0); // Fallback date for sorting
      }
      
      // Format detected time consistently
      let formattedDetectedTime = detectedTime;
      if (detectedTime !== '-' && detectedTime !== 'On Leave') {
        try {
          // Check if it's already in the new format (contains AM/PM)
          if (!detectedTime.includes('AM') && !detectedTime.includes('PM')) {
            const timeObj = new Date(`2000-01-01 ${detectedTime}`);
            if (!isNaN(timeObj.getTime())) {
              const hours = timeObj.getHours();
              const minutes = timeObj.getMinutes().toString().padStart(2, '0');
              const seconds = timeObj.getSeconds().toString().padStart(2, '0');
              const ampm = hours >= 12 ? 'PM' : 'AM';
              const hours12 = hours % 12 || 12;
              formattedDetectedTime = `${hours12}:${minutes}:${seconds} ${ampm}`;
            }
          }
        } catch (error) {
          // Keep original if parsing fails
        }
      }
      
      lectureHistory.push({
        date: formattedDate,
        className: classInfo.name,
        classCode: classInfo.classCode,
        status: attendanceStatus,
        detectedTime: formattedDetectedTime,
        recordId: record._id,
        originalRecord: record.AttendanceRecord, // Keep original for sorting
        parsedDate: parsedDateObj || new Date(0) // Parsed date object for sorting
      });
    }

    // Sort lecture history by parsed date (newest first)
    lectureHistory.sort((a, b) => {
      const dateA = a.parsedDate || new Date(0);
      const dateB = b.parsedDate || new Date(0);
      return dateB.getTime() - dateA.getTime(); // Descending order (newest first)
    });

    // Calculate attendance statistics
    const totalLectures = lectureHistory.length;
    const presentCount = lectureHistory.filter(lecture => 
      lecture.status === "Present" || lecture.status === "On Leave"
    ).length;
    const absentCount = totalLectures - presentCount;
    const attendancePercentage = totalLectures > 0 ? ((presentCount / totalLectures) * 100).toFixed(2) : 0;

    res.render('user/lecture-history', {
      lectures: lectureHistory,
      totalLectures: totalLectures,
      presentCount: presentCount,
      absentCount: absentCount,
      attendancePercentage: attendancePercentage,
      studentName: studentName,
      className: classInfo.name,
      classCode: classInfo.classCode,
      classId: classId
    });

  } catch (error) {
    console.error('Error fetching lecture history:', error);
    res.render('user/lecture-history', { 
      lectures: [], 
      error: "An error occurred while fetching lecture history." 
    });
  }
});

// Filter routes for absentees, attendance, and student management
router.get('/absentFilter', isLoggedIn, requireLecturerAccess, function (req, res, next) {
  const selectedDate = req.query.date;
  const filterClass = req.query.filter;
  
  if (!selectedDate) {
    // Just show the form without results
    res.render('user/absentFilter', { 
      showResults: false,
      classes: []
    });
  } else {
    // Process the date and show results
    console.log('Debug - Original date input:', selectedDate);
    
    var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    
    // Parse the date - detect if it's DD/MM/YYYY or MM/DD/YYYY
    var dateParts = selectedDate.split('/');
    var day, month, year;
    
    if (dateParts.length === 3) {
      var part1 = parseInt(dateParts[0]);
      var part2 = parseInt(dateParts[1]);
      year = dateParts[2];
      
      // Detect format based on which part could be a valid month
      if (part1 > 12) {
        // First part > 12, must be DD/MM/YYYY
        day = String(part1).padStart(2, '0');
        month = String(part2).padStart(2, '0');
        console.log('Debug - Detected DD/MM/YYYY format');
      } else if (part2 > 12) {
        // Second part > 12, must be MM/DD/YYYY  
        day = String(part2).padStart(2, '0');
        month = String(part1).padStart(2, '0');
        console.log('Debug - Detected MM/DD/YYYY format');
      } else {
        // Both parts <= 12, ambiguous case
        // Check if first part looks like current month (likely MM/DD/YYYY from browser)
        var currentMonth = new Date().getMonth() + 1;
        if (part1 === currentMonth || part1 === 8) { // August is month 8
          // Treat as MM/DD/YYYY (browser default)
          day = String(part2).padStart(2, '0');
          month = String(part1).padStart(2, '0');
          console.log('Debug - Assuming MM/DD/YYYY format (browser default)');
        } else {
          // Default to DD/MM/YYYY
          day = String(part1).padStart(2, '0');
          month = String(part2).padStart(2, '0');
          console.log('Debug - Defaulting to DD/MM/YYYY format');
        }
      }
    } else {
      // Fallback for invalid format
      day = dateParts[0];
      month = dateParts[1];
      year = dateParts[2];
    }
    
    console.log('Debug - Parsed parts - Day:', day, 'Month:', month, 'Year:', year);
    
    // Create date object explicitly (Month is 0-indexed in JavaScript)
    var d = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    var dayName = days[d.getDay()];

    var months = { "01": 'Jan', "02": 'Feb', "03": 'Mar', "04": 'Apr', "05": 'May', "06": 'Jun', "07": 'Jul', "08": 'Aug', "09": 'Sep', "10": 'Oct', "11": 'Nov', "12": 'Dec' }
    var monthname = months[month]

    // Remove leading zero from day if present
    var dateNumber = parseInt(day).toString();

    // For API query (keep the old format for database search)
    var query = dayName + " " + monthname + " " + dateNumber
    req.session.absentQuery = query
    
    // For display to user (new format: DD/MM/YYYY (Day))
    var displayDate = day + "/" + month + "/" + year + " (" + dayName + ")"
    
    console.log('Debug - Constructed query:', query);
    console.log('Debug - Display date:', displayDate);
    console.log('Debug - Date object created:', d.toDateString());
    
    var ob = api.compare(query)
    ob.then(absentees => {
      console.log('Debug - Absentees found:', absentees.length);
      
      absentees.sort(api.dynamicSort("rollnumber"));
      
      // Apply class filter if specified
      if (filterClass && filterClass !== 'all') {
        absentees = absentees.filter(absentee => absentee.class === filterClass);
      }
      
      var classes = []
      var allAbsentees = absentees; // Keep unfiltered for class list
      
      // Get all classes for filter dropdown (from original unfiltered data)
      var ob2 = api.compare(query);
      ob2.then(allAbsenteesForClasses => {
        for (var absentee of allAbsenteesForClasses) {
          if (classes.filter(e => e.name === absentee.class).length == 0) {
            classes.push({ name: absentee.class })
          }
        }
        
        res.render('user/absentFilter', { 
          showResults: true,
          absent: absentees, 
          classes: classes,
          selectedDate: selectedDate,
          queryDate: displayDate,
          filterActive: filterClass && filterClass !== 'all',
          activeClassname: filterClass
        });
      });
    }).catch(error => {
      console.error('Error fetching absentees:', error);
      res.render('user/absentFilter', { 
        showResults: false,
        message: "Error fetching absentee data for the selected date",
        classes: []
      });
    });
  }
});

router.post('/absentFilter', isLoggedIn, function (req, res, next) {
  var reqDate = req.body.date
  var message = ""

  if (reqDate == "Date") {
    message = "Please select a date"
    res.render('user/absentFilter', { 
      message: message, 
      showResults: false,
      classes: []
    });
  } else {
    // Redirect to GET with date parameter
    res.redirect('/user/absentFilter?date=' + encodeURIComponent(reqDate));
  }
});

router.get('/absentees/filter/:name', isLoggedIn, requireLecturerAccess, function (req, res, next) {
  var query = String(req.session.absentQuery)
  var ob = api.compare(query)
  var className = req.params.name
  req.session.absenteeClassFilter = className
  var classes = []
  ob.then(absentees => {
    absentees.sort(api.dynamicSort("rollnumber"));
    for (var absentee of absentees) {
      if (classes.filter(e => e.name === absentee.class).length == 0) {
        classes.push({ name: absentee.class })
      }
    }
    if (className == "all") {
      res.render('user/absentees', {
        absent: absentees,
        classes: classes,
      });
    }
    else {
      absentees = absentees.filter(function (obj) {
        return obj.class === className;
      });
      res.render('user/absentees', {
        absent: absentees,
        classes: classes,
        filterActive: true,
        activeClassname: className.toString()
      });
    }
  });
});

// Download absentee report
var counterAb = 1;
router.get('/downloadAbsent', isLoggedIn, function (req, res, next) {
  var query = String(req.session.absentQuery)
  req.session.counterAb = counterAb
  var className = req.session.absenteeClassFilter
  console.log(className)
  var ob = api.compare(query)
  ob.then(absentees => {
    absentees.sort(api.dynamicSort("rollnumber"))
    if (className != "all" && className != undefined) {
      absentees = absentees.filter(function (obj) {
        return obj.class === className;
      });
    }
    console.log(absentees);
    var t = api.downloadXL(absentees, res, req.session.counterAb)
    t.then(ab => {
      // Use the safe date format for filename (DD-MM-YYYY instead of slashes)
      var safeDate = absentees.length > 0 ? absentees[0].date.replace(/\//g, '-') : query.replace(/\s/g, '-')
      if (ab) {
        req.session.counterAb = req.session.counterAb + 1
        var filePath = path.join(__dirname + "../../XLS_FILES/absent/absent-" + safeDate + "(" + req.session.counterAb + ")" + ".xlsx")
        res.download(filePath)
      } else {
        var filePath = path.join(__dirname + "../../XLS_FILES/absent/absent-" + safeDate + "(" + req.session.counterAb + ")" + ".xlsx")
        res.download(filePath)
      }
    })
  })
})

// Filter for student management (Programme Leaders only)
router.get('/filter', isLoggedIn, function (req, res, next) {
  // Only Programme Leaders can access this page
  if (!roleUtils.isProgrammeLeader(req.user)) {
    return res.redirect('/user/dashboard');
  }
  res.render('user/filter');
});

router.post('/filter', isLoggedIn, function (req, res, next) {
  // Only Programme Leaders can access this page
  if (!roleUtils.isProgrammeLeader(req.user)) {
    return res.redirect('/user/dashboard');
  }
  var year = req.body.year
  var batch = req.body.batch
  var message = ""
  if (batch == "Batch" && year == "Year") {
    message = "Please select at least one filter"
  }
  else if (batch == "Batch") {
    batch = ""
    userModel.find({ 'year': year }, function (err, users) {
      if (err) {
        return done(err);
      }
      else {
        res.render('user/allStudents', {
          users: users.sort(api.dynamicSort("rollnumber")),
          filterActive: true
        });
      }
    });
  }
  else if (year == "Year") {
    year = ""
    userModel.find({ 'class': batch }, function (err, users) {
      if (err) {
        return done(err);
      }
      else {
        res.render('user/allStudents', {
          users: users.sort(api.dynamicSort("rollnumber")),
          filterActive: true
        });
      }
    });
  }
  else {
    userModel.find({ 'class': batch, 'year': year }, function (err, users) {
      if (err) {
        return done(err);
      }
      else {
        res.render('user/allStudents', {
          users: users.sort(api.dynamicSort("rollnumber")),
          filterActive: true
        });
      }
    });
  }
  if (message)
    res.render('user/filter', { message: message });
})

// Barred (Defaulter) student list and filter
router.get('/defaulterStudents', isLoggedIn, requireLecturerAccess, async function (req, res, next) {
  try {
    // Check simple barring status
    const barringStatus = await barringStatusModel.findOne({});
    console.log('DEFAULTER STUDENTS PAGE - Current barring status:', barringStatus);
    console.log('User role (who):', req.user.who);

    // If barring is not released, show locked message (for everyone except programme leader gets release option)
    if (!barringStatus || !barringStatus.isReleased) {
      console.log('Showing barringNotReleased: true');
      return res.render('user/defaulterStudents', {
        barringNotReleased: true,
        user: req.user
      });
    }

    console.log('Showing barring data - barringNotReleased: false');
    var obj = api.forTeacherClasses(req.user._id)

    obj.then(classes => {
      defaultersList = []
      for (i = 0; i < classes.length; i++) {
        for (j = 0; j < classes[i].studentDetails.length; j++) {
          var a = classes[i].studentDetails[j]
          if (parseFloat(a.percent) < 80) {
            defaultersList.push({ studentName: a.name, studentRollno: a.rollnumber, studentEmail: a.email, className: classes[i].name, studentCounts: a.counts, classCounts: classes[i].totLec, studentPercent: a.percent.toString(), })
          }
        }
      }

      res.render('user/defaulterStudents', {
        defaulterStudents: defaultersList.sort(api.dynamicSort("studentRollno")),
        classes: classes,
        user: req.user,
        barringNotReleased: false
      });
    })
  } catch (error) {
    console.error('Error in defaulterStudents route:', error);
    next(error);
  }
});

router.get('/defaulterStudents/filter/:name', isLoggedIn, requireLecturerAccess, async function (req, res, next) {
  try {
    // Check simple barring status
    const barringStatus = await barringStatusModel.findOne({});

    // If barring is not released, show locked message
    if (!barringStatus || !barringStatus.isReleased) {
      return res.render('user/defaulterStudents', {
        barringNotReleased: true,
        user: req.user
      });
    }

    var obj = api.forTeacherClasses(req.user._id)
    var className = req.params.name
    obj.then(classes => {
      defaultersList = []
      for (i = 0; i < classes.length; i++) {
        for (j = 0; j < classes[i].studentDetails.length; j++) {
          var a = classes[i].studentDetails[j]
          if (parseFloat(a.percent) < 80 && classes[i].name == className) {
            defaultersList.push({ studentName: a.name, studentRollno: a.rollnumber, studentEmail: a.email, className: classes[i].name, studentCounts: a.counts, classCounts: classes[i].totLec, studentPercent: a.percent.toString(), })
          }
        }
      }
      res.render('user/defaulterStudents', {
        defaulterStudents: defaultersList.sort(api.dynamicSort("studentRollno")),
        classes: classes,
        filterActive: true,
        activeClassname: className.toString(),
        user: req.user,
        barringNotReleased: false
      });
    })
  } catch (error) {
    console.error('Error in defaulterStudents filter route:', error);
    next(error);
  }
});

// Send mail to defaulter students
router.get('/sendDefaulterMail/:className', isLoggedIn, requireLecturerAccess, async function (req, res, next) {
  if (!roleUtils.hasLecturerAccess(req.user)) { // Only for lecturers and programme leaders
    return res.redirect('/classroom/user-classes');
  }

  var className = req.params.className;
  var obj = api.forTeacherClasses(req.user._id);

  try {
    const classes = await obj;
    var defaultersList = [];
    var emailsSent = 0;
    var emailErrors = 0;
    var sentEmails = new Set(); // Track which emails were sent successfully

    // Get all defaulter students or filter by class
    for (i = 0; i < classes.length; i++) {
      for (j = 0; j < classes[i].studentDetails.length; j++) {
        var student = classes[i].studentDetails[j];
        if (parseFloat(student.percent) < 80 && (className === 'all' || classes[i].name === className)) {
          defaultersList.push({
            studentName: student.name,
            studentRollno: student.rollnumber,
            studentEmail: student.email,
            className: classes[i].name,
            studentCounts: student.counts,
            classCounts: classes[i].totLec,
            studentPercent: student.percent.toString(),
          });
        }
      }
    }

    // Send emails to each defaulter student
    for (const student of defaultersList) {
      var msg = "<h2>Dear " + student.studentName + ",</h2>" +
        "<div style='font-size: 18px'>This is to inform you that your attendance in <strong>" +
        student.className + "</strong> is below the required threshold.</div>" +
        "<div style='font-size: 16px; margin-top: 15px;'>" +
        "<p>Your current attendance: <strong>" + student.studentPercent + "%</strong></p>" +
        "<p>Classes attended: <strong>" + student.studentCounts + "/" + student.classCounts + "</strong></p>" +
        "<p>Please note that a minimum attendance of 80% is required to be eligible for final examination.</p>" +
        "<p>If you have any concerns, please submit an appeal through the system.</p>" +
        "</div>";

      let notification = new MailSender(
        student.studentEmail,
        "Low Attendance Alert: " + student.className,
        msg
      );

      try {
        await notification.send();
        emailsSent++;
        sentEmails.add(student.studentEmail);
      } catch (error) {
        console.error("Error sending email to " + student.studentEmail + ": " + error);
        emailErrors++;
      }
    }

    // Add sent status to defaulter list
    defaultersList = defaultersList.map(student => ({
      ...student,
      sent: sentEmails.has(student.studentEmail)
    }));

    // Render the page with updated status
    res.render('user/defaulterStudents', {
      defaulterStudents: defaultersList.sort(api.dynamicSort("studentRollno")),
      classes: classes,
      filterActive: className !== 'all',
      activeClassname: className !== 'all' ? className : undefined,
      emailsSent,
      emailErrors
    });

  } catch (error) {
    console.error("Error processing defaulter emails:", error);
    res.redirect('/user/defaulterStudents');
  }
});

// Release barring list (Programme Leader only)
router.post('/releaseBarringList', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async function (req, res, next) {
  try {
    // Find or create the single barring status record
    let barringStatus = await barringStatusModel.findOne({});
    
    if (!barringStatus) {
      barringStatus = new barringStatusModel({
        isReleased: true,
        lastModifiedBy: req.user._id
      });
    } else {
      barringStatus.isReleased = true;
      barringStatus.lastModifiedBy = req.user._id;
    }
    
    await barringStatus.save();
    
    res.redirect('/user/defaulterStudents');
  } catch (error) {
    console.error('Error releasing barring list:', error);
    res.status(500).send('Error releasing barring list');
  }
});

// Unrelease barring list (Programme Leader only)
router.post('/unreleaseBarringList', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async function (req, res, next) {
  console.log('HIDE BARRING LIST CLICKED - Starting unreleaseBarringList route');
  try {
    // Find the barring status and set to unreleased
    let barringStatus = await barringStatusModel.findOne({});
    console.log('Current barring status:', barringStatus);
    
    if (!barringStatus) {
      console.log('No barring status found, creating new one with isReleased: false');
      barringStatus = new barringStatusModel({
        isReleased: false,
        lastModifiedBy: req.user._id
      });
    } else {
      console.log('Updating existing barring status to isReleased: false');
      barringStatus.isReleased = false;
      barringStatus.lastModifiedBy = req.user._id;
    }
    
    await barringStatus.save();
    console.log('Barring status saved successfully:', barringStatus);
    
    res.redirect('/user/defaulterStudents');
  } catch (error) {
    console.error('Error unreleasing barring list:', error);
    res.status(500).send('Error unreleasing barring list');
  }
});

//classTotAttendPer
router.get('/classTotAttendPer', isLoggedIn, requireLecturerAccess, function (req, res, next) {
  calc(req.user.id);
  var obj = api.forTeacherClasses(req.user._id)
  obj.then(classes => {
    totClassAttStats = []
    for (i = 0; i < classes.length; i++) {
      var obj = { className: classes[i].name, classAttPer: classes[i].totalPercent.toString(), classAttLec: classes[i].totLec }
      totClassAttStats.push(obj)
    }
    res.render('user/classTotAttendPer', {
      totClassAttStats: totClassAttStats,
    });
  })
});

// Main reports page
router.get('/reports', isLoggedIn, requireLecturerAccess, function (req, res, next) {
  res.render('user/reports', {
    user: req.user
  });
});

// Time-based Trends Report - Weekly attendance patterns
router.get('/weekly-trends-report', isLoggedIn, requireLecturerAccess, async function (req, res, next) {
  try {
    calc(req.user.id);
    
    // Get real class data with attendance records
    const obj = await api.forTeacherClasses(req.user._id);
    
    // Extract class IDs that belong to the current user
    const userClassIds = obj.map(classObj => classObj._id.toString());
    
    // Process weekly trends data (by weeks within months)
    const weeklyData = {};
    const monthlyData = {};
    let totalClasses = obj.length;
    let totalStudents = 0;
    
    // Count total unique students across all classes
    const allStudents = new Set();
    obj.forEach(classObj => {
      if (classObj.studentDetails && classObj.studentDetails.length > 0) {
        classObj.studentDetails.forEach(student => {
          allStudents.add(student.name);
        });
      }
    });
    totalStudents = allStudents.size;
    
    // Get attendance records only for the current user's classes
    const attendanceRecords = await recordModel.find({
      'data.Class': { $in: userClassIds }
    });
    
    // Get current month and year for filtering
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth(); // 0-indexed
    const currentYear = currentDate.getFullYear();
    
    for (const record of attendanceRecords) {
      if (!record.AttendanceRecord || !record.data || !record.data.Class) continue;
      
      // Parse date from AttendanceRecord format (dd/mm/yyyy)
      const dateMatch = record.AttendanceRecord.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      if (!dateMatch) continue;
      
      const day = parseInt(dateMatch[1]);
      const month = parseInt(dateMatch[2]) - 1; // JavaScript months are 0-indexed
      const year = parseInt(dateMatch[3]);
      const recordDate = new Date(year, month, day);
      
      // Filter to only current month and year
      if (month !== currentMonth || year !== currentYear) {
        continue;
      }
      
      // Calculate week number within the month
      const firstDayOfMonth = new Date(year, month, 1);
      const firstDayWeekday = firstDayOfMonth.getDay(); // 0 = Sunday, 1 = Monday, etc.
      const adjustedFirstDay = firstDayWeekday === 0 ? 7 : firstDayWeekday; // Make Monday = 1
      
      // Calculate which week of the month this date falls into
      const dayOfMonth = day;
      const weekOfMonth = Math.ceil((dayOfMonth + adjustedFirstDay - 1) / 7);
      
      const monthName = recordDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
      const weekKey = `${monthName} - Week ${weekOfMonth}`;
      const monthYear = recordDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
      
      // Count total students and present students
      const totalStudentsInRecord = record.data.Name ? record.data.Name.length : 0;
      let presentStudents = 0;
      
      // Count present students (including those on leave as present for attendance calculation)
      if (record.data.Status && Array.isArray(record.data.Status)) {
        presentStudents = record.data.Status.filter(status => 
          status === 'Present' || status === 'On Leave' || status === undefined
        ).length;
      } else {
        // If no status array, assume all present (old format)
        presentStudents = totalStudentsInRecord;
      }
      
      const attendanceRate = totalStudentsInRecord > 0 ? (presentStudents / totalStudentsInRecord) * 100 : 0;
      
      // Weekly data (by weeks within months)
      if (!weeklyData[weekKey]) {
        weeklyData[weekKey] = { total: 0, count: 0 };
      }
      weeklyData[weekKey].total += attendanceRate;
      weeklyData[weekKey].count++;
      
      // Monthly data
      if (!monthlyData[monthYear]) {
        monthlyData[monthYear] = { total: 0, count: 0 };
      }
      monthlyData[monthYear].total += attendanceRate;
      monthlyData[monthYear].count++;
    }
    
    // Calculate averages
    const weeklyAverages = {};
    
    // Get current month name for consistent labeling
    const currentMonthName = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
    
    // Only include weeks that have actual data
    Object.keys(weeklyData).forEach(weekKey => {
      if (weeklyData[weekKey] && weeklyData[weekKey].count > 0) {
        weeklyAverages[weekKey] = (weeklyData[weekKey].total / weeklyData[weekKey].count).toFixed(1);
      }
    });
    
    // Sort the weeks chronologically
    const sortedWeeklyAverages = {};
    Object.keys(weeklyAverages).sort((a, b) => {
      const aMatch = a.match(/Week (\d+)/);
      const bMatch = b.match(/Week (\d+)/);
      if (aMatch && bMatch) {
        return parseInt(aMatch[1]) - parseInt(bMatch[1]);
      }
      return a.localeCompare(b);
    }).forEach(key => {
      sortedWeeklyAverages[key] = weeklyAverages[key];
    });
    
    const monthlyAverages = {};
    Object.keys(monthlyData).sort().forEach(month => {
      monthlyAverages[month] = (monthlyData[month].total / monthlyData[month].count).toFixed(1);
    });
    
    console.log('Weekly Trends - Processing classes:', obj.length);
    console.log('Weekly Trends - Total unique students:', totalStudents);
    console.log('Weekly Trends - User class IDs:', userClassIds);
    console.log('Weekly Trends - Found attendance records:', attendanceRecords.length);
    
    res.render('user/weekly-trends-report', {
      weeklyAverages: sortedWeeklyAverages,
      monthlyAverages,
      totalClasses,
      totalStudents,
      currentMonth: currentMonthName
    });
    
  } catch (error) {
    console.error('Error generating weekly trends report:', error);
    res.status(500).send('Error loading weekly trends report: ' + error.message);
  }
});

// Improvement Tracking Report - Students showing attendance improvement/decline
router.get('/improvement-tracking-report', isLoggedIn, requireLecturerAccess, async function (req, res, next) {
  try {
    calc(req.user.id);
    
    const obj = await api.forTeacherClasses(req.user._id);
    const improvementData = [];
    
    // Calculate statistics
    let totalClasses = obj.length;
    let totalStudents = 0;
    
    obj.forEach(classData => {
      if (classData.studentDetails) {
        totalStudents += classData.studentDetails.length;
      }
    });
    
    // Process each class
    for (const classData of obj) {
      // Use the studentDetails from api.forTeacherClasses() which contains real students from attendance records
      if (!classData.studentDetails || classData.studentDetails.length === 0) continue;
      
      console.log(`Improvement - Processing class: ${classData.name}, Students found: ${classData.studentDetails.length}`);
      console.log(`DEBUG - Class ID: ${classData._id}, Class Name: ${classData.name}`);
      
      for (const student of classData.studentDetails) {
        // Use the already calculated attendance data from api.forTeacherClasses()
        const currentAttendanceRate = parseFloat(student.percent) || 0;
        const totalClasses = classData.totLec || 0;
        const presentCount = parseInt(student.counts) || 0;
        
        // Skip if no attendance data
        if (totalClasses === 0) continue;
        
        // Calculate real first half vs second half attendance from actual records
        let firstHalfAttendance = 0, secondHalfAttendance = 0, improvement = 0;
        
        // Get all attendance records for this student to see what fields exist
        const allStudentRecords = await recordModel.find({
          'data.Name': student.name
        }).limit(3);
        
        console.log(`DEBUG - ${student.name}: Sample record structure:`, JSON.stringify(allStudentRecords[0], null, 2));
        
        const classNamesInRecords = [...new Set(allStudentRecords.map(record => record.className))];
        console.log(`DEBUG - ${student.name}: Available class names in records:`, classNamesInRecords);
        console.log(`DEBUG - ${student.name}: Looking for class name: "${classData.name}"`);
        
        // Get ALL attendance records for this class (not just where student was present)
        const allClassRecords = await recordModel.find({
          $or: [
            { 'data.Class': { $in: [classData._id.toString()] } },  // Check if class ID is in data.Class array
            { 'Class': { $in: [classData._id.toString()] } }        // Also check the top-level Class field
          ]
        }).sort({ 'AttendanceRecord': 1 }); // Sort by date
        
        console.log(`DEBUG - ${student.name} in ${classData.name}: Found ${allClassRecords.length} total class records`);
        
        // Split ALL class records into first half and second half chronologically
        const totalClassRecords = allClassRecords.length;
        if (totalClassRecords === 0 || totalClassRecords === 1) continue;
        
        const midPoint = Math.ceil(totalClassRecords / 2);
        const firstHalfClassRecords = allClassRecords.slice(0, midPoint);
        const secondHalfClassRecords = allClassRecords.slice(midPoint);
        
        console.log(`DEBUG - ${student.name}: Splitting ${totalClassRecords} total class records - First: ${firstHalfClassRecords.length}, Second: ${secondHalfClassRecords.length}`);
        
        // Check student attendance in first half
        let firstHalfPresent = 0;
        for (const record of firstHalfClassRecords) {
          if (!record.data || !record.data.Name) continue;
          
          // Check if student was present (by name or roll number) - same logic as lecture-history API
          const isPresentByName = record.data.Name && Array.isArray(record.data.Name) && record.data.Name.includes(student.name);
          const isPresentByRoll = record.data.RollNo && Array.isArray(record.data.RollNo) && record.data.RollNo.includes(parseInt(student.rollnumber));
          
          if (isPresentByName || isPresentByRoll) {
            // Find the student's index in the arrays
            const nameIndex = record.data.Name.indexOf(student.name);
            const rollIndex = record.data.RollNo ? record.data.RollNo.indexOf(parseInt(student.rollnumber)) : -1;
            const studentIndex = nameIndex !== -1 ? nameIndex : rollIndex;
            
            if (studentIndex !== -1) {
              // Get attendance status
              let attendanceStatus = "Present"; // Default for legacy records
              if (record.data.Status && record.data.Status[studentIndex]) {
                attendanceStatus = record.data.Status[studentIndex];
              }
              
              // Count as attended if Present or On Leave
              if (attendanceStatus === "Present" || attendanceStatus === "On Leave") {
                firstHalfPresent++;
              }
            }
          }
        }
        
        // Check student attendance in second half
        let secondHalfPresent = 0;
        for (const record of secondHalfClassRecords) {
          if (!record.data || !record.data.Name) continue;
          
          // Check if student was present (by name or roll number) - same logic as lecture-history API
          const isPresentByName = record.data.Name && Array.isArray(record.data.Name) && record.data.Name.includes(student.name);
          const isPresentByRoll = record.data.RollNo && Array.isArray(record.data.RollNo) && record.data.RollNo.includes(parseInt(student.rollnumber));
          
          if (isPresentByName || isPresentByRoll) {
            // Find the student's index in the arrays
            const nameIndex = record.data.Name.indexOf(student.name);
            const rollIndex = record.data.RollNo ? record.data.RollNo.indexOf(parseInt(student.rollnumber)) : -1;
            const studentIndex = nameIndex !== -1 ? nameIndex : rollIndex;
            
            if (studentIndex !== -1) {
              // Get attendance status
              let attendanceStatus = "Present"; // Default for legacy records
              if (record.data.Status && record.data.Status[studentIndex]) {
                attendanceStatus = record.data.Status[studentIndex];
              }
              
              // Count as attended if Present or On Leave
              if (attendanceStatus === "Present" || attendanceStatus === "On Leave") {
                secondHalfPresent++;
              }
            }
          }
        }
        
        // Calculate percentages based on total classes in each half
        const firstHalfTotal = firstHalfClassRecords.length;
        const secondHalfTotal = secondHalfClassRecords.length;
        
        firstHalfAttendance = firstHalfTotal > 0 ? (firstHalfPresent / firstHalfTotal) * 100 : 0;
        secondHalfAttendance = secondHalfTotal > 0 ? (secondHalfPresent / secondHalfTotal) * 100 : 0;
        
        console.log(`DEBUG - ${student.name}: First Half ${firstHalfPresent}/${firstHalfTotal} = ${firstHalfAttendance.toFixed(1)}%, Second Half ${secondHalfPresent}/${secondHalfTotal} = ${secondHalfAttendance.toFixed(1)}%`);
        improvement = secondHalfAttendance - firstHalfAttendance;
        
        if (totalClassRecords > 0) {
        } else {
          // Fallback to current attendance if no records found
          firstHalfAttendance = currentAttendanceRate;
          secondHalfAttendance = currentAttendanceRate;
          improvement = 0;
        }
        
        const improvementPercentage = improvement.toFixed(1);
        
        let trend = 'Stable';
        let trendClass = 'warning';
        if (improvement > 5) {
          trend = 'Improving';
          trendClass = 'success';
        } else if (improvement < -5) {
          trend = 'Declining';
          trendClass = 'danger';
        }
        
        improvementData.push({
          studentName: student.name,
          studentRollno: student.rollnumber || 'N/A',
          className: classData.name,
          firstHalfAttendance: firstHalfAttendance.toFixed(1),
          secondHalfAttendance: secondHalfAttendance.toFixed(1),
          improvement: improvementPercentage,
          trend,
          trendClass,
          totalRecords: totalClasses,
          currentAttendanceRate: currentAttendanceRate.toFixed(1),
          presentCount: presentCount,
          totalClasses: totalClasses
        });
      }
    }
    
    // Sort by improvement (declining first, then improving)
    improvementData.sort((a, b) => parseFloat(a.improvement) - parseFloat(b.improvement));
    
    res.render('user/improvement-tracking-report', {
      improvementData,
      totalClasses,
      totalStudents
    });
    
  } catch (error) {
    console.error('Error generating improvement tracking report:', error);
    res.status(500).send('Error loading improvement tracking report: ' + error.message);
  }
});

// Perfect Attendance Report - Students with 100% or high attendance rates
router.get('/perfect-attendance-report', isLoggedIn, requireLecturerAccess, async function (req, res, next) {
  try {
    calc(req.user.id);
    const threshold = req.query.threshold || 90; // Default to 90% threshold
    
    // Helper function to calculate student attendance rate from records
    function calculateStudentAttendanceRate(records, student) {
      if (records.length === 0) return 0;
      
      let presentCount = 0;
      
      for (const record of records) {
        if (!record.data || !record.data.RollNo) continue;
        
        const studentIndex = record.data.RollNo.findIndex(rollno => rollno === parseInt(student.rollnumber));
        if (studentIndex === -1) continue;
        
        // Check status - if no status array, assume present
        if (!record.data.Status || record.data.Status[studentIndex] === 'Present' || record.data.Status[studentIndex] === undefined) {
          presentCount++;
        }
        // 'On Leave' also counts as present for attendance calculation
        else if (record.data.Status[studentIndex] === 'On Leave') {
          presentCount++;
        }
      }
      
      return (presentCount / records.length) * 100;
    }
    
    const obj = await api.forTeacherClasses(req.user._id);
    const perfectAttendanceStudents = [];
    
    // Process each class
    for (const classData of obj) {
      // Use the studentDetails from api.forTeacherClasses() which contains real students from attendance records
      if (!classData.studentDetails || classData.studentDetails.length === 0) continue;
      
      console.log(`Processing class: ${classData.name}, Students found: ${classData.studentDetails.length}`);
      
      for (const student of classData.studentDetails) {
        // The student attendance rate is already calculated by api.forTeacherClasses()
        const attendanceRate = parseFloat(student.percent) || 0;
        
        if (attendanceRate >= threshold) {
          let badge = 'Perfect';
          let badgeClass = 'success';
          
          if (attendanceRate === 100) {
            badge = 'Perfect';
            badgeClass = 'primary';
          } else if (attendanceRate >= 95) {
            badge = 'Excellent';
            badgeClass = 'success';
          } else if (attendanceRate >= 90) {
            badge = 'Very Good';
            badgeClass = 'info';
          }
          
          perfectAttendanceStudents.push({
            studentName: student.name,
            studentRollno: student.rollnumber || 'N/A',
            studentEmail: student.email,
            className: classData.name,
            attendanceRate: attendanceRate.toFixed(1),
            totalClasses: classData.totLec || 0,
            presentCount: parseInt(student.counts) || 0,
            badge,
            badgeClass
          });
        }
      }
    }
    
    // Sort by attendance rate (highest first)
    perfectAttendanceStudents.sort((a, b) => parseFloat(b.attendanceRate) - parseFloat(a.attendanceRate));
    
    res.render('user/perfect-attendance-report', {
      perfectAttendanceStudents,
      threshold,
      totalClasses,
      totalStudents
    });
    
  } catch (error) {
    console.error('Error generating perfect attendance report:', error);
    res.status(500).send('Error loading perfect attendance report: ' + error.message);
  }
});

// View attendance report for teacher
router.get('/attendance-report', isLoggedIn, requireLecturerAccess, function (req, res, next) {
  calc(req.user.id);
  const programmeFilter = req.query.programme; // Get programme filter from query params
  
  var obj = api.forTeacherClasses(req.user._id)
  obj.then(classes => {
    // Create a map to group students by their unique identifier
    var studentMap = new Map();
    
    // Process each class and its students
    classes.forEach(classroom => {
      if (classroom.studentDetails && classroom.studentDetails.length > 0) {
        classroom.studentDetails.forEach(student => {
          // Skip student if programme filter is applied and doesn't match
          if (programmeFilter && programmeFilter !== 'all' && student.class !== programmeFilter) {
            return;
          }
          
          const studentKey = `${student.rollnumber}-${student.name}`;
          
          if (!studentMap.has(studentKey)) {
            // Initialize student entry
            studentMap.set(studentKey, {
              studentName: student.name,
              rollNumber: student.rollnumber,
              email: student.email,
              programme: student.class || 'N/A', // Add programme field
              classAttendance: {},
              totalClasses: 0,
              totalPresent: 0
            });
          }
          
          const studentData = studentMap.get(studentKey);
          // Add attendance for this class
          const percentageValue = parseFloat(student.percent) || 0;
          studentData.classAttendance[classroom.name] = {
            percentage: percentageValue.toFixed(2),
            presentCount: student.counts,
            totalLectures: classroom.totLec
          };
          
          // Update totals for overall calculation
          studentData.totalClasses += classroom.totLec || 0;
          studentData.totalPresent += parseInt(student.counts) || 0;
        });
      }
    });
    
    // Get unique programmes for filter dropdown
    const allProgrammes = new Set();
    classes.forEach(classroom => {
      if (classroom.studentDetails) {
        classroom.studentDetails.forEach(student => {
          if (student.class) {
            allProgrammes.add(student.class);
          }
        });
      }
    });
    const programmes = Array.from(allProgrammes).sort();
    
    // Convert map to array and calculate overall attendance
    var attendanceData = Array.from(studentMap.values()).map(student => {
      student.overallAttendance = student.totalClasses > 0 ? 
        ((student.totalPresent / student.totalClasses) * 100).toFixed(2) : '0.00';
      
      // Convert classAttendance to an array for easier template access
      student.classAttendanceArray = classes.map(classObj => {
        const attendance = student.classAttendance[classObj.name];
        return {
          className: classObj.name,
          percentage: attendance ? attendance.percentage : 'N/A',
          presentCount: attendance ? attendance.presentCount : '0',
          totalLectures: attendance ? attendance.totalLectures : '0'
        };
      });
      
      return student;
    });
    
    // Sort by roll number
    attendanceData.sort((a, b) => parseInt(a.rollNumber) - parseInt(b.rollNumber));
    
    // Debug logging
    console.log('Classes:', classes.map(c => c.name));
    console.log('Attendance data sample:', attendanceData[0]);
    if (attendanceData[0] && attendanceData[0].classAttendance) {
      console.log('First student class attendance details:', JSON.stringify(attendanceData[0].classAttendance, null, 2));
      console.log('Class names in attendance data:', Object.keys(attendanceData[0].classAttendance));
      console.log('Classes array names:', classes.map(c => c.name));
    }
    
    res.render('user/attendance-report', {
      attendanceData: attendanceData,
      classes: classes,
      programmes: programmes,
      selectedProgramme: programmeFilter || 'all',
      totalClasses: totalClasses,
      totalStudents: totalStudents
    });
  }).catch(error => {
    console.error('Error fetching attendance data:', error);
    res.status(500).send('Error loading attendance report');
  });
});

// Download attendance sheet of their students for a teacher
var counter = 1;
router.get('/download-attendance', isLoggedIn, function (req, res, next) {
  calc(req.user.id);
  const programmeFilter = req.query.programme; // Get programme filter from query params
  
  var obj = api.forTeacherClasses(req.user._id)
  obj.then(classes => {
    // Use the same logic as attendance-report route to get consistent data
    var studentMap = new Map();
    
    // Process each class and its students
    classes.forEach(classroom => {
      if (classroom.studentDetails && classroom.studentDetails.length > 0) {
        classroom.studentDetails.forEach(student => {
          // Skip student if programme filter is applied and doesn't match
          if (programmeFilter && programmeFilter !== 'all' && student.class !== programmeFilter) {
            return;
          }
          
          const studentKey = `${student.rollnumber}-${student.name}`;
          
          if (!studentMap.has(studentKey)) {
            // Initialize student entry
            studentMap.set(studentKey, {
              studentName: student.name,
              rollNumber: student.rollnumber,
              email: student.email,
              programme: student.class || 'N/A',
              classAttendance: {},
              totalClasses: 0,
              totalPresent: 0
            });
          }
          
          const studentData = studentMap.get(studentKey);
          // Add attendance for this class
          const percentageValue = parseFloat(student.percent) || 0;
          studentData.classAttendance[classroom.name] = {
            percentage: percentageValue.toFixed(2),
            presentCount: student.counts,
            totalLectures: classroom.totLec
          };
          
          // Update totals for overall calculation
          studentData.totalClasses += classroom.totLec || 0;
          studentData.totalPresent += parseInt(student.counts) || 0;
        });
      }
    });
    
    // Convert map to array and calculate overall attendance
    var attendanceData = Array.from(studentMap.values()).map(student => {
      student.overallAttendance = student.totalClasses > 0 ? 
        ((student.totalPresent / student.totalClasses) * 100).toFixed(2) : '0.00';
      
      // Determine status based on attendance percentage
      const overallPercent = parseFloat(student.overallAttendance);
      if (overallPercent <= 35) {
        student.status = 'Critical';
      } else if (overallPercent <= 50) {
        student.status = 'Below Average';
      } else if (overallPercent <= 75) {
        student.status = 'Average';
      } else {
        student.status = 'Good';
      }
      
      return student;
    });
    
    // Sort by roll number
    attendanceData.sort((a, b) => parseInt(a.rollNumber) - parseInt(b.rollNumber));
    
    // Get teacher name for filename
    var ownOb = api.getOwner(req.user._id);
    ownOb.then((owner) => {
      req.session.counter = counter;
      // Create Excel file with new format
      var ob = api.createNewXlAttSheet(attendanceData, classes, res, owner.name, req.session.counter);
      ob.then(ab => {
        if (ab) {
          console.log("Attendance sheet downloaded");
          let today = new Date().toDateString();
          req.session.counter = req.session.counter + 1;
          var filePath = "./XLS_FILES/attendance_sheet/attendance_sheet - " + today + " - " + owner.name + "(" + req.session.counter + ")" + ".xlsx";
          res.download(filePath, function (error) {
            if (error) {
              console.log("Error : ", error);
            }
          });
        } else {
          console.log("Attendance sheet downloaded");
          let today = new Date().toDateString();
          var filePath = "./XLS_FILES/attendance_sheet/attendance_sheet - " + today + " - " + owner.name + "(" + req.session.counter + ")" + ".xlsx";
          res.download(filePath, function (error) {
            if (error) {
              console.log("Error : ", error);
            }
          });
        }
      });
    });
  }).catch(error => {
    console.error('Error fetching attendance data for download:', error);
    res.status(500).send('Error generating attendance report');
  });
});

//topAttPerStuPerClass
router.get('/topAttPerStuPerClass', isLoggedIn, requireLecturerAccess, function (req, res, next) {
  calc(req.user.id);
  var obj = api.forTeacherClasses(req.user._id)
  obj.then(classes => {
    topAttPerStuPerClass = []
    for (i = 0; i < classes.length; i++) {
      min = 0
      for (j = 0; j < classes[i].studentDetails.length; j++) {
        var a = classes[i].studentDetails[j]
        var b = classes[i].studentDetails[min]
        if (parseFloat(a.percent) < parseFloat(b.percent)) {
          min = j
        }
      }
      var b = classes[i].studentDetails[min]
      if (b) {
        // Include all students, even those with 0% attendance - they need attention too!
        topAttPerStuPerClass.push({ className: classes[i].name, studentName: b.name, studentRollno: b.rollnumber, studentEmail: b.email, studentCounts: b.counts, classCounts: classes[i].totLec, studentPercent: b.percent.toString() })
      }
    }
    res.render('user/topAttPerStuPerClass', {
      topAttPerStuPerClass: topAttPerStuPerClass.sort(api.dynamicSort("studentPercent")),
    });
  })
});


//Get student profile
router.get('/profile', isLoggedIn, function (req, res, next) {
  if (req.user.who == "1") {
    var success = req.query.success
    console.log(success)
    console.log('DEBUG PROFILE: req.user hasSeenProfileTip:', req.user.hasSeenProfileTip);
    console.log('DEBUG PROFILE: showProfileTip will be:', !req.user.hasSeenProfileTip);
    var obj = api.studentAttendance(req.user.id)
    obj.then(attendance => {
      res.render('user/profile', {
        user: req.user,
        attendance: attendance,
        success: parseInt(success),
        showProfileTip: !req.user.hasSeenProfileTip
      });
    })
  }
  else if (roleUtils.hasLecturerAccess(req.user)) {
    res.render('user/teacher-profile', {
      user: req.user,
    });
  }
});

//Get all registered students (for Programme Leaders only)
router.get('/allStudents', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, (req, res, next) => {
  userModel.find({ 'who': "1" }, function (err, users) {
    if (err) {
      return done(err);
    }
    else {
      res.render('user/allStudents', {
        users: users.sort(api.dynamicSort("rollnumber")),
      });
    }
  });
});

//Get all registered lecturers (for Programme Leaders only)
router.get('/allLecturers', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async (req, res, next) => {
  try {
    // Get all lecturers and programme leaders (who = "0" or who = "2")
    const lecturers = await userModel.find({ 
      who: { $in: ["0", "2"] } 
    }).lean();

    // Get active classroom count for each lecturer
    for (let lecturer of lecturers) {
      const classroomCount = await classModel.countDocuments({ 
        'owner': lecturer._id, 
        'archived': { $ne: true } 
      });
      lecturer.activeClassrooms = classroomCount;
    }

    res.render('user/allLecturers', {
      users: lecturers.sort(api.dynamicSort("name")),
      user: req.user
    });
  } catch (error) {
    console.error('Error fetching lecturers:', error);
    res.status(500).send('Server error');
  }
});

// Filter lecturers by role
router.get('/allLecturers/filter/:role', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async (req, res, next) => {
  console.log('Filter route accessed with role:', req.params.role);
  console.log('User role:', req.user.who);
  console.log('Is Programme Leader:', roleUtils.isProgrammeLeader(req.user));
  
  try {
    const roleFilter = req.params.role;
    console.log('Processing filter for role:', roleFilter);
    
    // Get filtered lecturers based on role
    const lecturers = await userModel.find({ 
      who: roleFilter 
    }).lean();

    // Get active classroom count for each lecturer
    for (let lecturer of lecturers) {
      const classroomCount = await classModel.countDocuments({ 
        'owner': lecturer._id, 
        'archived': { $ne: true } 
      });
      lecturer.activeClassrooms = classroomCount;
    }

    res.render('user/allLecturers', {
      users: lecturers.sort(api.dynamicSort("name")),
      user: req.user,
      filterActive: true,
      activeRole: roleFilter
    });
  } catch (error) {
    console.error('Error fetching filtered lecturers:', error);
    res.status(500).send('Server error');
  }
});

// Toggle lecturer role (Programme Leader only)
router.post('/toggleLecturerRole', isLoggedIn, async (req, res, next) => {
  if (!roleUtils.isProgrammeLeader(req.user)) {
    return res.status(403).json({ success: false, message: "Access denied" });
  }

  try {
    console.log('Request body received:', req.body);
    const { userId } = req.body;
    console.log('Looking for user with ID:', userId);
    
    // Find the lecturer
    const lecturer = await userModel.findById(userId);
    console.log('Found lecturer:', lecturer ? lecturer.name : 'null');
    
    if (!lecturer) {
      return res.status(404).json({ success: false, message: "Lecturer not found" });
    }

    // Don't allow changing own role
    if (lecturer._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: "Cannot change your own role" });
    }

    // Toggle between lecturer (who="0") and programme leader (who="2")
    const newRole = lecturer.who === "0" ? "2" : "0";
    console.log('Changing role from', lecturer.who, 'to', newRole);
    
    await userModel.findByIdAndUpdate(userId, { who: newRole });
    
    const roleText = newRole === "0" ? "Lecturer" : "Programme Leader";
    console.log('Role changed successfully to:', roleText);
    res.json({ success: true, message: `Role changed to ${roleText}`, newRole: roleText });
  } catch (error) {
    console.error('Error toggling lecturer role:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

//Get all courses (for Programme Leaders only)
router.get('/allCourses', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async (req, res, next) => {
  try {
    // Get programme filter from query params
    const programmeFilter = req.query.programme;
    const semesterFilter = req.query.semester;
    
    // Build filter object
    let filter = { isActive: true };
    if (programmeFilter && programmeFilter !== 'all') {
      filter.programme = programmeFilter;
    }
    if (semesterFilter && semesterFilter !== 'all') {
      filter.semester = parseInt(semesterFilter);
    }

    // Get all active courses with filters
    const courses = await courseModel.find(filter)
      .populate('createdBy', 'name email')
      .sort({ programme: 1, semester: 1, courseCode: 1 })
      .lean();

    // Get unique programmes and semesters for filter dropdowns
    const allCourses = await courseModel.find({ isActive: true }).lean();
    const programmes = [...new Set(allCourses.map(course => course.programme))].sort();
    const semesters = [...new Set(allCourses.map(course => course.semester))].sort((a, b) => a - b);

    res.render('user/allCourses', {
      title: 'All Courses',
      courses: courses,
      programmes: programmes,
      semesters: semesters,
      selectedProgramme: programmeFilter || 'all',
      selectedSemester: semesterFilter || 'all',
      user: req.user
    });
  } catch (error) {
    console.error('Error fetching courses:', error);
    res.status(500).send('Server error');
  }
});

//Add new course (for Programme Leaders only)
router.post('/addCourse', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async (req, res, next) => {
  try {
    const { courseCode, courseName, description, creditHours, programme, semester } = req.body;

    // Validate required fields
    if (!courseCode || !courseName || !creditHours || !programme || !semester) {
      return res.status(400).json({ 
        success: false, 
        message: 'Please fill in all required fields' 
      });
    }

    // Check if course code already exists
    const existingCourse = await courseModel.findOne({ 
      courseCode: courseCode.toUpperCase() 
    });
    
    if (existingCourse) {
      return res.status(400).json({ 
        success: false, 
        message: 'Course code already exists' 
      });
    }

    // Create new course
    const newCourse = new courseModel({
      courseCode: courseCode.toUpperCase(),
      courseName: courseName,
      description: description || '',
      creditHours: parseInt(creditHours),
      programme: programme,
      semester: parseInt(semester),
      createdBy: req.user._id
    });

    await newCourse.save();

    res.json({ 
      success: true, 
      message: 'Course added successfully',
      course: newCourse
    });

  } catch (error) {
    console.error('Error adding course:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error while adding course' 
    });
  }
});

//Edit course (for Programme Leaders only)
router.post('/editCourse/:id', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async (req, res, next) => {
  try {
    const courseId = req.params.id;
    const { courseCode, courseName, description, creditHours, programme, semester } = req.body;

    // Validate required fields
    if (!courseCode || !courseName || !creditHours || !programme || !semester) {
      return res.status(400).json({ 
        success: false, 
        message: 'Please fill in all required fields' 
      });
    }

    // Check if course exists
    const course = await courseModel.findById(courseId);
    if (!course) {
      return res.status(404).json({ 
        success: false, 
        message: 'Course not found' 
      });
    }

    // Check if course code already exists (excluding current course)
    const existingCourse = await courseModel.findOne({ 
      courseCode: courseCode.toUpperCase(),
      _id: { $ne: courseId }
    });
    
    if (existingCourse) {
      return res.status(400).json({ 
        success: false, 
        message: 'Course code already exists' 
      });
    }

    // Update course
    course.courseCode = courseCode.toUpperCase();
    course.courseName = courseName;
    course.description = description || '';
    course.creditHours = parseInt(creditHours);
    course.programme = programme;
    course.semester = parseInt(semester);
    course.updatedAt = Date.now();

    await course.save();

    res.json({ 
      success: true, 
      message: 'Course updated successfully',
      course: course
    });

  } catch (error) {
    console.error('Error updating course:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error while updating course' 
    });
  }
});

//Delete course (for Programme Leaders only)
router.post('/deleteCourse/:id', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async (req, res, next) => {
  try {
    const courseId = req.params.id;

    // Check if course exists
    const course = await courseModel.findById(courseId);
    if (!course) {
      return res.status(404).json({ 
        success: false, 
        message: 'Course not found' 
      });
    }

    // Soft delete - set isActive to false
    course.isActive = false;
    course.updatedAt = Date.now();
    await course.save();

    res.json({ 
      success: true, 
      message: 'Course deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting course:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error while deleting course' 
    });
  }
});

// Get courses for dropdown (accessible to teachers and programme leaders)
router.get('/api/courses', isLoggedIn, async (req, res, next) => {
  try {
    // Get programme and semester filters from query params
    const programmeFilter = req.query.programme;
    const semesterFilter = req.query.semester;
    
    // Build filter object
    let filter = { isActive: true };
    if (programmeFilter && programmeFilter !== 'all') {
      filter.$or = [
        { programme: programmeFilter },
        { programme: 'ALL' } // Include courses available for all programmes
      ];
    }
    if (semesterFilter && semesterFilter !== 'all') {
      filter.semester = parseInt(semesterFilter);
    }

    // Get courses sorted by name
    const courses = await courseModel.find(filter)
      .select('courseCode courseName programme semester')
      .sort({ courseName: 1 })
      .lean();

    res.json({ 
      success: true, 
      courses: courses 
    });

  } catch (error) {
    console.error('Error fetching courses for dropdown:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error while fetching courses' 
    });
  }
});

//Mark profile tip as seen
router.post('/dismiss-profile-tip', isLoggedIn, function (req, res, next) {
  userModel.findByIdAndUpdate(req.user._id, { hasSeenProfileTip: true }, function(err, updatedUser) {
    if (err) {
      console.error('Error updating profile tip status:', err);
      return res.status(500).json({ success: false });
    }
    req.user.hasSeenProfileTip = true; // Update session data
    res.json({ success: true });
  });
});

//Function for logging out 
router.get('/logout', isLoggedIn, function (req, res, next) {
  req.logout();
  res.redirect('/');
});

//Functions for uploading a photo
var profilePhotoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, __dirname + '../../public/assets/uploads')
  },
  filename: (req, file, cb) => {
    cb(null, file.originalname)
  }
});
var profilePhotoUpload = multer({ 
  storage: profilePhotoStorage,
  fileFilter: fileValidation.createFileFilter('PROFILE_PHOTO'),
  limits: fileValidation.createLimits('PROFILE_PHOTO')
});
router.get('/upload', isLoggedIn, roleUtils.requireStudentAccessStrict, (req, res) => {
  var messages = req.flash('error');
  res.render('user/upload', { messages: messages, hasErrors: messages.length > 0 });

});
router.post('/upload', isLoggedIn, roleUtils.requireStudentAccessStrict, function(req, res, next) {
  profilePhotoUpload.single('photo')(req, res, function(err) {
    if (err) {
      const errorMessage = fileValidation.handleMulterError(err);
      req.flash('error', errorMessage);
      return res.redirect('/user/upload');
    }
    
    if (!req.file) {
      req.flash('error', 'Please select a photo to upload');
      return res.redirect('/user/upload');
    }
    
    next();
  });
}, async function (req, res, next) {
  let data = await fs.readFileSync(path.join(__dirname + '../../public/assets/uploads/' + req.file.filename))
  let base64 = data.toString('base64');
  let image = new Buffer(base64, 'base64');
  var obj = {
    user: req.user,
    img: {
      data: image,
      contentType: 'image/png'
    }
  }
  await imgModel.create(obj, (err, item) => {
    if (err) {
      console.log(err);
    }
    else {
      item.save();
      // Mark profile tip as seen since user uploaded a photo
      userModel.findByIdAndUpdate(req.user._id, { hasSeenProfileTip: true }, function(updateErr, updatedUser) {
        if (updateErr) {
          console.error('Error updating profile tip status after upload:', updateErr);
        } else {
          req.user.hasSeenProfileTip = true; // Update session data
        }
        
        var obj = api.studentAttendance(req.user.id)
        obj.then(attendance => {
          res.render('user/profile', {
            user: req.user,
            attendance: attendance,
            success: 1,
            showProfileTip: false // Don't show tip after successful upload
          });
        })
      });
    }
  });
});

// Edit User Profile
router.post('/editUserInfo', isLoggedIn, async function (req, res, next) {
  console.log('=== EDIT USER INFO ROUTE CALLED ===');
  console.log('User ID:', req.user._id);
  console.log('Request body:', req.body);
  
  var name = req.body.name;
  var rollnumber = req.body.rollnumber;
  var classs = req.body.class;
  var year = req.body.year;
  
  // Basic validation
  if (!name || !name.trim()) {
    console.log('Validation failed: name required');
    return res.redirect('/user/profile?error=name_required');
  }
  
  // Create update object based on user type
  var updateData = { name: name.trim() };
  
  // Add additional fields for students
  if (req.user.who == "1") {
    if (rollnumber && rollnumber.trim()) {
      // Validate student ID format (7 digits only)
      if (!/^\d{7}$/.test(rollnumber.trim())) {
        console.log('Validation failed: invalid student ID format');
        return res.redirect('/user/profile?error=invalid_student_id');
      }
      
      // Check if student ID is already in use by another user
      const existingUser = await userModel.findOne({ 
        'rollnumber': rollnumber.trim(),
        '_id': { $ne: req.user._id } // Exclude current user
      });
      
      if (existingUser) {
        console.log('Validation failed: student ID already in use');
        return res.redirect('/user/profile?error=duplicate_student_id');
      }
      
      updateData.rollnumber = rollnumber.trim();
    }
    if (classs && classs !== req.user.class) {
      updateData.class = classs;
    }
    if (year && year !== req.user.year) {
      updateData.year = year;
    }
  }
  
  console.log('Update data:', updateData);
  
  // Update user in database
  userModel.findByIdAndUpdate(req.user._id, updateData, { new: true }, function(err, updatedUser) {
    if (err) {
      console.error('Error updating user:', err);
      const profileUrl = req.user.who == "1" ? '/user/profile' : '/user/teacher-profile';
      return res.redirect(`${profileUrl}?error=update_failed`);
    }
    
    console.log('User updated successfully:', updatedUser);
    
    // Update session user data
    req.user.name = updatedUser.name;
    if (req.user.who == "1") {
      if (updatedUser.rollnumber) req.user.rollnumber = updatedUser.rollnumber;
      if (updatedUser.class) req.user.class = updatedUser.class;
      if (updatedUser.year) req.user.year = updatedUser.year;
    }
    
    console.log('Redirecting to: /user/profile?success=1');
    res.redirect('/user/profile?success=1');
  });
});

// Delete User Account
router.get('/deleteUser', isLoggedIn, function (req, res, next) {
  var userId = req.user._id;
  var userWho = req.user.who;
  
  // If user is a lecturer (who == "0"), check if they have active classrooms
  if (userWho == "0") {
    classModel.find({ owner: userId }, function(err, classrooms) {
      if (err) {
        console.error('Error checking classrooms:', err);
        return res.redirect('/user/teacher-profile?error=delete_failed');
      }
      
      if (classrooms && classrooms.length > 0) {
        return res.redirect('/user/teacher-profile?error=has_classrooms');
      }
      
      // No classrooms, proceed with deletion
      deleteUserAccount(userId, req, res);
    });
  } else {
    // Student user, check for classroom enrollments and remove them
    classModel.find({}, function(err, allClassrooms) {
      if (err) {
        console.error('Error checking class enrollments:', err);
        return res.redirect('/user/profile?error=delete_failed');
      }
      
      // Remove student from all classrooms
      var removePromises = allClassrooms.map(function(classroom) {
        return new Promise(function(resolve) {
          if (classroom.studentsEnrolled && classroom.studentsEnrolled.includes(userId)) {
            classroom.studentsEnrolled.pull(userId);
            classroom.save(function(err) {
              if (err) console.error('Error removing student from classroom:', err);
              resolve();
            });
          } else {
            resolve();
          }
        });
      });
      
      Promise.all(removePromises).then(function() {
        deleteUserAccount(userId, req, res);
      });
    });
  }
});

// View My Classroom Appeals (for lecturers) 
router.get('/view-classroom-appeals', isLoggedIn, function (req, res, next) {
  console.log('=== VIEW CLASSROOM APPEALS DEBUG ===');
  console.log('User authenticated:', req.isAuthenticated());
  console.log('User:', req.user);
  console.log('User.who:', req.user ? req.user.who : 'undefined');
  
  if (!roleUtils.hasLecturerAccess(req.user)) { // Only for lecturers and programme leaders
    console.log('Redirecting to /classroom/user-classes - user is not lecturer');
    return res.redirect('/classroom/user-classes');
  }

  console.log('User is lecturer, finding classes for user ID:', req.user.id);
  
  // Find all classes owned by this lecturer (excluding archived)
  classModel.find({ owner: req.user.id, archived: { $ne: true } }, function(err, lecturerClasses) {
    if (err) {
      console.error('Error finding lecturer classes:', err);
      return res.render('user/view-classroom-appeals', {
        appeals: [],
        lecturerClasses: [],
        filterActive: false,
        message: "Error loading classes: " + err.message
      });
    }

    // Get class IDs
    const classIds = lecturerClasses.map(cls => cls._id);
    
    if (classIds.length === 0) {
      return res.render('user/view-classroom-appeals', {
        appeals: [],
        lecturerClasses: [],
        filterActive: false,
        message: "No classes found"
      });
    }

    // Find all appeals from students in these classes (only non-archived classes)
    appealModel.find({ classId: { $in: classIds } })
      .sort({ createdAt: -1 }) // Most recent first
      .exec(function(err, appeals) {
        if (err) {
          console.error('Error finding appeals:', err);
          return res.render('user/view-classroom-appeals', {
            appeals: [],
            lecturerClasses: lecturerClasses,
            filterActive: false,
            message: "Error loading appeals: " + err.message
          });
        }

        console.log(`Found ${appeals.length} appeals for lecturer ${req.user.name}`);
        
        res.render('user/view-classroom-appeals', {
          appeals: appeals,
          lecturerClasses: lecturerClasses,
          filterActive: false
        });
      });
  });
});

// Filter classroom appeals by class (for lecturers)
router.get('/view-classroom-appeals/filter/:classId', isLoggedIn, function (req, res, next) {
  if (!roleUtils.hasLecturerAccess(req.user)) { // Only for lecturers and programme leaders
    return res.redirect('/classroom/user-classes');
  }
  
  var classId = req.params.classId;
  
  // Find all classes owned by this lecturer (for dropdown, excluding archived)
  classModel.find({ owner: req.user.id, archived: { $ne: true } }, function(err, lecturerClasses) {
       if (err) {
      console.error('Error finding lecturer classes:', err);
      return res.render('user/view-classroom-appeals', {
        appeals: [],
        lecturerClasses: [],
        filterActive: true,
        message: "Error loading classes: " + err.message
      });
    }

    // Find the specific class for filtering (must be non-archived)
    classModel.findOne({ _id: classId, owner: req.user.id, archived: { $ne: true } }, function(err, selectedClass) {
      if (err || !selectedClass) {
        console.error('Class not found, not owned by lecturer, or archived:', err);
        return res.redirect('/user/view-classroom-appeals');
      }

      // Find appeals only for this specific class
      appealModel.find({ classId: classId })
        .sort({ createdAt: -1 }) // Most recent first
        .exec(function(err, appeals) {
          if (err) {
            console.error('Error finding appeals:', err);
            return res.render('user/view-classroom-appeals', {
              appeals: [],
              lecturerClasses: lecturerClasses,
              filterActive: true,
              selectedClass: selectedClass,
              message: "Error loading appeals: " + err.message
            });
          }

          console.log(`Found ${appeals.length} appeals for class ${selectedClass.name}`);
          
          res.render('user/view-classroom-appeals', {
            appeals: appeals,
            lecturerClasses: lecturerClasses,
            filterActive: true,
            selectedClass: selectedClass
          });
        });
    });
  });
});

// View classroom appeal details (for lecturers)
router.get('/classroom-appeal-details/:id', isLoggedIn, function (req, res, next) {
  if (!roleUtils.hasLecturerAccess(req.user)) { // Only for lecturers and programme leaders
    return res.redirect('/classroom/user-classes');
  }
  
  appealModel.findById(req.params.id, function(err, appeal) {
    if (err || !appeal) {
      console.error('Appeal not found:', err);
      return res.redirect('/user/view-classroom-appeals');
    }
    
    // Verify this appeal is for a class owned by this lecturer
    classModel.findById(appeal.classId, function(err, classroom) {
      if (err || !classroom) {
        console.error('Class not found:', err);
        return res.redirect('/user/view-classroom-appeals');
      }
      
      // Check if this lecturer owns the class
      if (classroom.owner.toString() !== req.user.id.toString()) {
        console.error('Lecturer does not own this class');
        return res.redirect('/user/view-classroom-appeals');
      }
      
      res.render('user/classroom-appeal-details', {
        appeal: appeal,
        classroom: classroom
      });
    });
  });
});

// Update classroom appeal status (for lecturers)
router.post('/update-classroom-appeal/:id', isLoggedIn, function (req, res, next) {
  if (!roleUtils.hasLecturerAccess(req.user)) { // Only for lecturers and programme leaders
    return res.redirect('/classroom/user-classes');
  }
  
  appealModel.findById(req.params.id, function(err, appeal) {
    if (err || !appeal) {
      console.error('Appeal not found:', err);
      return res.redirect('/user/view-classroom-appeals');
    }
    
    // Verify this appeal is for a class owned by this lecturer
    classModel.findById(appeal.classId, function(err, classroom) {
      if (err || !classroom) {
        console.error('Class not found:', err);
        return res.redirect('/user/view-classroom-appeals');
      }
      
      // Check if this lecturer owns the class
      if (classroom.owner.toString() !== req.user.id.toString()) {
        console.error('Lecturer does not own this class');
        return res.redirect('/user/view-classroom-appeals');
      }
      
      // Update appeal status
      appeal.status = req.body.status;
      appeal.response = req.body.response;
      appeal.respondedBy = req.user.id;
      appeal.updatedAt = Date.now();
      
      appeal.save(function(err) {
        if (err) {
          console.error('Error saving appeal:', err);
          return res.redirect('/user/view-classroom-appeals');
        }
        
        // Send email notification to the student (only for final decisions)
        if (appeal.status === 'approved' || appeal.status === 'rejected') {
          userModel.findById(appeal.studentId, function(err, student) {
            if (!err && student) {
              var statusText = "";
              if (appeal.status === 'approved') {
                statusText = "approved";
              } else if (appeal.status === 'rejected') {
                statusText = "rejected";
              }
              
              var msg = "<h2>Dear " + student.name + ",</h2>" + 
              "<div style='font-size: 18px'>Your unbarring appeal for <strong>" + 
              appeal.className + "</strong> has been <strong>" + statusText + "</strong>.</div>" +
              "<div style='font-size: 16px; margin-top: 15px;'><strong>Response:</strong> " + appeal.response + "</div>";
              
              let notification = new MailSender(student.email, "Unbarring Appeal Status Update: " + appeal.className, msg);
              notification.send();
            }
          });
        }
        
        // Show confirmation screen instead of redirecting back to list
        res.render('user/classroom-appeal-details', {
          appeal: appeal,
          classroom: classroom,
          message: "Appeal updated successfully",
          success: true
        });
      });
    });
  });
});

// View All Appeals Routes (for lecturers) 

// View all appeals (for programme leaders only) - shows appeals from ALL students across ALL classes with pagination
router.get('/view-all-appeals', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, function (req, res, next) {
  console.log('=== VIEW ALL APPEALS DEBUG ===');
  console.log('User authenticated:', req.isAuthenticated());
  console.log('User:', req.user);
  console.log('User.who:', req.user.who);
  
  console.log('User is programme leader, finding all appeals with pagination');
  
  // Pagination settings
  const page = parseInt(req.query.page) || 1;
  const limit = 5; // Appeals per page
  const skip = (page - 1) * limit;
  
  // Use aggregation to join appeals with classes and exclude archived classes
  const aggregationPipeline = [
    {
      $lookup: {
        from: 'classes', // Make sure this matches your collection name
        localField: 'classId',
        foreignField: '_id',
        as: 'classInfo'
      }
    },
    {
      $match: {
        'classInfo.archived': { $ne: true } // Exclude appeals from archived classes
      }
    },
    {
      $sort: { createdAt: -1 }
    }
  ];
  
  // Get total count first (with the same filtering)
  appealModel.aggregate([
    ...aggregationPipeline,
    { $count: "total" }
  ]).exec(function(err, countResult) {
    if (err) {
      console.error('Error counting appeals:', err);
      return res.render('user/view-all-appeals', {
        appeals: [],
        message: "Error loading appeals: " + err.message
      });
    }
    
    const totalAppeals = countResult.length > 0 ? countResult[0].total : 0;
    const totalPages = Math.ceil(totalAppeals / limit);
    
    // Find appeals with pagination and filtering
    appealModel.aggregate([
      ...aggregationPipeline,
      { $skip: skip },
      { $limit: limit }
    ]).exec(function(err, allAppeals) {
        if (err) {
          console.error('Error finding appeals:', err);
          return res.render('user/view-all-appeals', {
            appeals: [],
            message: "Error loading appeals: " + err.message
          });
        }
        
        console.log('Found', allAppeals.length, 'appeals on page', page, 'of', totalPages);
        
        if (allAppeals.length === 0) {
          return res.render('user/view-all-appeals', {
            appeals: [],
            message: "No appeals found in the system",
            pagination: {
              currentPage: page,
              totalPages: totalPages,
              totalAppeals: totalAppeals,
              hasNextPage: false,
              hasPrevPage: false
            }
          });
        }
        
        // Process appeals to format class information (already joined via aggregation)
        const appealsWithClassInfo = allAppeals.map(appeal => {
          const classInfo = appeal.classInfo && appeal.classInfo.length > 0 ? appeal.classInfo[0] : null;
          return {
            ...appeal,
            classInfo: {
              name: classInfo ? classInfo.name : (appeal.className || 'Unknown Class'),
              owner: classInfo ? classInfo.owner : null,
              lecturerName: classInfo ? (classInfo.lecturerName || 'Unknown') : 'Unknown'
            }
          };
        });
        
        console.log('All appeals processed, rendering page with', appealsWithClassInfo.length, 'appeals');
        
        res.render('user/view-all-appeals', {
          appeals: appealsWithClassInfo,
          pagination: {
            currentPage: page,
            totalPages: totalPages,
            totalAppeals: totalAppeals,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
            nextPage: page + 1,
            prevPage: page - 1
          }
        });
      });
  });
});

// Filter all appeals by status - shows ALL appeals with specified status across ALL classes with pagination
router.get('/view-all-appeals/filter/:status', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, function (req, res, next) {
  var status = req.params.status;
  if (status === 'not-recommended') {
    status = 'not-recommended';
  }
  
  console.log('=== FILTER ALL APPEALS BY STATUS ===');
  console.log('Status filter:', status);
  
  // Pagination settings
  const page = parseInt(req.query.page) || 1;
  const limit = 5; // Appeals per page
  const skip = (page - 1) * limit;
  
  // Use aggregation to join appeals with classes and exclude archived classes
  const aggregationPipeline = [
    {
      $lookup: {
        from: 'classes',
        localField: 'classId',
        foreignField: '_id',
        as: 'classInfo'
      }
    },
    {
      $match: {
        'classInfo.archived': { $ne: true }, // Exclude appeals from archived classes
        'status': status // Filter by status
      }
    },
    {
      $sort: { createdAt: -1 }
    }
  ];
  
  // Get total count for filtered appeals
  appealModel.aggregate([
    ...aggregationPipeline,
    { $count: "total" }
  ]).exec(function(err, countResult) {
    if (err) {
      console.error('Error counting filtered appeals:', err);
      return res.render('user/view-all-appeals', {
        appeals: [],
        message: "Error loading appeals: " + err.message,
        filterActive: true,
        currentFilter: status
      });
    }
    
    const totalAppeals = countResult.length > 0 ? countResult[0].total : 0;
    const totalPages = Math.ceil(totalAppeals / limit);
    
    // Find filtered appeals with pagination and class filtering
    appealModel.aggregate([
      ...aggregationPipeline,
      { $skip: skip },
      { $limit: limit }
    ]).exec(function(err, allAppeals) {
        if (err) {
          console.error('Error finding appeals:', err);
          return res.render('user/view-all-appeals', {
            appeals: [],
            message: "Error loading appeals: " + err.message,
            filterActive: true,
            currentFilter: status
          });
        }
        
        console.log('Found', allAppeals.length, 'appeals with status:', status, 'on page', page, 'of', totalPages);
        
        if (allAppeals.length === 0) {
          return res.render('user/view-all-appeals', {
            appeals: [],
            message: "No appeals found with status: " + status,
            filterActive: true,
            currentFilter: status,
            pagination: {
              currentPage: page,
              totalPages: totalPages,
              totalAppeals: totalAppeals,
              hasNextPage: false,
              hasPrevPage: false
            }
          });
        }
        
        // Process appeals to format class information (already joined via aggregation)
        const appealsWithClassInfo = allAppeals.map(appeal => {
          const classInfo = appeal.classInfo && appeal.classInfo.length > 0 ? appeal.classInfo[0] : null;
          return {
            ...appeal,
            classInfo: {
              name: classInfo ? classInfo.name : (appeal.className || 'Unknown Class'),
              owner: classInfo ? classInfo.owner : null,
              lecturerName: classInfo ? (classInfo.lecturerName || 'Unknown') : 'Unknown'
            }
          };
        });
        
        console.log('All filtered appeals processed, rendering page with', appealsWithClassInfo.length, 'appeals');
        
        res.render('user/view-all-appeals', {
          appeals: appealsWithClassInfo,
          filterActive: true,
          currentFilter: status,
          pagination: {
            currentPage: page,
            totalPages: totalPages,
            totalAppeals: totalAppeals,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
            nextPage: page + 1,
            prevPage: page - 1
          }
        });
      });
  });
});

// View appeal details (for programme leaders only) - allows viewing ANY appeal from ANY class
router.get('/appeal-details/:id', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, function (req, res, next) {
  console.log('=== VIEW APPEAL DETAILS (ALL APPEALS) ===');
  console.log('Appeal ID:', req.params.id);
  console.log('Programme Leader:', req.user.name);
  
  appealModel.findById(req.params.id, function(err, appeal) {
    if (err || !appeal) {
      console.log('Appeal not found:', err);
      return res.redirect('/user/view-all-appeals');
    }
    
    console.log('Found appeal for student:', appeal.studentName);
    console.log('Appeal class:', appeal.className);
    
    classModel.findById(appeal.classId, function(err, classroom) {
      if (err || !classroom) {
        console.log('Class not found for appeal');
        // Still render the appeal even if class info is missing
        return res.render('user/appeal-details', {
          appeal: appeal,
          user: req.user,
          isClassOwner: false, // Can't verify ownership if class not found
          canEdit: true // Don't allow editing if class verification fails
        });
      }
      
      // Check if this lecturer is the owner of the class
      var isClassOwner = (classroom.owner.toString() === req.user.id.toString());
      console.log('Is class owner:', isClassOwner);
      console.log('Class owner:', classroom.owner);
      console.log('Current lecturer:', req.user.id);
      
      res.render('user/appeal-details', {
        appeal: appeal,
        user: req.user,
        isClassOwner: isClassOwner,
        canEdit: true, // Only allow editing if the lecturer owns the class
        classInfo: {
          name: classroom.name,
          lecturerName: classroom.lecturerName || 'Unknown'
        }
      });
    });
  });
});

// Update appeal status (for programme leaders only)
router.post('/update-appeal-status/:id', isLoggedIn, function (req, res, next) {
  if (!roleUtils.isProgrammeLeader(req.user)) { // Only for programme leaders
    return res.redirect('/user/dashboard');
  }
  
  appealModel.findById(req.params.id, function(err, appeal) {
    if (err || !appeal) {
      return res.redirect('/user/view-all-appeals');
    }
    
    classModel.findById(appeal.classId, function(err, classroom) {
      if (err || !classroom) {
        return res.redirect('/user/view-all-appeals');
      }
      
      
      // Update appeal status
      appeal.status = req.body.status;
      appeal.response = req.body.response;
      appeal.respondedBy = req.user.id;
      appeal.updatedAt = Date.now();
      
      appeal.save(function(err) {
        if (err) {
          return res.render('user/appeal-details', {
            appeal: appeal,
            user: req.user,
            isClassOwner: true,
            message: "Error updating appeal: " + err.message
          });
        }
        
        // Send email notification to the student (only for final decisions, not recommendations)
        if (appeal.status === 'approved' || appeal.status === 'rejected') {
          userModel.findById(appeal.studentId, function(err, student) {
            if (!err && student) {
              var statusText = "";
              if (appeal.status === 'approved') {
                statusText = "approved";
              } else if (appeal.status === 'rejected') {
                statusText = "rejected";
              }
              
              var msg = "<h2>Dear " + student.name + ",</h2>" + 
              "<div style='font-size: 18px'>Your unbarring appeal for <strong>" + 
              appeal.className + "</strong> has been <strong>" + statusText + "</strong>.</div>" +
              "<div style='font-size: 16px; margin-top: 15px;'><strong>Response:</strong> " + appeal.response + "</div>";
              
              let notification = new MailSender(student.email, "Unbarring Appeal Status Update: " + appeal.className, msg);
              notification.send();
            }
          });
        }
        
        res.render('user/appeal-details', {
          appeal: appeal,
          user: req.user,
          isClassOwner: true,
          message: "Appeal updated successfully",
          success: true
        });
      });
    });
  });
});

//Functions for OTP (accessible only when not logged in)
router.get('/otp/:role', notLoggedIn, function (req, res, next) {
  req.session.role = req.params.role
  console.log(req.session.role)
  var messages = req.flash('error');
  res.render('user/otpRegistration', { messages: messages, hasErrors: messages.length > 0 });
});
router.post('/otp/:role', notLoggedIn, function (req, res, next) {
  var messages = [];
  if (!validateEmail(req.body.email)) {
    messages.push("Email Domain: @student.tarc.edu.my or @gmail.com required")
    res.render('user/otpRegistration', { messages: messages, hasErrors: messages.length > 0 });
  }
  else {
    userModel.findOne({ 'email': req.body.email }, function (err, user) {
      if (err) {
        console.log(err)
      }
      if (user) {
        messages.push("Email already in use ! Enter different email id");
        res.render('user/otpRegistration', { messages: messages, hasErrors: messages.length > 0 });
      }
      else {
        messages = req.flash('error');
        var otp = generateOTP();
        req.session.otp = otp
        req.session.otpExpires = Date.now() + 300000; // 5 minutes (300,000 milliseconds)
        req.session.verifiedEmail = req.body.email;
        
        // Professional OTP email template
        var msg = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
          <div style="background-color: #ffffff; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #2c3e50; margin: 0; font-size: 28px;">FaceAttend</h1>
              <p style="color: #7f8c8d; margin: 5px 0 0 0; font-size: 16px;">Real-Time Face Recognition
Student Attendance System</p>
            </div>
            
            <h2 style="color: #34495e; margin-bottom: 20px; font-size: 24px;">Account Verification Required</h2>
            
            <p style="color: #2c3e50; font-size: 16px; line-height: 1.6; margin-bottom: 20px;">
              Thank you for registering with FaceAttend. To complete your account setup, please verify your email address using the One-Time Password (OTP) below:
            </p>
            
            <div style="background-color: #3498db; color: white; padding: 20px; border-radius: 8px; text-align: center; margin: 30px 0;">
              <p style="margin: 0 0 10px 0; font-size: 16px; font-weight: normal;">Your Verification Code</p>
              <h1 style="margin: 0; font-size: 36px; font-weight: bold; letter-spacing: 3px;">${otp}</h1>
            </div>
            
            <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; border-radius: 5px; padding: 15px; margin: 20px 0;">
              <p style="margin: 0; color: #856404; font-size: 14px;">
                <strong>Important:</strong> This OTP is valid for 5 minutes and can only be used once. Please do not share this code with anyone.
              </p>
            </div>
            
            <p style="color: #2c3e50; font-size: 16px; line-height: 1.6; margin-bottom: 20px;">
              If you did not create an account with FaceAttend, please ignore this email and no action is required.
            </p>
            
            <hr style="border: none; border-top: 1px solid #ecf0f1; margin: 30px 0;">
            
            <div style="text-align: center; color: #7f8c8d; font-size: 14px;">
              <p style="margin: 0;">Best regards,<br><strong>FaceAttend Team</strong></p>
              <p style="margin: 10px 0 0 0;">This is an automated message, please do not reply to this email.</p>
            </div>
          </div>
        </div>
        `;
        
        let otp_mail = new MailSender(req.body.email, "FaceAttend - Account Verification Code", msg)
        
        // Handle email sending with proper error handling
        otp_mail.send().catch(err => {
          console.error('Email error:', err);
          console.log('==============================================');
          console.log(`FALLBACK OTP for ${req.body.email}: ${otp}`);
          console.log('==============================================');
        });
        
        res.render('user/otp', { messages: messages, hasErrors: messages.length > 0, verifyEmail: req.body.email })
      }
    });
  }
});

router.post('/verify/:role', notLoggedIn, function (req, res) {
  var input = {
    'emailInput': req.session.verifiedEmail,
  }
  req.session.filledformdata = input;
  var filledformdata = req.session.filledformdata;
  
  // Check if OTP has expired (5 minutes)
  if (!req.session.otpExpires || Date.now() > req.session.otpExpires) {
    // Clear expired OTP from session
    req.session.otp = undefined;
    req.session.otpExpires = undefined;
    req.session.verifiedEmail = undefined;
    res.render('user/otp', { 
      msg: 'OTP has expired. Please request a new one.',
      verifyEmail: req.body.email || '',
      expired: true 
    });
    return;
  }
  
  // Check if OTP matches
  if (req.body.otp == req.session.otp) {
    console.log(req.session.role)
    if (req.session.role == "student")
      res.render('user/register', { filledformdata: filledformdata });
    else
      res.render('user/teacher-register', { filledformdata: filledformdata });
  }
  else {
    res.render('user/otp', { 
      msg: 'OTP entered is incorrect',
      verifyEmail: req.session.verifiedEmail || ''
    });
  }
});

//Functions for logging in (accessible only when not logged in)
router.get('/login', notLoggedIn, function (req, res, next) {
  var messages = req.flash('error');
  res.render('user/login', { messages: messages, hasErrors: messages.length > 0 });
});
router.post('/login', notLoggedIn, passport.authenticate('local-login', {
  failureRedirect: '/user/login',
  failureFlash: true

}), function (req, res, next) {
  req.session.user = req.user
  if (req.session.oldurl) {
    var oldurl = req.session.oldurl;
    req.session.oldurl = null;
    res.redirect(oldurl);
  } else {
    // Redirect based on user role
    console.log('User login - who field:', req.user.who, 'type:', typeof req.user.who);
    if (req.user.who === '1' || req.user.who === 1) { // Student (check both string and number)
      console.log('Redirecting student to /classroom/userClasses');
      res.redirect('/classroom/userClasses');
    } else { // Lecturer or Programme Leader  
      console.log('Redirecting non-student to /user/dashboard');
      res.redirect('/user/dashboard');
    }
  }

});

//Functions for registering a new student (accessible only when not logged in)
router.get('/register/:role', notLoggedIn, function (req, res, next) {
  var messages = req.flash('error');
  if (req.session.filledformdata) {
    var filledformdata = req.session.filledformdata;
    req.session.filledformdata = undefined;
  }
  res.render('user/register', { messages: messages, hasErrors: messages.length > 0, filledformdata: filledformdata });
});
router.post('/register/:role', check, notLoggedIn, passport.authenticate('local-register', {
  failureRedirect: '/user/register/:role',
  failureFlash: true

}), function (req, res, next) {
  req.session.filledformdata = undefined;
  req.session.user = req.user;
  if (req.session.oldurl) {
    var oldurl = req.session.oldurl;
    req.session.oldurl = null;
    res.redirect(oldurl);
  } else {
    // Redirect based on user role (same logic as login)
    console.log('User registration - who field:', req.user.who, 'type:', typeof req.user.who);
    if (req.user.who === '1' || req.user.who === 1) { // Student (check both string and number)
      console.log('Redirecting student to /classroom/userClasses');
      res.redirect('/classroom/userClasses');
    } else { // Lecturer or Programme Leader  
      console.log('Redirecting non-student to /user/dashboard');
      res.redirect('/user/dashboard');
    }
  }

});

//Function for form fields 
function check(req, res, next) {
  var input = {
    'usernameInput': req.body.name,
    'class': req.body.class,
    'rollnumber': req.body.rollnumber,
    'emailInput': req.body.email,
  }
  req.session.filledformdata = input;

  next();
}
//Functions for registering a new teacher (accessible only when not logged in)
router.get('/teacher-register/:role', notLoggedIn, function (req, res, next) {
  var messages = req.flash('error');
  if (req.session.filledformdata) {
    var filledformdata = req.session.filledformdata;
    req.session.filledformdata = undefined;
  }
  res.render('user/teacher-register', { messages: messages, hasErrors: messages.length > 0, filledformdata: filledformdata });
});
router.post('/teacher-register/:role', check, notLoggedIn, passport.authenticate('local-register', {
  failureRedirect: '/user/teacher-register/:role',
  failureFlash: true

}), function (req, res, next) {
  req.session.filledformdata = undefined;
  req.session.user = req.user
  if (req.session.oldurl) {
    var oldurl = req.session.oldurl;
    req.session.oldurl = null;
    res.redirect(oldurl);
  } else {
    res.redirect('/user/dashboard');
  }

});

// Route to get the latest OTP
router.get('/latest-otp', function(req, res) {
  const fs = require('fs');
  const path = require('path');
  const logPath = path.join(__dirname, '../otp_logs.txt');
  
  try {
    if (fs.existsSync(logPath)) {
      const content = fs.readFileSync(logPath, 'utf8');
      const lines = content.trim().split('\n');
      const lastLine = lines[lines.length - 1];
      const otpMatch = lastLine.match(/OTP: (\d+)/);
      
      if (otpMatch && otpMatch[1]) {
        res.json({ success: true, otp: otpMatch[1] });
      } else {
        res.json({ success: false, message: 'No OTP found in log file' });
      }
    } else {
      res.json({ success: false, message: 'Log file does not exist yet' });
    }
  } catch (error) {
    console.error('Error reading OTP log:', error);
    res.json({ success: false, message: 'Error reading OTP log', error: error.message });
  }
});

// Forgot Password Routes
router.get('/forgot-password', notLoggedIn, function(req, res) {
  res.render('user/forgot-password', {
    hasErrors: req.session.hasErrors,
    messages: req.session.errors,
    successMsg: req.session.successMsg
  });
  req.session.errors = null;
  req.session.hasErrors = false;
  req.session.successMsg = null;
});

router.post('/forgot-password', notLoggedIn, function(req, res) {
  const email = req.body.email;
  
  // Validate email
  if (!validateEmail(email)) {
    req.session.hasErrors = true;
    req.session.errors = ['Please enter a valid email address.'];
    return res.redirect('/user/forgot-password');
  }
  
  // Check if user exists
  User.findOne({ email: email }, function(err, user) {
    if (err) {
      console.log(err);
      req.session.hasErrors = true;
      req.session.errors = ['An error occurred. Please try again.'];
      return res.redirect('/user/forgot-password');
    }
    
    if (!user) {
      req.session.hasErrors = true;
      req.session.errors = ['No account exists with this email address.'];
      return res.redirect('/user/forgot-password');
    }
    
    // Generate OTP
    const otp = generateOTP();
    
    // Save OTP to user record
    user.resetPasswordOTP = otp;
    user.resetPasswordExpires = Date.now() + 300000; // 5 minutes
    
    user.save(function(err) {
      if (err) {
        console.log(err);
        req.session.hasErrors = true;
        req.session.errors = ['An error occurred. Please try again.'];
        return res.redirect('/user/forgot-password');
      }
      
      // Send OTP via email with professional template
      const resetEmailContent = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
        <div style="background-color: #ffffff; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #2c3e50; margin: 0; font-size: 28px;">FaceAttend</h1>
            <p style="color: #7f8c8d; margin: 5px 0 0 0; font-size: 16px;">Real-Time Face Recognition Student Attendance System</p>
          </div>
          
          <h2 style="color: #e74c3c; margin-bottom: 20px; font-size: 24px;">Password Reset Request</h2>
          
          <p style="color: #2c3e50; font-size: 16px; line-height: 1.6; margin-bottom: 20px;">
            We received a request to reset the password for your FaceAttend account associated with this email address. Use the verification code below to proceed with resetting your password:
          </p>
          
          <div style="background-color: #e74c3c; color: white; padding: 20px; border-radius: 8px; text-align: center; margin: 30px 0;">
            <p style="margin: 0 0 10px 0; font-size: 16px; font-weight: normal;">Password Reset Code</p>
            <h1 style="margin: 0; font-size: 36px; font-weight: bold; letter-spacing: 3px;">${otp}</h1>
          </div>
          
          <div style="background-color: #f8d7da; border: 1px solid #f5c6cb; border-radius: 5px; padding: 15px; margin: 20px 0;">
            <p style="margin: 0; color: #721c24; font-size: 14px;">
              <strong>Security Notice:</strong> This code expires in 5 minutes and can only be used once. For your security, please do not share this code with anyone.
            </p>
          </div>
          
          <div style="background-color: #d1ecf1; border: 1px solid #bee5eb; border-radius: 5px; padding: 15px; margin: 20px 0;">
            <p style="margin: 0; color: #0c5460; font-size: 14px;">
              <strong>Didn't request this?</strong> If you did not request a password reset, please ignore this email. Your account remains secure and no changes have been made.
            </p>
          </div>
          
          <p style="color: #2c3e50; font-size: 16px; line-height: 1.6; margin-bottom: 20px;">
            For your account security, we recommend using a strong password that includes a combination of letters, numbers, and special characters.
          </p>
          
          <hr style="border: none; border-top: 1px solid #ecf0f1; margin: 30px 0;">
          
          <div style="text-align: center; color: #7f8c8d; font-size: 14px;">
            <p style="margin: 0;">Best regards,<br><strong>FaceAttend Security Team</strong></p>
            <p style="margin: 10px 0 0 0;">This is an automated security message, please do not reply to this email.</p>
          </div>
        </div>
      </div>
      `;
      
      const mail = new MailSender();
      mail.sendMail(email, "FaceAttend - Password Reset Verification Code", resetEmailContent
      ).then(() => {
        // Don't set success message, just render the OTP verification page
        res.render('user/verify-reset-otp', { email: email });
      }).catch(err => {
        console.log(err);
        // Display OTP in console for testing purposes
        console.log('==============================================');
        console.log(`FALLBACK OTP for ${email}: ${otp}`);
        console.log('==============================================');
        
        // Still allow the process to continue despite email failure, but don't show the success message
        res.render('user/verify-reset-otp', { email: email });
      });
    });
  });
});

router.get('/verify-reset-otp', notLoggedIn, function(req, res) {
  const email = req.query.email;
  if (!email) {
    return res.redirect('/user/forgot-password');
  }
  
  res.render('user/verify-reset-otp', {
    email: email,
    hasErrors: req.session.hasErrors,
    messages: req.session.errors
  });
  req.session.errors = null;
  req.session.hasErrors = false;
});

router.post('/verify-reset-otp', notLoggedIn, function(req, res) {
  const email = req.body.email;
  const otp = req.body.otp;
  
  if (!email || !otp) {
    req.session.hasErrors = true;
    req.session.errors = ['Invalid request. Please try again.'];
    return res.redirect('/user/forgot-password');
  }
  
  // Verify OTP
  User.findOne({
    email: email,
    resetPasswordOTP: otp,
    resetPasswordExpires: { $gt: Date.now() }
  }, function(err, user) {
    if (err) {
      console.log(err);
      req.session.hasErrors = true;
      req.session.errors = ['An error occurred. Please try again.'];
      return res.redirect('/user/verify-reset-otp?email=' + email);
    }
    
    if (!user) {
      req.session.hasErrors = true;
      req.session.errors = ['Invalid or expired OTP. Please try again.'];
      return res.redirect('/user/verify-reset-otp?email=' + email);
    }
    
    // Generate reset token
    const resetToken = require('crypto').randomBytes(32).toString('hex');
    user.resetPasswordToken = resetToken;
    
    user.save(function(err) {
      if (err) {
        console.log(err);
        req.session.hasErrors = true;
        req.session.errors = ['An error occurred. Please try again.'];
        return res.redirect('/user/verify-reset-otp?email=' + email);
      }
      
      res.render('user/reset-password', {
        email: email,
        resetToken: resetToken
      });
    });
  });
});

router.get('/reset-password', notLoggedIn, function(req, res) {
  const email = req.query.email;
  const resetToken = req.query.token;
  
  if (!email || !resetToken) {
    return res.redirect('/user/forgot-password');
  }
  
  // Verify token
  User.findOne({
    email: email,
    resetPasswordToken: resetToken,
    resetPasswordExpires: { $gt: Date.now() }
  }, function(err, user) {
    if (err || !user) {
      req.session.hasErrors = true;
      req.session.errors = ['Invalid or expired reset link. Please try again.'];
      return res.redirect('/user/forgot-password');
    }
    
    res.render('user/reset-password', {
      email: email,
      resetToken: resetToken,
      hasErrors: req.session.hasErrors,
      messages: req.session.errors
    });
    req.session.errors = null;
    req.session.hasErrors = false;
  });
});

router.post('/reset-password', notLoggedIn, function(req, res) {
  const email = req.body.email;
  const resetToken = req.body.resetToken;
  const password = req.body.password;
  const confirmPassword = req.body.confirmPassword;
  
  if (!email || !resetToken || !password || !confirmPassword) {
    req.session.hasErrors = true;
    req.session.errors = ['All fields are required.'];
    return res.redirect('/user/reset-password?email=' + email + '&token=' + resetToken);
  }
  
  if (password !== confirmPassword) {
    req.session.hasErrors = true;
    req.session.errors = ['Passwords do not match.'];
    return res.redirect('/user/reset-password?email=' + email + '&token=' + resetToken);
  }
  
  // Validate password strength
  const passwordErrors = [];
  if (password.length < 6) {
    passwordErrors.push('Your password must be at least 6 characters.');
  }
  if (password.length > 15) {
    passwordErrors.push('Your password must be at most 15 characters.');
  }
  if (!/[A-Z]/.test(password)) {
    passwordErrors.push('Your password must contain at least one uppercase letter.');
  }
  if (!/[a-z]/.test(password)) {
    passwordErrors.push('Your password must contain at least one lowercase letter.');
  }
  if (!/\d/.test(password)) {
    passwordErrors.push('Your password must contain at least one digit.');
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    passwordErrors.push('Your password must contain at least one special character.');
  }
  
  if (passwordErrors.length > 0) {
    req.session.hasErrors = true;
    req.session.errors = passwordErrors;
    return res.redirect('/user/reset-password?email=' + email + '&token=' + resetToken);
  }
  
  // Find user and update password
  User.findOne({
    email: email,
    resetPasswordToken: resetToken,
    resetPasswordExpires: { $gt: Date.now() }
  }, function(err, user) {
    if (err || !user) {
      req.session.hasErrors = true;
      req.session.errors = ['Invalid or expired reset link. Please try again.'];
      return res.redirect('/user/forgot-password');
    }
    
    // Update password
    user.password = user.encryptPassword(password);
    user.resetPasswordToken = undefined;
    user.resetPasswordOTP = undefined;
    user.resetPasswordExpires = undefined;
    
    user.save(function(err) {
      if (err) {
        console.log(err);
        req.session.hasErrors = true;
        req.session.errors = ['An error occurred. Please try again.'];
        return res.redirect('/user/reset-password?email=' + email + '&token=' + resetToken);
      }
      
      // Render login page directly with success message instead of redirecting
      res.render('user/login', {
        successMsg: 'Success! Your password has been updated successfully. You can now log in with your new password.'
      });
    });
  });
});




// Route to manually mark a student as "On Leave" for a specific date
router.post('/mark-on-leave', isLoggedIn, async function(req, res) {
  try {
    // Only allow teachers to access this route
    if (req.user.who !== "0") {
      return res.status(403).json({ success: false, error: 'Unauthorized' });
    }

    const { studentId, classId, attendanceDate } = req.body;

    // Validate inputs
    if (!studentId || !classId || !attendanceDate) {
      return res.status(400).json({ success: false, error: 'Missing required fields' });
    }

    // Verify teacher owns the class
    const classInfo = await classModel.findById(classId);
    if (!classInfo || !classInfo.owner.equals(req.user._id)) {
      return res.status(403).json({ success: false, error: 'Unauthorized to modify this class' });
    }

    // Get student info
    const student = await userModel.findById(studentId);
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student not found' });
    }

    // Create consistent date format using current time for manual attendance
    const currentTime = new Date(); // Use current time instead of attendanceDate
    const requestedDate = new Date(attendanceDate); // Parse requested date for day/month/year only
    
    // Use requested date for day/month/year but current time for hour/minute/second
    const day = requestedDate.getDate().toString().padStart(2, '0');
    const month = (requestedDate.getMonth() + 1).toString().padStart(2, '0');
    const year = requestedDate.getFullYear();
    const dayName = requestedDate.toLocaleDateString('en-US', { weekday: 'short' }); // 3-letter day
    
    const hours = currentTime.getHours();
    const minutes = currentTime.getMinutes().toString().padStart(2, '0');
    const seconds = currentTime.getSeconds().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const hours12 = hours % 12 || 12;
    const timeStr = `${hours12}:${minutes}:${seconds} ${ampm}`;
    
    const formattedDate = `${day}/${month}/${year} (${dayName}) ${timeStr}`;

    // Find or create attendance record for this date and class
    let attendanceRecord = await recordModel.findOne({
      'data.Class': classId.toString(),
      AttendanceRecord: formattedDate
    });

    if (!attendanceRecord) {
      // Create new attendance record
      attendanceRecord = new recordModel({
        AttendanceRecord: formattedDate,
        owner: req.user._id.toString(),
        data: {
          Name: [student.name],
          RollNo: [parseInt(student.rollnumber)],
          Time: ['On Leave'],
          Class: [classId.toString()],
          Status: ['On Leave']
        }
      });
    } else {
      // Update existing record
      const nameIndex = attendanceRecord.data.Name ? attendanceRecord.data.Name.indexOf(student.name) : -1;
      const rollIndex = attendanceRecord.data.RollNo ? attendanceRecord.data.RollNo.indexOf(parseInt(student.rollnumber)) : -1;
      
      if (nameIndex !== -1 || rollIndex !== -1) {
        // Student already in record, update status
        const index = nameIndex !== -1 ? nameIndex : rollIndex;
        if (!attendanceRecord.data.Status) {
          attendanceRecord.data.Status = new Array(attendanceRecord.data.Name.length).fill('Present');
        }
        attendanceRecord.data.Status[index] = 'On Leave';
        attendanceRecord.data.Time[index] = 'On Leave';
      } else {
        // Add student to record
        if (!attendanceRecord.data.Name) attendanceRecord.data.Name = [];
        if (!attendanceRecord.data.RollNo) attendanceRecord.data.RollNo = [];
        if (!attendanceRecord.data.Time) attendanceRecord.data.Time = [];
        if (!attendanceRecord.data.Status) attendanceRecord.data.Status = [];
        
        attendanceRecord.data.Name.push(student.name);
        attendanceRecord.data.RollNo.push(parseInt(student.rollnumber));
        attendanceRecord.data.Time.push('On Leave');
        attendanceRecord.data.Status.push('On Leave');
      }
    }

    await attendanceRecord.save();

    res.json({ 
      success: true, 
      message: `${student.name} marked as On Leave for ${formattedDate}` 
    });

  } catch (error) {
    console.error('Error marking student on leave:', error);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// Helper function to delete user account
function deleteUserAccount(userId, req, res) {
  // Delete user's uploaded images
  imgModel.deleteMany({ 'user': userId }, function(err) {
    if (err) console.error('Error deleting user images:', err);
    
    // Delete the user account
    userModel.findByIdAndDelete(userId, function(err) {
      if (err) {
        console.error('Error deleting user:', err);
        return res.redirect('/user/profile?error=delete_failed');
      }
      
      // Logout user and redirect to homepage
      req.logout();
      res.redirect('/?message=account_deleted');
    });
  });
}



// Route to view own replacement requests
router.get('/own-requests', isLoggedIn, async function(req, res) {
  try {
    console.log('=== OWN REQUESTS DEBUG ===');
    console.log('User authenticated:', !!req.user);
    console.log('User ID:', req.user ? req.user._id : 'Not logged in');
    console.log('User who:', req.user ? req.user.who : 'N/A');
    console.log('User name:', req.user ? req.user.name : 'N/A');
    
    // Get all replacement requests by the current user
    const ownRequests = await classReplacementModel.find({ 
      requestedBy: req.user._id 
    }).sort({ createdAt: -1 });
    
    console.log('Found', ownRequests.length, 'own requests');
    
    // Format the data for display
    const formattedRequests = ownRequests.map(request => ({
      _id: request._id,
      originalSlotId: request.originalSlotId,
      subject: request.subject,
      originalDate: request.originalDate.toLocaleDateString(),
      originalTime: `${request.originalStartTime} - ${request.originalEndTime}`,
      originalLocation: request.originalLocation,
      newDate: request.newDate.toLocaleDateString(),
      newTime: `${request.newStartTime} - ${request.newEndTime}`,
      newLocation: request.newLocation,
      reason: request.reason,
      status: request.status,
      statusBadgeClass: getStatusBadgeClass(request.status),
      submittedDate: request.createdAt.toLocaleDateString(),
      reviewedBy: request.reviewedByName,
      reviewDate: request.reviewDate ? request.reviewDate.toLocaleDateString() : null,
      reviewComments: request.reviewComments
    }));
    
    console.log('Rendering own-requests page...');
    res.render('user/own-requests', {
      title: 'My Replacement Requests',
      user: req.user,
      requests: formattedRequests
    });
    
  } catch (error) {
    console.error('Error loading own requests:', error);
    res.render('user/own-requests', {
      title: 'My Replacement Requests',
      user: req.user,
      requests: [],
      error: 'Error loading your requests'
    });
  }
});

// Route to view all replacement requests (for approval)
router.get('/replacement-requests', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async function(req, res) {
  try {
    console.log('=== REPLACEMENT REQUESTS DEBUG ===');
    console.log('User authenticated:', !!req.user);
    console.log('User ID:', req.user ? req.user._id : 'Not logged in');
    console.log('User who:', req.user ? req.user.who : 'N/A');
    console.log('User name:', req.user ? req.user.name : 'N/A');
    
    // Get all replacement requests
    const allRequests = await classReplacementModel.find({})
      .populate('requestedBy', 'name email')
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 });
    
    console.log('Found', allRequests.length, 'total requests');
    
    // Format the data for display
    const formattedRequests = allRequests.map(request => ({
      _id: request._id,
      originalSlotId: request.originalSlotId,
      subject: request.subject,
      originalDate: request.originalDate.toLocaleDateString(),
      originalTime: `${request.originalStartTime} - ${request.originalEndTime}`,
      originalLocation: request.originalLocation,
      newDate: request.newDate.toLocaleDateString(),
      newTime: `${request.newStartTime} - ${request.newEndTime}`,
      newLocation: request.newLocation,
      reason: request.reason,
      status: request.status,
      statusBadgeClass: getStatusBadgeClass(request.status),
      requestedByName: request.requestedByName,
      submittedDate: request.createdAt.toLocaleDateString(),
      reviewedBy: request.reviewedByName,
      reviewDate: request.reviewDate ? request.reviewDate.toLocaleDateString() : null,
      reviewComments: request.reviewComments,
      canApprove: request.status === 'pending'
    }));
    
    console.log('Rendering replacement-requests page...');
    res.render('user/replacement-requests', {
      title: 'All Replacement Requests',
      user: req.user,
      requests: formattedRequests
    });
    
  } catch (error) {
    console.error('Error loading replacement requests:', error);
    res.render('user/replacement-requests', {
      title: 'All Replacement Requests',
      user: req.user,
      requests: [],
      error: 'Error loading replacement requests'
    });
  }
});

// Main replacement requests approval endpoint
router.post('/replacement-requests', isLoggedIn, async function(req, res) {
  console.log('=== REPLACEMENT REQUESTS APPROVAL ===');
  console.log('User authenticated:', !!req.user);
  console.log('User ID:', req.user ? req.user._id : 'Not logged in');
  console.log('User who:', req.user ? req.user.who : 'N/A');
  console.log('Request body:', req.body);
  
  try {
    // Check if user is a teacher (who = "0")
    if (!roleUtils.hasLecturerAccess(req.user)) {
      return res.status(403).json({
        success: false,
        error: 'Only teachers can approve replacement requests'
      });
    }
    
    const { requestId, action, comments } = req.body;
    
    // Validate required fields
    if (!requestId || !action) {
      return res.status(400).json({
        success: false,
        error: 'Request ID and action are required'
      });
    }
    
    // Validate action
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid action. Must be "approve" or "reject"'
      });
    }
    
    console.log('Finding replacement request with ID:', requestId);
    const request = await classReplacementModel.findById(requestId);
    
    if (!request) {
      console.log('Replacement request not found');
      return res.status(404).json({
        success: false,
        error: 'Replacement request not found'
      });
    }
    
    if (request.status !== 'pending') {
      console.log('Request already reviewed, current status:', request.status);
      return res.status(400).json({
        success: false,
        error: 'This request has already been reviewed'
      });
    }
    
    // If rejecting, just update the status
    if (action === 'reject') {
      request.status = 'rejected';
      request.reviewedBy = req.user._id;
      request.reviewedByName = req.user.name || req.user.username;
      request.reviewDate = new Date();
      if (comments) {
        request.reviewComments = comments;
      }
      
      console.log('Rejecting request');
      const updatedRequest = await request.save();
      
      return res.json({
        success: true,
        data: updatedRequest,
        message: 'Request rejected successfully'
      });
    }
    
    // For approval, check for slot clashes first
    if (action === 'approve') {
      console.log('Checking for slot clashes before approval...');
      
      // Check if the new slot will clash with existing slots
      const clashResult = await api.checkSlotClash(
        request.newDate,
        request.newStartTime,
        request.newEndTime,
        request.newLocation,
        null // Don't exclude any slots during clash check
      );
      
      if (clashResult.hasClash) {
        console.log('Slot clash detected:', clashResult.message);
        return res.status(409).json({
          success: false,
          error: 'Cannot approve request due to slot clash',
          clashDetails: clashResult.message,
          suggestion: 'Please reject this request and ask the teacher to choose a different time or location.'
        });
      }
      
      console.log('No slot clashes detected, proceeding with approval...');
      
      // Find the original slot using the originalSlotId
      const originalSlot = await api.getTimetableSlotBySlotId(request.originalSlotId);
      
      if (!originalSlot) {
        console.log('Original slot not found:', request.originalSlotId);
        return res.status(404).json({
          success: false,
          error: 'Original slot not found. Cannot process replacement.'
        });
      }
      
      console.log('Original slot found:', originalSlot.slotId);
      
      // Calculate which week the new slot should be in
      // Get the timetable information from the original slot
      const timetableId = originalSlot.timetableId;
      const timetable = await api.getTimetableById(timetableId);
      
      if (!timetable) {
        console.log('Timetable not found for original slot');
        return res.status(404).json({
          success: false,
          error: 'Timetable not found. Cannot process replacement.'
        });
      }
      
      // Calculate the week number for the new date
      const newWeekNumber = await calculateWeekNumber(request.newDate, timetable);
      console.log('Calculated week number for new slot:', newWeekNumber);
      
      // Create the new slot data
      const newSlotData = {
        subject: originalSlot.subject,
        startTime: request.newStartTime,
        endTime: request.newEndTime,
        location: request.newLocation,
        teacherName: originalSlot.teacherName || '',
        type: originalSlot.type || 'Lecture',
        date: request.newDate,
        teacherId: originalSlot.teacherId,
        classId: originalSlot.classId,
        isRecurring: false // Replacement slots are typically not recurring
      };
      
      // Delete the original slot (soft delete by setting isActive = false)
      console.log('Deleting original slot...');
      await api.deleteTimetableSlot(originalSlot._id);
      
      // Create the new slot
      console.log('Creating new slot...');
      const newSlot = await api.addSlotToWeek(timetableId, newWeekNumber, newSlotData);
      
      // Update the replacement request status
      request.status = 'approved';
      request.reviewedBy = req.user._id;
      request.reviewedByName = req.user.name || req.user.username;
      request.reviewDate = new Date();
      if (comments) {
        request.reviewComments = comments;
      }
      
      console.log('Saving approved request...');
      const updatedRequest = await request.save();
      
      console.log('Request approved successfully');
      return res.json({
        success: true,
        data: updatedRequest,
        message: 'Request approved successfully. Original slot deleted and new slot created.',
        originalSlotDeleted: originalSlot._id,
        newSlotCreated: newSlot._id
      });
    }
    
  } catch (error) {
    console.error('Error processing replacement request:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error while processing request: ' + error.message
    });
  }
});

// Helper function to calculate week number based on date and timetable
async function calculateWeekNumber(targetDate, timetable) {
  try {
    console.log('=== CALCULATE WEEK NUMBER ===');
    console.log('Target date:', targetDate);
    console.log('Using timetable:', timetable._id);
    
    // Use the specific timetable that the original slot belongs to
    const TimetableSlot = require('../models/timetableNew').TimetableSlot;
    
    let referenceSlot = null;
    let referenceWeekNumber = 1;
    
    // Try to find a slot starting from Week 1, then Week 2, Week 3, etc. from the SAME timetable
    for (let weekNum = 1; weekNum <= timetable.totalWeeks; weekNum++) {
      referenceSlot = await TimetableSlot.findOne({ 
        timetableId: timetable._id, 
        weekNumber: weekNum, 
        isActive: true 
      }).sort({ date: 1 });
      
      if (referenceSlot) {
        referenceWeekNumber = weekNum;
        console.log(`Found reference slot in Week ${weekNum} from timetable ${timetable._id}:`, referenceSlot.date.toDateString());
        break;
      }
    }
    
    if (!referenceSlot) {
      console.log('No slots found in any week, defaulting to week 1');
      return 1;
    }
    
    // Use the found reference slot date to calculate the Monday of that week
    const referenceDate = new Date(referenceSlot.date);
    const dayOfWeek = referenceDate.getDay(); // 0 = Sunday, 1 = Monday, etc.
    
    // Calculate how many days to subtract to get to Monday (1)
    const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    
    const referenceMonday = new Date(referenceDate);
    referenceMonday.setDate(referenceDate.getDate() - daysToMonday);
    referenceMonday.setHours(0, 0, 0, 0);
    
    console.log('Reference Monday:', referenceMonday.toDateString());
    
    // Calculate what Week 1 Monday would be based on the reference slot
    const week1Monday = new Date(referenceMonday);
    week1Monday.setDate(referenceMonday.getDate() - ((referenceWeekNumber - 1) * 7));
    
    console.log('Calculated Week 1 Monday:', week1Monday.toDateString());
    
    // Calculate the difference in days from Week 1 Monday to target date
    const targetDateObj = new Date(targetDate);
    const timeDiff = targetDateObj.getTime() - week1Monday.getTime();
    const dayDiff = Math.floor(timeDiff / (1000 * 60 * 60 * 24));
    
    console.log('Day difference from Week 1 Monday:', dayDiff);
    
    // Calculate week number (1-based)
    const rawWeekNumber = Math.floor(dayDiff / 7) + 1;
    
    console.log('Raw week number:', rawWeekNumber);
    
    // Keep the week number within the timetable range using cycle
    let finalWeekNumber;
    
    if (rawWeekNumber < 1) {
      // If before week 1, cycle from the end
      const cycleWeek = ((rawWeekNumber - 1) % timetable.totalWeeks) + timetable.totalWeeks + 1;
      finalWeekNumber = cycleWeek;
    } else if (rawWeekNumber > timetable.totalWeeks) {
      // If after last week, cycle from the beginning
      const cycleWeek = ((rawWeekNumber - 1) % timetable.totalWeeks) + 1;
      finalWeekNumber = cycleWeek;
    } else {
      finalWeekNumber = rawWeekNumber;
    }
    
    console.log('Final week number:', finalWeekNumber);
    console.log('========================');
    
    return finalWeekNumber;
  } catch (error) {
    console.error('Error calculating week number:', error);
    return 1; // Default to week 1 if calculation fails
  }
}

// Helper function to get status badge class
function getStatusBadgeClass(status) {
  switch (status) {
    case 'pending':
      return 'badge-warning';
    case 'approved':
      return 'badge-success';
    case 'rejected':
      return 'badge-danger';
    default:
      return 'badge-secondary';
  }
}



// Helper function to get status badge class
function getStatusBadgeClass(status) {
  switch(status) {
    case 'approved':
      return 'badge-success';
    case 'rejected':
      return 'badge-danger';
    case 'pending':
    default:
      return 'badge-warning';
  }
}

// Catch-all route for unmatched user routes - must be LAST route
router.get('*', function(req, res, next) {
  const error = new Error('Page not found');
  error.status = 404;
  next(error);
});

module.exports = router;

function isLoggedIn(req, res, next) {
  if (req.isAuthenticated()) {
    return next();
  }
  res.redirect('/user/login');
}
function notLoggedIn(req, res, next) {
  if (!req.isAuthenticated()) {
    return next();
  }
  res.redirect('/');
}

function generateOTP() {
  var otp = Math.random();
  otp = otp * 1000000;
  otp = parseInt(otp);
  console.log("========== GENERATED OTP ==========");
  console.log("OTP: " + otp);
  console.log("===================================");
  
  // Save OTP to a file for later retrieval
  const fs = require('fs');
  const path = require('path');
  const logPath = path.join(__dirname, '../otp_logs.txt');
  const timestamp = new Date().toISOString();
  const logEntry = `${timestamp} - OTP: ${otp}\n`;
  
  fs.appendFileSync(logPath, logEntry);
  
  return otp;
}

function validateEmail(email) {
  var re = /^(([^<>()[\]\\.,;:\s@\"]+(\.[^<>()[\]\\.,;:\s@\"]+)*)|(\".+\"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
  if (re.test(email)) {
    if (email.indexOf("@student.tarc.edu.my", email.length - "@student.tarc.edu.my".length) !== -1 || 
        email.indexOf("@gmail.com", email.length - "@gmail.com".length) !== -1) {
      return 1
    }
  }
}

// Time validation helper function for timetable slots
function validateTimeRange(startTime, endTime) {
  // Parse time strings to get hours and minutes
  const parseTime = (timeString) => {
    const [hours, minutes] = timeString.split(':').map(Number);
    return { hours, minutes, totalMinutes: hours * 60 + minutes };
  };

  const start = parseTime(startTime);
  const end = parseTime(endTime);

  // Define allowed time range: 9:00 AM (09:00) to 8:00 PM (20:00)
  const earliestTime = 9 * 60; // 9:00 AM in minutes
  const latestTime = 20 * 60;  // 8:00 PM in minutes

  // Collect all validation errors
  const errors = [];

  // Validate start time is within allowed range
  if (start.totalMinutes < earliestTime) {
    errors.push('Start time cannot be before 9:00 AM');
  } else if (start.totalMinutes >= latestTime) {
    errors.push('Start time cannot be at or after 8:00 PM');
  }

  // Validate end time is within allowed range
  if (end.totalMinutes < earliestTime) {
    errors.push('End time cannot be before 9:00 AM');
  } else if (end.totalMinutes > latestTime) {
    errors.push('End time cannot be after 8:00 PM');
  }

  // Validate that end time is after start time (only if both times are valid)
  if (errors.length === 0 && end.totalMinutes <= start.totalMinutes) {
    errors.push('End time must be after start time');
  }

  // Return validation result
  if (errors.length > 0) {
    return {
      valid: false,
      error: errors.join('. ')
    };
  }

  return { valid: true };
}
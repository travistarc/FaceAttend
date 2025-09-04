var express = require('express');
var router = express.Router();
var passport = require('passport');
var mongoose = require('mongoose');
var userModel = require('../models/user');
var classModel = require('../models/class');
var leaveModel = require('../models/leave');
var Course = require('../models/course');

var recordModel = require('../models/record');
var barringStatusModel = require('../models/barringStatus');
var barringStatusModel = require('../models/barringStatus');
var User = require('../models/user');
var AttendanceSession = require('../models/attendanceSession');
var multer = require('multer');
var api = require('../api/api')
const roleUtils = require('../utils/roleUtils');
const fileValidation = require('../utils/fileValidation');
var appealModel = require('../models/appeal');
const { validateObjectId, validateMultipleObjectIds, safeFind } = require('../utils/validateObjectId');
const { requireLecturerAccess, requireStudentAccess, requireAuthentication } = require('../utils/authMiddleware');
const clipboardy = require('clipboardy');
const MailSender = require('../mail')
var useragent = require('express-useragent');
var path = require('path');
var fs = require('fs');
var AttendanceSession = require('../models/attendanceSession');
const axios = require('axios');

const request = require('request');
const session = require('express-session');

let totalClasses = 0
let totalStudents = 0

var android_path

// Configure storage for appeal documents
var uploadsDir = path.join(__dirname, '../public/uploads/appeals');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for file uploads
var storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

var upload = multer({ 
  storage: storage,
  fileFilter: fileValidation.createFileFilter('APPEAL_DOCUMENT'),
  limits: fileValidation.createLimits('APPEAL_DOCUMENT')
});

//Function that calculates the total classes and total students in the system
function calc(id) {
    classModel.countDocuments({ "owner": id, "archived": { $ne: true } }, function (err, count) {
        totalClasses = count
    })
    userModel.countDocuments({ who: "1" }, function (err, count) {
        totalStudents = count
    })
}

//Get classrooms of a student
router.get('/userClasses', isLoggedIn, function (req, res, next) {
    errorMsg = ""
    successMsg = ""
    if (req.session.errorMsg || req.session.successMsg) {
        errorMsg = req.session.errorMsg
        successMsg = req.session.successMsg
        req.session.errorMsg = undefined
        req.session.successMsg = undefined
    }
    
    // Check if user should see profile tip first (before other validations)
    console.log('DEBUG: req.user:', req.user ? {
        _id: req.user._id,
        email: req.user.email,
        who: req.user.who,
        hasSeenProfileTip: req.user.hasSeenProfileTip
    } : 'No user');
    console.log('DEBUG: req.session.showProfileTip:', req.session.showProfileTip);
    
    const showProfileTip = !req.user.hasSeenProfileTip || req.session.showProfileTip || false;
    console.log('DEBUG: showProfileTip calculated as:', showProfileTip);
    
    req.session.showProfileTip = undefined; // Clear the session flag
    
    // Check if user is a student
    if (!req.user || req.user.who !== '1') {
        return res.render('classroom/user-classes', {
            user: req.user,
            totClass: 0,
            classrooms: [],
            attendance: [],
            totLec: 0,
            totStuClass: 0,
            errorMsg: "Access denied. Student permissions required.",
            successMsg: successMsg,
            showProfileTip: showProfileTip
        });
    }
    
    calc(req.user.id)
    if (req.user.who == "1") {
        var obj = api.forUserClasses(req.user._id)
        obj.then(ob => {
            for (i = 0; i < ob.classes.length; i++) {
                var classroom = ob.classes[i]
                if (classroom.studentDetails) {
                    for (j = 0; j < classroom.studentDetails.length; j++) {
                        var student = classroom.studentDetails[j]
                        // Match by roll number (more reliable than name)
                        if (student.rollnumber == req.user.rollnumber) {
                            ob.classes[i].studentDetails = student
                            break
                        }
                    }
                }
                else{
                    ob.classes.splice(i,1)
                    continue
                }
            }
            
            res.render('classroom/user-classes', {
                user: req.user,
                totClass: totalClasses,
                classrooms: ob.classes,
                attendance: ob.attendance,
                totLec: ob.totalLecs,
                totStuClass: ob.classes.length,
                errorMsg: errorMsg,
                successMsg: successMsg,
                showProfileTip: showProfileTip
            });
        })
    }
});

/*Get defaulter classes for a student*/
router.get('/defaulterClasses', isLoggedIn, roleUtils.requireStudentAccessStrict, async function (req, res, next) {
    try {
        // Check simple barring status
        const barringStatus = await barringStatusModel.findOne({});

        // If barring is not released, show message
        if (!barringStatus || !barringStatus.isReleased) {
            return res.render('classroom/defaulterClasses', {
                barringNotReleased: true,
                user: req.user
            });
        }

        calc(req.user.id)
        defaultersList = [];
        if (req.user.who == "1") {
            var obj = api.forUserClasses(req.user._id)
            obj.then(ob => {
                let defaulterClassCount = 0;
                let processedCount = 0;
                
                // First count how many defaulter classes we have
                for (i = 0; i < ob.classes.length; i++) {
                    var classroom = ob.classes[i]
                    for (j = 0; j < classroom.studentDetails.length; j++) {
                        var student = classroom.studentDetails[j]
                        if (student.rollnumber == req.user.rollnumber && parseFloat(student.percent) < 80) {
                            defaulterClassCount++;
                            break; // Found this student in this class, no need to check other students
                        }
                    }
                }
                
                // If no defaulter classes, render empty page
                if (defaulterClassCount === 0) {
                    return res.render('classroom/defaulterClasses', {
                        defaulterClasses: [],
                        barringReleased: true,
                        user: req.user
                    });
                }
                
                // Process each defaulter class
                for (i = 0; i < ob.classes.length; i++) {
                    var classroom = ob.classes[i]
                    for (j = 0; j < classroom.studentDetails.length; j++) {
                        var student = classroom.studentDetails[j]
                        if (student.rollnumber == req.user.rollnumber && parseFloat(student.percent) < 80) {
                            // For each defaulter class, check if there's an existing appeal
                            (function(classData, studentData) {
                                appealModel.findOne({ 
                                    studentId: req.user.id, 
                                    classId: classData._id 
                                }, function(err, existingAppeal) {
                                    processedCount++;
                                    
                                    defaultersList.push({ 
                                        className: classData.name, 
                                        studentCounts: studentData.counts, 
                                        classCounts: classData.totLec, 
                                        studentPercent: studentData.percent.toString(),
                                        classId: classData._id,
                                        appealStatus: existingAppeal ? existingAppeal.status : null
                                    });
                                    
                                    // When all defaulter classes have been processed, render the page
                                    if (processedCount === defaulterClassCount) {
                                        res.render('classroom/defaulterClasses', {
                                            defaulterClasses: defaultersList,
                                            barringReleased: true,
                                            user: req.user
                                        });
                                    }
                                });
                            })(classroom, student);
                            break; // Found this student in this class, no need to check other students
                        }
                    }
                }
            })
        }
    } catch (error) {
        console.error('Error in defaulterClasses route:', error);
        next(error);
    }
});

// Filter route for defaulter classes
router.get('/defaulterClasses/filter/:status', isLoggedIn, requireStudentAccess, function (req, res, next) {
    
    const status = req.params.status;
    defaultersList = [];
    
    var obj = api.forUserClasses(req.user._id)
    obj.then(ob => {
        let defaulterClassCount = 0;
        let processedCount = 0;
        
        // First count how many defaulter classes we have
        for (i = 0; i < ob.classes.length; i++) {
            var classroom = ob.classes[i]
            for (j = 0; j < classroom.studentDetails.length; j++) {
                var student = classroom.studentDetails[j]
                if (student.rollnumber == req.user.rollnumber && parseFloat(student.percent) < 80) {
                    defaulterClassCount++;
                    break; // Found this student in this class, no need to check other students
                }
            }
        }
        
        // If no defaulter classes, render empty page
        if (defaulterClassCount === 0) {
            return res.render('classroom/defaulterClasses', {
                defaulterClasses: [],
                filterActive: true,
                activeStatus: status
            });
        }
        
        // Process each defaulter class
        for (i = 0; i < ob.classes.length; i++) {
            var classroom = ob.classes[i]
            for (j = 0; j < classroom.studentDetails.length; j++) {
                var student = classroom.studentDetails[j]
                if (student.rollnumber == req.user.rollnumber && parseFloat(student.percent) < 80) {
                    // For each defaulter class, check if there's an existing appeal
                    (function(classData, studentData) {
                        appealModel.findOne({ 
                            studentId: req.user.id, 
                            classId: classData._id 
                        }, function(err, existingAppeal) {
                            processedCount++;
                            
                            // Check if this appeal matches the filter
                            const appealStatus = existingAppeal ? existingAppeal.status : null;
                            if ((status === 'pending' && appealStatus === 'pending') || 
                                (status === 'approved' && appealStatus === 'approved') ||
                                (status === 'rejected' && appealStatus === 'rejected') ||
                                (status === 'no-appeal' && appealStatus === null) ||
                                (status === 'all')) {
                                
                                defaultersList.push({ 
                                    className: classData.name, 
                                    studentCounts: studentData.counts, 
                                    classCounts: classData.totLec, 
                                    studentPercent: studentData.percent.toString(),
                                    classId: classData._id,
                                    appealStatus: appealStatus
                                });
                            }
                            
                            // When all defaulter classes have been processed, render the page
                            if (processedCount === defaulterClassCount) {
                                res.render('classroom/defaulterClasses', {
                                    defaulterClasses: defaultersList,
                                    filterActive: true,
                                    activeStatus: status
                                });
                            }
                        });
                    })(classroom, student);
                    break; // Found this student in this class, no need to check other students
                }
            }
        }
    });
});

//Get classrooms of a teacher
router.get('/teacher-classrooms', isLoggedIn, requireLecturerAccess, async function (req, res, next) {
    calc(req.user.id);
    
    try {
        // Fetch courses for the edit modal
        const courses = await Course.find({ isActive: true }).select('courseName').sort({ courseName: 1 });
        
        var obj = api.forTeacherClasses(req.user._id)

        obj.then(classes => {
            // Calculate correct statistics for this teacher
            var correctTotalClasses = classes.length;
            
            // Calculate unique students across all this teacher's classes
            var allStudents = new Set();
            classes.forEach(classData => {
                classData.studentDetails.forEach(student => {
                    if (student && student._id) {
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
            //classes.studentDetails=classes.studentDetails.slice(0,1)
            //console.log(classes.studentDetails)
            res.render('classroom/teacher-classrooms', {
                user: req.user,
                classrooms: classes,
                totClass: correctTotalClasses,
                totStu: correctTotalStudents,
                totLec: totalLectures,
                avgPercent: avgPercent,
                success: req.query.success,
                error: req.query.error,
                courses: courses
            });
        })
    } catch (error) {
        console.error('Error fetching courses:', error);
        var obj = api.forTeacherClasses(req.user._id)
        obj.then(classes => {
            res.render('classroom/teacher-classrooms', {
                user: req.user,
                classrooms: classes,
                courses: []
            });
        })
    }

});

//Get classroom details
router.get('/class-details/:id', isLoggedIn, requireLecturerAccess, validateObjectId('id'), async function (req, res, next) {
    errorMsg = ""
    let existingSessionInfo = null;
    const programmeFilter = req.query.programme; // Get programme filter from query params
    
    if (req.session.errorMsg) {
        errorMsg = req.session.errorMsg
        console.log("errormsg :", errorMsg);
        req.session.errorMsg = undefined
    }
    
    if (req.session.existingSessionInfo) {
        existingSessionInfo = req.session.existingSessionInfo;
        req.session.existingSessionInfo = undefined;
    }
    
    // Get correct total classes count (excluding archived)
    const totalActiveClasses = await classModel.countDocuments({ 
        'owner': req.user.id, 
        'archived': { $ne: true } 
    });
    
    var create = api.creatXl(req.params.id)
    create.then(() => {

        var obj = api.forClassDeatils(req.params.id)
        obj.then((ob) => {
            // Get all available programmes from the students
            const availableProgrammes = [...new Set(ob.stuArray.map(student => student.class).filter(Boolean))];
            
            // Filter students by programme if filter is applied
            let filteredStudents = ob.stuArray;
            if (programmeFilter && programmeFilter !== 'all') {
                filteredStudents = ob.stuArray.filter(student => student.class === programmeFilter);
            }
            
            // Group students by programme
            const studentsByProgramme = {};
            
            filteredStudents.forEach(student => {
                const programmeCode = student.class || 'Unknown';
                
                if (!studentsByProgramme[programmeCode]) {
                    studentsByProgramme[programmeCode] = [];
                }
                studentsByProgramme[programmeCode].push(student);
            });
            
            // Sort students within each programme by roll number
            Object.keys(studentsByProgramme).forEach(programme => {
                studentsByProgramme[programme].sort((a, b) => {
                    // Try to sort by roll number numerically
                    const rollA = parseInt(a.rollnumber) || 0;
                    const rollB = parseInt(b.rollnumber) || 0;
                    if (rollA !== rollB) {
                        return rollA - rollB;
                    }
                    // Fallback to name sorting if roll numbers are the same
                    return a.name.localeCompare(b.name);
                });
            });
            
            // Create ordered object with programmes in specific order
            const orderedStudentsByProgramme = {};
            const programmeOrder = ['RSW', 'RDS', 'RSD', 'RIT'];
            
            // Add programmes in the specified order
            programmeOrder.forEach(programme => {
                if (studentsByProgramme[programme]) {
                    orderedStudentsByProgramme[programme] = studentsByProgramme[programme];
                }
            });
            
            // Add any remaining programmes not in the order list
            Object.keys(studentsByProgramme).forEach(programme => {
                if (!programmeOrder.includes(programme)) {
                    orderedStudentsByProgramme[programme] = studentsByProgramme[programme];
                }
            });
            
            //console.log(ob)
            res.render('classroom/classDetails', {
                user: req.user,
                classroom: ob.classroom,
                students: filteredStudents,
                studentsByProgramme: orderedStudentsByProgramme,
                availableProgrammes: availableProgrammes.sort(),
                selectedProgramme: programmeFilter || 'all',
                totClass: totalActiveClasses,
                totStu: filteredStudents.length,
                totP: ob.totalPercent,
                errorMsg: errorMsg,
                existingSessionInfo: existingSessionInfo,
            });
        })
    })

});

// Attendance Settings Page
router.get('/attendance-settings/:id', isLoggedIn, requireLecturerAccess, validateObjectId('id'), function (req, res, next) {
    classModel.findById(req.params.id, function(err, classroom) {
        if (err) {
            return next(err);
        }
        
        if (!classroom) {
            const error = new Error('Classroom not found');
            error.status = 404;
            return next(error);
        }
        
        // Check if this classroom belongs to this lecturer
        if (classroom.owner.toString() !== req.user.id.toString()) {
            const error = new Error('Access denied. You can only manage your own classrooms.');
            error.status = 403;
            return next(error);
        }
        
        res.render('classroom/attendance-settings', {
                user: req.user,
                classId: classroom._id,
                className: classroom.name,
                classDescription: classroom.description,
                settings: classroom.attendanceSettings || {},
                success: req.query.success === 'true'
            });
        });
});

// Handle Attendance Settings Form Submission
router.post('/attendance-settings/:id', isLoggedIn, requireLecturerAccess, validateObjectId('id'), function (req, res, next) {
    classModel.findById(req.params.id, function(err, classroom) {
        if (err) {
            return next(err);
        }
        
        if (!classroom) {
            const error = new Error('Classroom not found');
            error.status = 404;
            return next(error);
        }
        
        // Check if this classroom belongs to this lecturer
        if (classroom.owner.toString() !== req.user.id.toString()) {
            const error = new Error('Access denied. You can only manage your own classrooms.');
            error.status = 403;
            return next(error);
        }
        
        // Update settings
        classroom.attendanceSettings = {
            enableGracePeriod: req.body.enableGracePeriod === 'on',
            gracePeriodMinutes: parseInt(req.body.gracePeriodMinutes) || 10,
            enableMultipleScans: req.body.enableMultipleScans === 'on',
            scanIntervalMinutes: parseInt(req.body.scanIntervalMinutes) || 15,
            minimumPresencePercentage: parseInt(req.body.minimumPresencePercentage) || 70
        };
        
        classroom.save(function(err) {
            if (err) {
                console.log(err);
            }
            res.redirect('/classroom/attendance-settings/' + req.params.id + '?success=true');
        });
    });
});

router.post('/class-details', function (req, res) {
    console.log('Setting Android path from request:', req.body);
    
    // Clear android_path if empty string or null/undefined
    if (!req.body.android_path || req.body.android_path.trim() === '') {
        android_path = null; // Explicitly set to null for empty
        console.log('Android path cleared - set to null for webcam fallback');
    } else {
        android_path = req.body.android_path.trim();
        console.log(`Android path set to: '${android_path}'`);
    }
    
    console.log(`Final android_path value: '${android_path}' (type: ${typeof android_path})`);
    res.end("yes");
});

//Take attendance of students in class
router.get('/take_attendance/:id', isLoggedIn, requireLecturerAccess, validateObjectId('id'), async function (req, res, next) {
    try {
        // Find the class and populate students
        const classroom = await classModel.findById(req.params.id).populate('students');
        if (!classroom) {
            const error = new Error('Classroom not found');
            error.status = 404;
            return next(error);
        }

        // Check if lecturer owns this class
        if (classroom.owner.toString() !== req.user._id.toString()) {
            const error = new Error('Access denied. You can only manage your own classrooms.');
            error.status = 403;
            return next(error);
        }

        // Check if there's already an active session for this class
        const existingSession = await AttendanceSession.findOne({
            classId: req.params.id,
            status: { $in: ['active', 'grace_period', 'scanning'] }
        });

        if (existingSession) {
            // If user explicitly wants to start new session, end the old one
            if (req.query.forceNew === 'true') {
                console.log(`Force ending existing session ${existingSession._id} to start new one`);
                existingSession.status = 'completed';
                existingSession.endTime = new Date();
                await existingSession.save();
                console.log(`Old session ended, proceeding with new session creation`);
            } else {
                // Store session info for the class details page to show options
                req.session.existingSessionInfo = {
                    sessionId: existingSession._id,
                    status: existingSession.status,
                    startTime: existingSession.startTime,
                    message: "There's already an active attendance session for this class"
                };
                return res.redirect('/classroom/class-details/' + req.params.id);
            }
        }

        // Get attendance settings from class
        const settings = classroom.attendanceSettings || {};
        const gracePeriodMinutes = settings.gracePeriodMinutes || 10;
        const scanIntervalMinutes = settings.scanIntervalMinutes || 15;
        const enableGracePeriod = settings.enableGracePeriod !== false;
        const enableMultipleScans = settings.enableMultipleScans !== false;
        const minimumPresencePercentage = settings.minimumPresencePercentage || 70;

        const currentTime = new Date();
        const gracePeriodEnd = new Date(currentTime.getTime() + (gracePeriodMinutes * 60 * 1000));

        // Create attendance session
        const attendanceSession = new AttendanceSession({
            classId: req.params.id,
            lecturerId: req.user._id,
            startTime: currentTime,
            status: enableGracePeriod ? 'grace_period' : 'scanning',
            settings: {
                enableGracePeriod,
                gracePeriodMinutes,
                enableMultipleScans,
                scanIntervalMinutes,
                minimumPresencePercentage
            },
            enrolledStudents: classroom.students.map(student => ({
                studentId: student._id,
                name: student.name,
                rollNumber: student.rollnumber,
                attendanceStatus: 'absent',
                scansDetected: [],
                totalScans: 0,
                presenceCount: 0,
                presencePercentage: 0,
                finalStatus: 'absent'
            })),
            gracePeriodEnd: enableGracePeriod ? gracePeriodEnd : currentTime,
            nextScanTime: enableGracePeriod ? gracePeriodEnd : currentTime,
            totalScans: 0
        });

        await attendanceSession.save();

        // Increment total lectures for this class
        await classModel.findByIdAndUpdate(req.params.id, { $inc: { totLec: 1 } });

        // Store session ID in session for camera page
        req.session.attendanceSessionId = attendanceSession._id;

        // Prepare data for camera page
        res.render('classroom/smartAttendance', {
            user: req.user,
            classroom: classroom,
            sessionId: attendanceSession._id,
            settings: settings,
            gracePeriodEnd: gracePeriodEnd,
            enableGracePeriod,
            enableMultipleScans,
            gracePeriodMinutes,
            scanIntervalMinutes
        });

    } catch (error) {
        console.error("Error starting attendance session:", error);
        
        // Instead of redirecting, throw the error to trigger 500 error page
        error.status = 500;
        error.message = "Failed to start attendance session: " + error.message;
        throw error;
    }
});

// API endpoint to start first scan (after grace period)
router.post('/api/start-first-scan/:sessionId', isLoggedIn, validateObjectId('sessionId'), async function(req, res) {
    try {
        const session = await AttendanceSession.findById(req.params.sessionId);
        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }

        // Check if grace period is still active
        const currentTime = new Date();
        if (session.gracePeriodEnd && currentTime < session.gracePeriodEnd) {
            const timeRemaining = Math.ceil((session.gracePeriodEnd - currentTime) / 1000);
            return res.status(400).json({ 
                error: 'Cannot start camera during grace period',
                message: `Grace period ends in ${timeRemaining} seconds`,
                gracePeriodEnd: session.gracePeriodEnd
            });
        }

        console.log(`Grace period check passed. Starting scan session.`);

        // Update session status
        session.status = 'scanning';
        session.totalScans = 1;
        
        // Reset scan detection for all students (single scan session)
        console.log(`Resetting scan data for ${session.enrolledStudents.length} students`);
        for (let student of session.enrolledStudents) {
            console.log(`  Resetting ${student.name}: from ${student.scansDetected?.length || 0} scans to 0`);
            student.scansDetected = [];
            student.presenceCount = 0;
            student.totalScans = 1;
            student.presencePercentage = 0;
            student.attendanceStatus = 'absent';
            student.status = 'absent';
            student.finalStatus = 'absent';
        }
        
        // Reset Python camera server detection state
        try {
            console.log(`Resetting Python camera server detection state for session: ${session._id}`);
            const http = require('http');
            
            const postData = JSON.stringify({});
            const options = {
                hostname: 'localhost',
                port: 5000,
                path: `/reset_session/${session._id}`,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(postData)
                },
                timeout: 3000 // 3 second timeout
            };

            const resetRequest = http.request(options, (resetResponse) => {
                let data = '';
                resetResponse.on('data', (chunk) => {
                    data += chunk;
                });
                resetResponse.on('end', () => {
                    if (resetResponse.statusCode === 200) {
                        console.log(`Python camera server reset successful`);
                    } else {
                        console.log(`Python camera server reset failed: ${resetResponse.statusCode}`);
                    }
                });
            });

            resetRequest.on('error', (error) => {
                console.log(`Failed to reset Python camera server: ${error.message}`);
            });

            resetRequest.on('timeout', () => {
                console.log(`Python camera server reset timeout`);
                resetRequest.abort();
            });

            resetRequest.write(postData);
            resetRequest.end();
        } catch (cameraResetError) {
            console.log(`Failed to reset Python camera server: ${cameraResetError.message}`);
            // Don't fail the session start if camera reset fails
        }
        
        // Clear scan history
        console.log(`Clearing ${session.scanHistory?.length || 0} scan history records`);
        session.scanHistory = [];
        
        // Set next scan time if multiple scans enabled
        if (session.settings.enableMultipleScans) {
            session.nextScanTime = new Date(Date.now() + (session.settings.scanIntervalMinutes * 60 * 1000));
        }

        // Force save with validation
        const savedSession = await session.save();
        console.log(`Session reset complete. Session ID: ${savedSession._id}`);
        console.log(`Total scans set to: ${savedSession.totalScans}`);
        console.log(`All students reset to 0 scans.`);

        res.json({ 
            success: true, 
            message: 'First scan started',
            totalScans: session.totalScans,
            nextScanTime: session.nextScanTime
        });
    } catch (error) {
        console.error("Error starting first scan:", error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// API endpoint to process face recognition results
router.post('/api/process-scan/:sessionId', isLoggedIn, async function(req, res) {
    try {
        const { detectedStudents } = req.body; // Array of student objects from face recognition
        const session = await AttendanceSession.findById(req.params.sessionId);
        
        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }

        const currentTime = new Date();
        
        // Add scan to history
        const scanRecord = {
            scanNumber: session.totalScans,
            scanTime: currentTime,
            detectedStudents: detectedStudents.map(s => s.studentId || s.rollNumber),
            totalDetected: detectedStudents.length
        };
        session.scanHistory.push(scanRecord);

        // Update student records
        for (let student of session.enrolledStudents) {
            // Check if student was detected in this scan
            const wasDetected = detectedStudents?.some(detected => 
                detected.studentId === student.studentId.toString() || 
                detected.rollNumber === student.rollNumber ||
                detected.name === student.name
            ) || false;

            if (wasDetected) {
                // Only count once per subsession
                // Check if student was already marked present for this specific scan number
                const alreadyDetectedInThisScan = student.scansDetected.some(scan => 
                    scan.scanNumber === currentScanNumber
                );
                
                if (!alreadyDetectedInThisScan) {
                    // First detection in this scan - count it
                    student.scansDetected.push({
                        scanNumber: currentScanNumber,
                        detectedAt: currentTime,
                        scanTime: currentTime
                    });
                    student.presenceCount += 1;
                } else {
                    // Already detected in this scan - don't increment presenceCount
                    // Update the latest detection time for this scan
                    const existingScan = student.scansDetected.find(scan => scan.scanNumber === currentScanNumber);
                    if (existingScan) {
                        existingScan.detectedAt = currentTime;
                    }
                }
            }

            // Update totals
            student.totalScans = session.totalScans;
            
            // Calculate presence percentage
            student.presencePercentage = session.totalScans > 0 ? 
                (student.presenceCount / session.totalScans) * 100 : 0;

            // Determine current status based on minimum presence requirement
            if (student.presencePercentage >= session.settings.minimumPresencePercentage) {
                student.attendanceStatus = 'present';
                student.finalStatus = 'present';
            } else {
                student.attendanceStatus = 'absent';
                student.finalStatus = 'absent';
            }
        }

        await session.save();

        res.json({ 
            success: true, 
            message: 'Scan processed successfully',
            scanNumber: session.totalScans,
            detectedCount: detectedStudents.length,
            studentsStatus: session.enrolledStudents.map(s => ({
                name: s.name,
                rollNumber: s.rollNumber,
                presencePercentage: s.presencePercentage,
                status: s.attendanceStatus
            }))
        });
    } catch (error) {
        console.error("Error processing scan:", error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// API endpoint to trigger next scan
router.post('/api/next-scan/:sessionId', isLoggedIn, async function(req, res) {
    try {
        const session = await AttendanceSession.findById(req.params.sessionId);
        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }

        if (!session.settings.enableMultipleScans) {
            return res.status(400).json({ error: 'Multiple scans not enabled' });
        }

        // for scheduling next scan time
        // The scan count will be incremented when the timer expires and camera restarts
        
        // Set next scan time only
        session.nextScanTime = new Date(Date.now() + (session.settings.scanIntervalMinutes * 60 * 1000));

        await session.save();

        res.json({ 
            success: true, 
            message: 'Next scan scheduled',
            scanNumber: session.totalScans, // Keep current scan number
            nextScanTime: session.nextScanTime
        });
    } catch (error) {
        console.error("Error scheduling next scan:", error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// API endpoint to end attendance session
router.post('/api/end-session/:sessionId', isLoggedIn, async function(req, res) {
    try {
        const session = await AttendanceSession.findById(req.params.sessionId);
        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }

        // Update session status
        session.status = 'completed';
        session.endTime = new Date();

        // Create attendance record
        // Use session START time for the record date
        const sessionStartTime = session.startTime || new Date();
        const day = sessionStartTime.getDate().toString().padStart(2, '0');
        const month = (sessionStartTime.getMonth() + 1).toString().padStart(2, '0');
        const year = sessionStartTime.getFullYear();
        const dayName = sessionStartTime.toLocaleDateString('en-US', { weekday: 'short' }); // 3-letter day
        
        const hours = sessionStartTime.getHours();
        const minutes = sessionStartTime.getMinutes().toString().padStart(2, '0');
        const seconds = sessionStartTime.getSeconds().toString().padStart(2, '0');
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const hours12 = hours % 12 || 12;
        const timeStr = `${hours12}:${minutes}:${seconds} ${ampm}`;
        
        const formattedDate = `${day}/${month}/${year} (${dayName}) ${timeStr}`;
        
        const attendanceRecord = {
            AttendanceRecord: formattedDate,
            owner: session.lecturerId,
            data: {
                Name: [],
                RollNo: [],
                Time: [],
                Class: [session.classId.toString()],
                Status: []
            }
        };

        // Add present and late students to record
        for (let student of session.enrolledStudents) {
            if (student.finalStatus === 'present') {
                // Get the student's first detection time, or use session start time as fallback
                const firstDetection = student.scansDetected && student.scansDetected.length > 0 
                    ? student.scansDetected[0].detectedAt 
                    : sessionStartTime;
                
                const detectionTime = new Date(firstDetection);
                const detHours = detectionTime.getHours();
                const detMinutes = detectionTime.getMinutes().toString().padStart(2, '0');
                const detSeconds = detectionTime.getSeconds().toString().padStart(2, '0');
                const detAmpm = detHours >= 12 ? 'PM' : 'AM';
                const detHours12 = detHours % 12 || 12;
                const studentDetectedTime = `${detHours12}:${detMinutes}:${detSeconds} ${detAmpm}`;
                
                attendanceRecord.data.Name.push(student.name);
                attendanceRecord.data.RollNo.push(parseInt(student.rollNumber));
                attendanceRecord.data.Time.push(studentDetectedTime);
                attendanceRecord.data.Status.push('Present');
            } else if (student.finalStatus === 'late') {
                // Include late students in the record with "Late" status
                // Get their first detection time (even though they're late)
                const firstDetection = student.scansDetected && student.scansDetected.length > 0 
                    ? student.scansDetected[0].detectedAt 
                    : sessionStartTime;
                
                const detectionTime = new Date(firstDetection);
                const detHours = detectionTime.getHours();
                const detMinutes = detectionTime.getMinutes().toString().padStart(2, '0');
                const detSeconds = detectionTime.getSeconds().toString().padStart(2, '0');
                const detAmpm = detHours >= 12 ? 'PM' : 'AM';
                const detHours12 = detHours % 12 || 12;
                const studentDetectedTime = `${detHours12}:${detMinutes}:${detSeconds} ${detAmpm}`;
                
                attendanceRecord.data.Name.push(student.name);
                attendanceRecord.data.RollNo.push(parseInt(student.rollNumber));
                attendanceRecord.data.Time.push(studentDetectedTime);
                attendanceRecord.data.Status.push('Late');
            }
        }

        // Check for students on approved leave for today and add them to the record
        try {
            const today = new Date(sessionStartTime);
            const todayStart = new Date(today);
            todayStart.setHours(0, 0, 0, 0); // Start of day
            const todayEnd = new Date(today);
            todayEnd.setHours(23, 59, 59, 999); // End of day
            
            console.log(`Checking for approved leaves on ${today.toDateString()}`);
            console.log(`Date range: ${todayStart.toISOString()} to ${todayEnd.toISOString()}`);
            
            // Find approved class-specific leaves for this class
            const classSpecificLeaves = await leaveModel.find({
                classId: mongoose.Types.ObjectId(session.classId),
                status: "approved",
                $and: [
                    { fromDate: { $lte: todayEnd } },   // Leave starts before or on this day
                    { toDate: { $gte: todayStart } }   // Leave ends after or on this day
                ]
            });
            
            console.log(`Found ${classSpecificLeaves.length} class-specific leaves`);
            
            // Find general leaves (classId is null or className is 'General Leave Application')
            const generalLeaves = await leaveModel.find({
                $or: [
                    { classId: null },
                    { className: "General Leave Application" }
                ],
                status: "approved",
                $and: [
                    { fromDate: { $lte: todayEnd } },   // Leave starts before or on this day
                    { toDate: { $gte: todayStart } }   // Leave ends after or on this day
                ]
            });
            
            console.log(`Found ${generalLeaves.length} general leaves`);
            
            // Get class information to check student enrollment for general leaves
            const classInfo = await classModel.findById(session.classId);
            if (!classInfo) {
                console.log(`Class info not found for ID: ${session.classId}`);
                throw new Error(`Class not found: ${session.classId}`);
            }
            
            console.log(`Class: ${classInfo.className}, Students: ${classInfo.students.length}`);
            
            // Combine all applicable leaves
            const allLeaves = [...classSpecificLeaves, ...generalLeaves];
            
            console.log(`Processing ${allLeaves.length} total applicable leaves`);
            
            // Get student details for students on applicable leave
            for (let leave of allLeaves) {
                console.log(`\nProcessing leave for student: ${leave.studentId}`);
                console.log(`   Leave type: ${leave.classId ? 'Class-specific' : 'General'}`);
                console.log(`   Class name: ${leave.className}`);
                
                // For general leaves, check if student is enrolled in this class
                if (!leave.classId || leave.className === "General Leave Application") {
                    console.log(`   Checking if student is enrolled in this class...`);
                    if (!classInfo || !classInfo.students.includes(leave.studentId)) {
                        console.log(`Student not enrolled in class - skipping`);
                        continue; // Skip if student not enrolled in this class
                    }
                    console.log(`Student is enrolled in class`);
                }
                
                const student = await userModel.findById(leave.studentId);
                if (student) {
                    const studentName = student.name;
                    const studentRoll = student.rollnumber;
                    
                    console.log(`Student: ${studentName} (${studentRoll})`);
                    
                    // Check if student is not already in the attendance record
                    const alreadyInRecord = attendanceRecord.data.Name.includes(studentName) || 
                                          attendanceRecord.data.RollNo.includes(parseInt(studentRoll));
                    
                    if (!alreadyInRecord) {
                        // Add student to attendance with "On Leave" status
                        attendanceRecord.data.Name.push(studentName);
                        attendanceRecord.data.RollNo.push(parseInt(studentRoll));
                        attendanceRecord.data.Time.push('On Leave');
                        attendanceRecord.data.Status.push('On Leave');
                        
                        console.log(`Automatically marked ${studentName} (${studentRoll}) as On Leave`);
                    } else {
                        console.log(`Student ${studentName} already in attendance record`);
                    }
                } else {
                    console.log(`Student not found in database for ID: ${leave.studentId}`);
                }
            }
            
            console.log(`\nFinal attendance record after leave detection:`);
            console.log(`   Students: ${attendanceRecord.data.Name.length}`);
            console.log(`   Names: ${JSON.stringify(attendanceRecord.data.Name)}`);
            console.log(`   Status: ${JSON.stringify(attendanceRecord.data.Status)}`);
            
        } catch (error) {
            console.error(`Error checking for students on leave: ${error.message}`);
            console.error(`Stack trace: ${error.stack}`);
            // Don't throw - we still want to save the record even if leave detection fails
        }

        // Save record
        await recordModel.create(attendanceRecord);
        await session.save();

        res.json({ 
            success: true, 
            message: 'Attendance session completed',
            presentCount: session.enrolledStudents.filter(s => s.finalStatus === 'present').length,
            totalStudents: session.enrolledStudents.length
        });
    } catch (error) {
        console.error("Error ending session:", error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// API endpoint to increment scan count
router.post('/api/increment-scan/:sessionId', isLoggedIn, async function(req, res) {
    try {
        const session = await AttendanceSession.findById(req.params.sessionId);
        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }

        if (!session.settings.enableMultipleScans) {
            return res.status(400).json({ error: 'Multiple scans not enabled' });
        }

        // Increment the scan count
        session.totalScans += 1;
        
        console.log(`Incremented scan count to ${session.totalScans} for session ${req.params.sessionId}`);
        
        // Update totalScans for ALL students immediately
        console.log(`🔄 Updating totalScans to ${session.totalScans} for ALL ${session.enrolledStudents.length} students`);
        session.enrolledStudents.forEach((student, index) => {
            const oldTotalScans = student.totalScans || 0;
            student.totalScans = session.totalScans;
            
            // Recalculate presence percentage and status immediately
            const oldPresencePercentage = student.presencePercentage || 0;
            student.presencePercentage = student.totalScans > 0 ? 
                (student.presenceCount / student.totalScans) * 100 : 0;
            
            // Update status based on new percentage and late attendance rule
            const oldStatus = student.finalStatus || student.attendanceStatus || 'absent';
            
            // Check if student was detected in first subsession
            const wasDetectedInFirstScan = student.scansDetected.some(scan => scan.scanNumber === 1 && !scan.late);
            const hasAnyDetections = student.scansDetected.length > 0;
            
            if (!wasDetectedInFirstScan && hasAnyDetections) {
                // Student was NOT detected in first scan BUT detected in later scans - LATE
                student.attendanceStatus = 'late';
                student.finalStatus = 'late';
                student.status = 'late';
            } else if (!wasDetectedInFirstScan && !hasAnyDetections) {
                // Student was NOT detected in first scan AND no later detections - ABSENT
                student.attendanceStatus = 'absent';
                student.finalStatus = 'absent';
                student.status = 'absent';
            } else if (wasDetectedInFirstScan && student.presencePercentage >= session.settings.minimumPresencePercentage) {
                // Student detected in first scan and meets minimum percentage - PRESENT
                student.attendanceStatus = 'present';
                student.finalStatus = 'present';
                student.status = 'present';
            } else if (wasDetectedInFirstScan && student.presencePercentage < session.settings.minimumPresencePercentage) {
                // Student detected in first scan but below minimum percentage - ABSENT (low attendance)
                student.attendanceStatus = 'absent';
                student.finalStatus = 'absent';
                student.status = 'absent';
            }
            
            console.log(`   ${index + 1}. ${student.name}: totalScans ${oldTotalScans} → ${student.totalScans}, presenceCount: ${student.presenceCount || 0}, percentage: ${oldPresencePercentage.toFixed(1)}% → ${student.presencePercentage.toFixed(1)}%, firstScanDetected: ${wasDetectedInFirstScan}, late: ${student.lateDetection || false}, status: ${oldStatus} → ${student.finalStatus}`);
        });
        
        // Send empty scan to Python camera to force refresh for new subsession
        try {
            console.log(`Notifying Python camera about subsession increment for session: ${session._id}`);
            const http = require('http');
            
            const postData = JSON.stringify({});
            const options = {
                hostname: 'localhost',
                port: 5000,
                path: `/increment_subsession/${session._id}`,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(postData)
                },
                timeout: 3000
            };

            const incrementRequest = http.request(options, (incrementResponse) => {
                let data = '';
                incrementResponse.on('data', (chunk) => {
                    data += chunk;
                });
                incrementResponse.on('end', () => {
                    if (incrementResponse.statusCode === 200) {
                        console.log(`Python camera subsession increment successful`);
                    } else {
                        console.log(`Python camera subsession increment failed: ${incrementResponse.statusCode}`);
                    }
                });
            });

            incrementRequest.on('error', (error) => {
                console.log(`Failed to notify Python camera about subsession increment: ${error.message}`);
            });

            incrementRequest.on('timeout', () => {
                console.log(`Python camera subsession increment timeout`);
                incrementRequest.abort();
            });

            incrementRequest.write(postData);
            incrementRequest.end();
        } catch (cameraNotifyError) {
            console.log(`Failed to notify Python camera about subsession increment: ${cameraNotifyError.message}`);
        }

        await session.save();

        res.json({ 
            success: true, 
            message: 'Scan count incremented successfully',
            scanNumber: session.totalScans,
            totalScans: session.totalScans
        });
    } catch (error) {
        console.error("Error incrementing scan count:", error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// API endpoint to start next scan (for automatic restarts)
router.post('/api/start-next-scan/:sessionId', isLoggedIn, async function(req, res) {
    try {
        const session = await AttendanceSession.findById(req.params.sessionId);
        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }

        if (!session.settings.enableMultipleScans) {
            return res.status(400).json({ error: 'Multiple scans not enabled' });
        }

        const scanNumber = req.body.scanNumber || session.totalScans;
        
        console.log(`Starting scan ${scanNumber} for session ${req.params.sessionId}`);

        // Update session status to scanning if it was waiting
        if (session.status === 'waiting') {
            session.status = 'scanning';
        }

        // Update the current scan time
        session.currentScanStartTime = new Date();
        
        // Calculate next scan time if there will be more scans
        if (session.settings.enableMultipleScans) {
            session.nextScanTime = new Date(Date.now() + (session.settings.scanIntervalMinutes * 60 * 1000));
        }

        await session.save();

        res.json({ 
            success: true, 
            message: `Scan ${scanNumber} started successfully`,
            scanNumber: scanNumber,
            nextScanTime: session.nextScanTime,
            status: session.status
        });
    } catch (error) {
        console.error("Error starting next scan:", error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// API endpoint to get current session status
router.get('/api/session-status/:sessionId', isLoggedIn, async function(req, res) {
    try {
        const session = await AttendanceSession.findById(req.params.sessionId);
        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }

        console.log(`Session status polled for ${req.params.sessionId}, found ${session.enrolledStudents?.length || 0} students`);

        // Ensure all students have consistent totalScans with session
        const sessionTotalScans = session.totalScans || 1;
        let updated = false;
        
        if (session.enrolledStudents?.length > 0) {
            session.enrolledStudents.forEach(student => {
                if (student.totalScans !== sessionTotalScans) {
                    console.log(`🔧 FIXING INCONSISTENCY: ${student.name} totalScans ${student.totalScans} → ${sessionTotalScans}`);
                    student.totalScans = sessionTotalScans;
                    updated = true;
                }
            });
            
            if (updated) {
                await session.save();
                console.log(`Fixed totalScans inconsistencies, saved session`);
            }
        }

        // for debugging
        if (session.enrolledStudents?.length > 0) {
            console.log('POLLING DEBUG - Student data being sent to frontend:');
            session.enrolledStudents.forEach(student => {
                console.log(`${student.name}: presenceCount=${student.presenceCount}, totalScans=${student.totalScans}, status=${student.attendanceStatus || student.status || student.finalStatus}`);
                if (student.scansDetected?.length > 0) {
                    console.log(`Scans detected:`, student.scansDetected.map(s => `scan#${s.scanNumber}`).join(', '));
                } else {
                    console.log(`No scans detected`);
                }
            });
        }

        const currentTime = new Date();
        let timeUntilNextScan = null;
        
        if (session.nextScanTime && session.status === 'scanning') {
            timeUntilNextScan = Math.max(0, session.nextScanTime.getTime() - currentTime.getTime());
        }

        res.json({
            success: true,
            session: {
                id: session._id,
                status: session.status,
                totalScans: session.totalScans,
                enrolledStudents: session.enrolledStudents,
                nextScanTime: session.nextScanTime,
                timeUntilNextScan: timeUntilNextScan
            }
        });
    } catch (error) {
        console.error("Error getting session status:", error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// API endpoint to start camera (proxy to Flask server)
router.get('/api/start-camera/:sessionId', isLoggedIn, async function(req, res) {
    try {
        const sessionId = req.params.sessionId;
        
        console.log(`Starting web camera for session: ${sessionId}`);
        console.log(`Global android_path variable: '${android_path}'`);
        console.log(`android_path type: ${typeof android_path}`);
        
        // Determine final Android path - use 'empty' for null, undefined, or empty string
        const finalAndroidPath = (android_path && android_path.trim() !== '') ? android_path.trim() : 'empty';
        console.log(`📱 Final Android IP to send: '${finalAndroidPath}'`);
        
        // Make request to Flask server's web camera endpoint with Android IP
        const requestData = {
            androidPath: finalAndroidPath
        };
        
        console.log(`Sending to Python server:`, requestData);
        
        const response = await axios.post(`http://127.0.0.1:5000/start_web_camera/${sessionId}`, requestData, {
            headers: {
                'Content-Type': 'application/json'
            }
        });
        
        console.log(`Flask server response:`, {
            data: response.data,
            dataType: typeof response.data,
            status: response.status
        });
        
        if (response.data && response.data.status === 'success') {
            console.log('Web camera started successfully with session ID');
            res.json({ success: true, message: 'Camera started successfully' });
        } else {
            console.log('Flask server returned unexpected response:', response.data);
            res.status(500).json({ error: 'Failed to start camera' });
        }
    } catch (error) {
        console.error("Error starting camera:", error.message);
        res.status(500).json({ error: 'Failed to connect to camera server' });
    }
});

// API endpoint to stop camera (proxy to Flask server)
router.post('/api/stop-camera/:sessionId', isLoggedIn, async function(req, res) {
    try {
        const sessionId = req.params.sessionId;
        
        console.log(`Stopping web camera for session: ${sessionId}`);
        
        // Make request to Flask server's web camera stop endpoint
        const response = await axios.post(`http://127.0.0.1:5000/stop_web_camera/${sessionId}`);
        
        if (response.data && response.data.status === 'success') {
            console.log('Web camera stopped successfully');
            res.json({ success: true, message: 'Camera stopped successfully' });
        } else {
            console.log('Flask server returned unexpected response:', response.data);
            res.status(500).json({ error: 'Failed to stop camera' });
        }
    } catch (error) {
        console.error("Error stopping camera:", error);
        res.status(500).json({ error: 'Failed to connect to camera server' });
    }
});

// API endpoint to force end an existing session
router.post('/api/force-end-session/:classId', isLoggedIn, async function(req, res) {
    try {
        const classId = req.params.classId;
        
        // Find the active session for this class
        const existingSession = await AttendanceSession.findOne({
            classId: classId,
            status: { $in: ['active', 'grace_period', 'scanning'] }
        });

        if (!existingSession) {
            return res.status(404).json({ error: 'No active session found' });
        }

        // Check if the user owns this class
        const classroom = await classModel.findById(classId);
        if (!classroom || classroom.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ error: 'Unauthorized' });
        }

        // End the session
        existingSession.status = 'completed';
        existingSession.endTime = new Date();
        await existingSession.save();

        res.json({ 
            success: true, 
            message: 'Previous session ended successfully. You can now start a new session.' 
        });
    } catch (error) {
        console.error("Error force ending session:", error);
        res.status(500).json({ error: 'Failed to end session' });
    }
});

// API endpoint to continue with existing session
router.get('/api/continue-session/:classId', isLoggedIn, async function(req, res) {
    try {
        const classId = req.params.classId;
        
        // Find the active session for this class
        const existingSession = await AttendanceSession.findOne({
            classId: classId,
            status: { $in: ['active', 'grace_period', 'scanning'] }
        }).populate('classId');

        if (!existingSession) {
            return res.status(404).json({ error: 'No active session found' });
        }

        // Check if the user owns this class
        if (existingSession.classId.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ error: 'Unauthorized' });
        }

        // Redirect to the existing session
        res.json({ 
            success: true, 
            sessionId: existingSession._id,
            redirectUrl: `/classroom/session/${existingSession._id}`
        });
    } catch (error) {
        console.error("Error getting existing session:", error);
        res.status(500).json({ error: 'Failed to get session info' });
    }
});

// Route to access existing session directly
router.get('/session/:sessionId', isLoggedIn, validateObjectId('sessionId'), async function(req, res) {
    try {
        const session = await AttendanceSession.findById(req.params.sessionId).populate('classId');
        
        if (!session) {
            req.session.errorMsg = "Session not found";
            return res.redirect('/classroom/teacher-classrooms');
        }

        // Check if the user owns this class
        if (session.classId.owner.toString() !== req.user._id.toString()) {
            req.session.errorMsg = "Unauthorized access";
            return res.redirect('/classroom/teacher-classrooms');
        }

        // Check if session is still active
        if (session.status === 'completed') {
            req.session.errorMsg = "This session has already been completed";
            return res.redirect('/classroom/class-details/' + session.classId._id);
        }

        // Calculate grace period end time for display
        const gracePeriodEnd = session.gracePeriodEnd || session.startTime;
        
        // Render the smart attendance page with existing session data
        res.render('classroom/smartAttendance', {
            user: req.user,
            classroom: session.classId,
            sessionId: session._id,
            settings: session.settings,
            gracePeriodEnd: gracePeriodEnd,
            enableGracePeriod: session.settings.enableGracePeriod,
            enableMultipleScans: session.settings.enableMultipleScans,
            gracePeriodMinutes: session.settings.gracePeriodMinutes,
            scanIntervalMinutes: session.settings.scanIntervalMinutes
        });

    } catch (error) {
        console.error("Error accessing session:", error);
        req.session.errorMsg = "Failed to access session";
        return res.redirect('/classroom/teacher-classrooms');
    }
});

// Endpoint for Python Flask server to send face recognition results (No isLoggedIn middleware here because called by Python server, not browser
router.post('/api/face-recognition-result/:sessionId', async function(req, res) {
    const startTime = Date.now();
    console.log(`\n🔥🔥🔥 FACE RECOGNITION ENDPOINT CALLED AT ${new Date().toISOString()}`);
    
    try {
        let { detectedStudents, scanComplete, subsession } = req.body;
        const sessionId = req.params.sessionId;
        
        // Ensure subsession is properly extracted
        subsession = subsession || req.body.subsession;
        
        console.log(`FACE RECOGNITION ENDPOINT:`);
        console.log(`Request headers:`, req.headers);
        console.log(`Request body:`, JSON.stringify(req.body, null, 2));
        console.log(`Session ID: ${sessionId}`);
        console.log(`Request Subsession: ${subsession || 'not specified'}`);
        console.log(`Request IP: ${req.ip || req.connection.remoteAddress}`);
        console.log(`Face recognition result for session ${sessionId}:`, {
            detectedCount: detectedStudents?.length || 0,
            scanComplete,
            subsession: subsession || 'unknown',
            sessionIdType: typeof sessionId,
            sessionIdLength: sessionId?.length,
            sessionIdChars: sessionId?.split('').map(c => c + '(' + c.charCodeAt(0) + ')').join(' '),
            detectedStudents: detectedStudents?.map(s => ({ name: s.name, rollNumber: s.rollNumber, studentId: s.studentId }))
        });

        // Validate sessionId is a valid MongoDB ObjectId
        if (!sessionId.match(/^[0-9a-fA-F]{24}$/)) {
            console.error(`Invalid session ID format: ${sessionId}`);
            return res.status(400).json({ error: 'Invalid session ID format' });
        }

        // Get the session from database
        const session = await AttendanceSession.findById(sessionId);
        if (!session) {
            console.error(`Session not found: ${sessionId}`);
            return res.status(404).json({ error: 'Session not found' });
        }
        
        console.log(`Session found - Current totalScans in database: ${session.totalScans || 1}`);
        console.log(`Request subsession: ${subsession}, Database totalScans: ${session.totalScans || 1}`);
        
        // Strict subsession validation to prevent contamination
        // Declare currentScanNumber early to avoid hoisting issues
        const currentScanNumber = session.totalScans || 1;
        console.log(`SUBSESSION VALIDATION:`);
        console.log(`Current scan number in DB: ${currentScanNumber}`);
        console.log(`Request subsession: ${subsession}`);
        console.log(`Valid: ${subsession === currentScanNumber}`);
        
        if (subsession && subsession !== currentScanNumber) {
            console.log(`REJECTING STALE SUBSESSION DATA:`);
            console.log(`Expected subsession: ${currentScanNumber}`);
            console.log(`Received subsession: ${subsession}`);
            console.log(`Reason: Request from previous subsession, preventing contamination`);
            return res.json({
                success: false,
                message: `Stale subsession data rejected. Expected subsession ${currentScanNumber}, got ${subsession}`,
                currentScanNumber: currentScanNumber,
                rejectedSubsession: subsession
            });
        }

        // Process empty scans too - when no faces detected, everyone should be absent
        if (!detectedStudents || detectedStudents.length === 0) {
            console.log(`No students detected in this scan - processing as all absent`);
            detectedStudents = []; // Ensure it's an empty array, not null
        } else {
            console.log(`${detectedStudents.length} students detected in this scan`);
        }

        console.log(`Session found: ${session.className}, Enrolled students: ${session.enrolledStudents?.length || 0}`);
        if (session.enrolledStudents?.length > 0) {
            console.log('Enrolled students:', session.enrolledStudents.map(s => ({ name: s.name, rollNumber: s.rollNumber, studentId: s.studentId })));
        } else {
            console.log('NO STUDENTS ENROLLED IN SESSION!');
        }

        const currentTime = new Date();
        
        // Check if this is within the same scan window (prevent duplicate processing)
        const lastScanTime = session.scanHistory?.length > 0 ? 
            session.scanHistory[session.scanHistory.length - 1].scanTime : null;
        const timeSinceLastScan = lastScanTime ? currentTime - new Date(lastScanTime) : Infinity;
        const scanCooldown = 10000; // 10 seconds cooldown between scans
        
        // Only apply cooldown for NON-EMPTY results
        // Empty results (no detections) should always be processed to mark students as absent
        const hasDetections = detectedStudents && detectedStudents.length > 0;
        
        // Only apply cooldown if we have scan history AND this is a non-empty detection
        if (lastScanTime && timeSinceLastScan < scanCooldown && hasDetections) {
            console.log(`Scan cooldown active for non-empty detection. Time since last scan: ${Math.round(timeSinceLastScan/1000)}s`);
            return res.json({ 
                message: 'Scan results processed (within cooldown period)',
                session: {
                    sessionId: session._id,
                    totalStudents: session.enrolledStudents?.length || 0,
                    status: session.status,
                    totalScans: session.totalScans,
                    enrolledStudents: session.enrolledStudents?.map(student => ({
                        name: student.name,
                        rollNumber: student.rollNumber,
                        studentId: student.studentId,
                        presenceCount: student.presenceCount || 0,
                        scansDetected: student.scansDetected?.length || 0,
                        totalScans: student.totalScans || session.totalScans || 1,
                        presencePercentage: student.presencePercentage || 0,
                        status: student.attendanceStatus || student.status || student.finalStatus || 'Absent'
                    }))
                }
            });
        } else if (!hasDetections) {
            console.log(`EMPTY DETECTION RESULT - Processing to mark undetected students as absent for this subsession`);
        }
        
        console.log(`Processing face recognition results: ${detectedStudents?.length || 0} students detected`);
        console.log(`Students detected in this scan:`, detectedStudents.map(s => ({ name: s.name, rollNumber: s.rollNumber, studentId: s.studentId })));
        
        // Only add scan to history if not in cooldown or if it's an empty detection
        const shouldRecordScan = !lastScanTime || timeSinceLastScan >= scanCooldown || !hasDetections;
        
        if (shouldRecordScan) {
            const scanRecord = {
                scanNumber: session.totalScans || 1,
                scanTime: currentTime,
                detectedStudents: detectedStudents?.map(s => s.studentId || s.rollNumber) || [],
                totalDetected: detectedStudents?.length || 0,
                isEmpty: !hasDetections  // Track if this was an empty scan
            };
            session.scanHistory.push(scanRecord);
            console.log(`Added scan record: ${hasDetections ? 'WITH' : 'WITHOUT'} detections`);
        } else {
            console.log(`Skipped adding duplicate scan record (cooldown active)`);
        }

        // Prevent contamination from polling
        const hasValidSubsession = req.body.subsession && req.body.subsession === currentScanNumber;
        
        console.log(`🔍 Validating scan data: currentScanNumber=${currentScanNumber}, requestSubsession=${req.body.subsession}, isValid=${hasValidSubsession}`);
        
        // Reject stale/invalid subsession data
        if (req.body.subsession && req.body.subsession !== currentScanNumber) {
            console.log(`🚫 REJECTING STALE SUBSESSION DATA: Request subsession ${req.body.subsession} doesn't match current scan ${currentScanNumber}`);
            return res.json({
                success: false,
                message: `Stale subsession data rejected. Expected subsession ${currentScanNumber}, got ${req.body.subsession}`,
                currentScanNumber: currentScanNumber
            });
        }

        // Only update students who were actually detected
        let detectedCount = 0;
        for (let student of session.enrolledStudents) {
            // Check if student was detected in this scan
            const wasDetected = detectedStudents?.some(detected => 
                detected.studentId === student.studentId.toString() || 
                detected.rollNumber === student.rollNumber ||
                detected.name === student.name
            ) || false;

            console.log(`Checking student ${student.name} (${student.rollNumber}): wasDetected = ${wasDetected}`);

            if (wasDetected) {
                detectedCount++;
                console.log(`DETECTED: ${student.name} - updating attendance status`);
                
                // Find the detected student data to get actual detection time
                const detectedStudentData = detectedStudents?.find(detected => 
                    detected.studentId === student.studentId.toString() || 
                    detected.rollNumber === student.rollNumber ||
                    detected.name === student.name
                );
                
                // Use actual detection time from Python if available, otherwise use current time
                const actualDetectionTime = detectedStudentData?.timestamp 
                    ? new Date(detectedStudentData.timestamp * 1000) // Convert from Unix timestamp
                    : currentTime;
                
                console.log(`Detection time for ${student.name}: ${actualDetectionTime.toISOString()} (from ${detectedStudentData?.timestamp ? 'Python timestamp' : 'current time'})`);
                
                // For single scan sessions, only detect once per session
                if (!session.settings?.enableMultipleScans) {
                    // Check if already detected in this session
                    if (student.scansDetected.length === 0) {
                        student.scansDetected.push({
                            scanNumber: currentScanNumber,
                            detectedAt: actualDetectionTime,
                            scanTime: currentTime
                        });
                        student.presenceCount = 1;
                        student.attendanceStatus = 'present';
                        student.status = 'present';
                        student.finalStatus = 'present';
                    }
                } else {
                    // Only count once per scan number (subsession)
                    
                    // Check if student was already marked present for this specific scan number
                    const alreadyDetectedInThisScan = student.scansDetected.some(scan => 
                        scan.scanNumber === currentScanNumber
                    );
                    
                    // Check if student was detected in first subsession
                    const wasDetectedInFirstScan = student.scansDetected.some(scan => scan.scanNumber === 1);
                    
                    if (!alreadyDetectedInThisScan) {
                        // First detection in this scan - but check late attendance rule
                        if (currentScanNumber === 1) {
                            // First subsession - normal detection, count it
                            student.scansDetected.push({
                                scanNumber: currentScanNumber,
                                detectedAt: actualDetectionTime,
                                scanTime: currentTime
                            });
                            student.presenceCount += 1;
                            console.log(`First detection in scan ${currentScanNumber} for ${student.name}. presenceCount: ${student.presenceCount}`);
                        } else if (wasDetectedInFirstScan) {
                            // Not first subsession, but student was detected in first scan - count it
                            student.scansDetected.push({
                                scanNumber: currentScanNumber,
                                detectedAt: actualDetectionTime,
                                scanTime: currentTime
                            });
                            student.presenceCount += 1;
                            console.log(`Continuing attendance for ${student.name} in scan ${currentScanNumber}. presenceCount: ${student.presenceCount}`);
                        } else {
                            // Student not detected in first subsession - mark as late but still count attendance
                            console.log(`LATE ATTENDANCE: ${student.name} not detected in first subsession, marking as late but counting detection in scan ${currentScanNumber}`);
                            student.scansDetected.push({
                                scanNumber: currentScanNumber,
                                detectedAt: actualDetectionTime,
                                scanTime: currentTime,
                                late: true  // Mark this detection as late
                            });
                            // Still increment presenceCount - student was detected, just late
                            student.presenceCount += 1;
                            student.lateDetection = true;  // Flag student as having late attendance
                            console.log(`Late detection for ${student.name} in scan ${currentScanNumber}. presenceCount: ${student.presenceCount}`);
                        }
                    } else {
                        // Already detected in this scan - don't increment presenceCount
                        console.log(`${student.name} already counted for scan ${currentScanNumber}. Keeping presenceCount: ${student.presenceCount}`);
                        
                        // Update the latest detection time for this scan
                        const existingScan = student.scansDetected.find(scan => scan.scanNumber === currentScanNumber);
                        if (existingScan) {
                            existingScan.detectedAt = actualDetectionTime;
                        }
                    }
                }
            } else {
                console.log(`NOT DETECTED: ${student.name} - keeping current status`);
                // Don't change status for undetected students
                // Only update totalScans, don't modify presence status
            }

            // Update totals
            student.totalScans = session.totalScans || 1;
            
            // Always recalculate presence percentage after any scan processing
            const oldPresencePercentage = student.presencePercentage || 0;
            student.presencePercentage = student.totalScans > 0 ? 
                (student.presenceCount / student.totalScans) * 100 : 0;

            // Force status recalculation based on current percentage
            const oldStatus = student.finalStatus || student.attendanceStatus || 'absent';
            
            // Determine current status based on minimum presence requirement
            if (!session.settings?.enableMultipleScans) {
                // SINGLE SCAN MODE: Once detected = present for the session
                // But show real-time visual status for immediate feedback
                if (student.presenceCount > 0) {
                    student.attendanceStatus = 'present';
                    student.finalStatus = 'present';
                    // Add real-time status for UI feedback
                    student.realTimeStatus = wasDetected ? 'currently_visible' : 'not_visible_but_present';
                } else {
                    student.attendanceStatus = 'absent';
                    student.finalStatus = 'absent';
                    student.realTimeStatus = 'not_detected';
                }
            } else {
                // Multiple scan mode - status should update dynamically
                console.log(`📊 Multiple scan mode - Student ${student.name}: presencePercentage=${student.presencePercentage.toFixed(1)}%, minimum=${session.settings.minimumPresencePercentage}%`);
                
                // Check if student was detected in first subsession
                const wasDetectedInFirstScan = student.scansDetected.some(scan => scan.scanNumber === 1 && !scan.late);
                const hasAnyDetections = student.scansDetected.length > 0;
                
                if (!wasDetectedInFirstScan && hasAnyDetections) {
                    // Student was NOT detected in first scan BUT detected in later scans - LATE
                    student.attendanceStatus = 'late';
                    student.finalStatus = 'late';
                    student.status = 'late';
                    console.log(`LATE ATTENDANCE: ${student.name} marked as LATE (not detected in first subsession but detected later)`);
                } else if (!wasDetectedInFirstScan && !hasAnyDetections) {
                    // Student was NOT detected in first scan AND no later detections - ABSENT
                    student.attendanceStatus = 'absent';
                    student.finalStatus = 'absent';
                    student.status = 'absent';
                    console.log(`ABSENT: ${student.name} marked as ABSENT (not detected in any subsession)`);
                } else if (wasDetectedInFirstScan && student.presencePercentage >= session.settings.minimumPresencePercentage) {
                    // Student detected in first scan and meets minimum percentage - PRESENT
                    student.attendanceStatus = 'present';
                    student.finalStatus = 'present';
                    student.status = 'present';
                } else if (wasDetectedInFirstScan && student.presencePercentage < session.settings.minimumPresencePercentage) {
                    // Student detected in first scan but below minimum percentage - ABSENT (low attendance)
                    student.attendanceStatus = 'absent';
                    student.finalStatus = 'absent';
                    student.status = 'absent';
                    console.log(`LOW ATTENDANCE: ${student.name} marked as ABSENT (detected in first scan but below minimum percentage)`);
                }
                student.realTimeStatus = wasDetected ? 'currently_visible' : 'not_visible';
                
                // Log detailed status calculation for debugging
                console.log(`Status calculated - ${student.name}: presenceCount=${student.presenceCount}, totalScans=${student.totalScans}, percentage=${student.presencePercentage.toFixed(1)}%, firstScanDetected=${wasDetectedInFirstScan}, hasAnyDetections=${hasAnyDetections}, status: ${oldStatus} → ${student.finalStatus}`);
            }
        }

        console.log(`Scan complete: ${detectedCount} out of ${session.enrolledStudents.length} students detected`);

        await session.save();
        
        res.json({
            success: true,
            message: 'Face recognition result processed',
            scanNumber: session.totalScans,
            detectedCount: detectedStudents?.length || 0,
            studentsStatus: session.enrolledStudents.map(s => ({
                name: s.name,
                rollNumber: s.rollNumber,
                presencePercentage: s.presencePercentage,
                status: s.attendanceStatus
            }))
        });
        
    } catch (error) {
        console.error("Error processing face recognition result:", error);
        res.status(500).json({ error: 'Failed to process face recognition result' });
    }
});

//Add new class
router.get('/create-class', isLoggedIn, requireLecturerAccess, async (req, res) => {
    try {
        const courses = await Course.find({ isActive: true }).select('courseName').sort({ courseName: 1 });
        console.log(req.user);
        res.render('classroom/create-class', { courses: courses });
    } catch (error) {
        console.error('Error fetching courses:', error);
        res.render('classroom/create-class', { courses: [] });
    }
});
router.post('/create-class', isLoggedIn, requireLecturerAccess, (req, res, next) => {
    var newClass = {
        name: req.body.name,
        description: req.body.description,
        owner: req.user._id,
    }

    classModel.create(newClass, (err, item) => {
        if (err) {
            console.log(err);
        }
        else {
            item.save();
            res.redirect('/classroom/teacher-classrooms');
        }
    });
});

//copy class code
router.get('/:id/copyCode/:code', isLoggedIn, (req, res) => {
    clipboardy.write(req.params.code);
    res.redirect('/classroom/class-details/' + req.params.id);
});

//student can join class with class code 
router.post('/join-class', (req, res, next) => {
    if (req.session.errorMsg || req.session.successMsg) {
        req.session.errorMsg = undefined
        req.session.successMsg = undefined
    }
    userModel.findById(req.user._id, (err, user) => {
        if (err) {
            console.log(err)
        }
        else {
            var obj = api.forJoinClass(req.body.classCode, user)
            obj.then((ob) => {
                if (ob == 1) {
                    req.session.errorMsg = "You are already a part of the classroom!"
                    res.redirect('/classroom/userClasses');
                }
                else if (ob == 0) {
                    classModel.findOneAndUpdate({ classCode: req.body.classCode }, { $push: { students: user._id } }, { new: true }, function (err, updatedClass) {
                        if (err) {
                            console.log(err);
                        }
                        else {
                            req.session.successMsg = "You are added to new classroom: " + updatedClass.name + "!"
                            res.redirect('/classroom/userClasses');
                        }
                    });
                }
                else {
                    req.session.errorMsg = "Please enter a valid classroom code."
                    console.log("You entered wrong class code!")
                    res.redirect('/classroom/userClasses');
                }

            })
        }
    })
});

//Delete particular class
router.get('/teacher-classroom/delete/:id', async (req, res, next) => {
    var classId = req.params.id;
    classModel.findByIdAndDelete(classId, function (err, deleted) {
        if (err) {
            console.log(err);
        }
        else {
            recordModel.deleteMany({ 'data.Class': classId.toString() }, function (err, attendanceDel) {
                if (err) {
                    console.log(err);
                }
                else {
                    console.log("attendaceRecord" + JSON.stringify(attendanceDel));
                    res.redirect('/classroom/teacher-classrooms');
                }
            });
        }
    });
});

router.post('/teacher-classroom/edit/:id', async (req, res, next) => {
    var classId = req.params.id;
    console.log(req.body.colour)
    var newClass = {
        name: req.body.name,
        description: req.body.description,
        colour: req.body.colour
    }
    await classModel.findOneAndUpdate({ _id: classId }, newClass)
    res.redirect('/classroom/teacher-classrooms');
});

//Add new student in particular class
router.get('/class-details/:id/students/new', isLoggedIn, requireLecturerAccess, validateObjectId('id'), (req, res) => {
    req.session.classId = req.params.id
    userModel.find({ 'who': "1" }, function (err, users) {
        if (err) {
            return done(err);
        }
        else {
            //console.log(users);
            classModel.findById(req.params.id, function (err, classroom) {
                if (err) {
                    return done(err);
                }
                else {
                    let notInClassStudents = [];
                    users.map((user) => {
                        flag = 0
                        classroom.students.map((stuId) => {
                            if (stuId.equals(user._id)) {
                                flag = 1
                            }
                        });
                        if (flag === 0) {
                            notInClassStudents.push(user);
                        }
                    });
                    req.session.addStudents = notInClassStudents
                    res.render('classroom/addStudents', {
                        users: notInClassStudents.sort(api.dynamicSort("rollnumber")),
                        classroom: classroom
                    });
                }
            });
        }
    });
});
router.get('/class-details/:id/students/new/:stuId', isLoggedIn, requireLecturerAccess, validateMultipleObjectIds('id', 'stuId'), (req, res, next) => {
    var students = req.params.stuId;
    classModel.findOneAndUpdate({ _id: req.params.id }, { $push: { students: students } }, { new: true }, function (err, updatedClass) {
        if (err) {
            console.log(err);
        }
        else {
            userModel.findById(req.params.stuId, (err, student) => {
                if (err) {
                    console.log(err);
                }
                else {
                    var obj = api.getOwner(updatedClass.owner)
                    obj.then((ob) => {
                        var msg = "<h2>Hey " + student.name + ",</h2>" + " <div style='font-size: 16px'>You\'re added to a new classroom " + "\'" + updatedClass.name + "\' - " + updatedClass.description + " by " + ob.name + ".</div>"
                        let class_mail = new MailSender(student.email, 'You\'re added to new classroom', msg)
                        class_mail.send();
                        res.redirect('/classroom/class-details/' + req.params.id + '/students/new');
                    })

                }
            });
        }
    });
});


router.get('/class-details/:id/students/addAll', isLoggedIn, requireLecturerAccess, validateObjectId('id'), (req, res, next) => {
    console.log(req.session.addStudents)
    var studentsArr = req.session.addStudents
    var stuIds = []
    for (var i = 0; i < studentsArr.length; i++) {
        stuIds.push(studentsArr[i]._id)
    }
    classModel.findOneAndUpdate({ _id: req.params.id }, { $push: { students: { $each: stuIds } } }, { new: true }, function (err, updatedClass) {
        if (err) {
            console.log(err);
        }
        else {
            var obj = api.getOwner(updatedClass.owner)
            obj.then((ob) => {
                for (var i = 0; i < studentsArr.length; i++) {
                    var msg = 'Hey ' + studentsArr[i].name + '! You\'re added to a new class ' + '\'' + updatedClass.name + '\' - ' + updatedClass.description + ' by ' + ob.name
                    let class_mail = new MailSender(studentsArr[i].email, 'You\'re added to new class', msg)
                    class_mail.send();
                }
                res.redirect('/classroom/class-details/' + req.params.id + '/students/new');
            })
        }
    });

});

router.get('/addStuFilter', function (req, res, next) {
    res.render('classroom/addStuFilter');
});
router.post('/addStuFilter', function (req, res, next) {
    var year = req.body.year
    var batch = req.body.batch
    var classId = req.session.classId
    var roll = req.body.rollnumber
    var message = ""
    if (batch == "Batch" && year == "Year" && roll == "") {
        message = "Please select at least one filter"
    }
    else if (batch == "Batch" && roll == "") {
        batch = ""
        userModel.find({ 'year': year }, function (err, users) {
            if (err) {
                return done(err);
            }
            else {
                //console.log(users);
                classModel.findById(classId, function (err, classroom) {
                    if (err) {
                        return done(err);
                    }
                    else {
                        let notInClassStudents = [];
                        users.map((user) => {
                            flag = 0
                            classroom.students.map((stuId) => {
                                if (stuId.equals(user._id)) {
                                    flag = 1
                                }
                            });
                            if (flag === 0) {
                                notInClassStudents.push(user);
                            }
                        });
                        req.session.addStudents = notInClassStudents
                        res.render('classroom/addStudents', {
                            users: notInClassStudents.sort(api.dynamicSort("rollnumber")),
                            classroom: classroom,
                            filterActive: true
                        });
                    }
                });
            }
        });
    }
    else if (year == "Year" && roll == "") {
        year = ""
        userModel.find({ 'class': batch }, function (err, users) {
            if (err) {
                return done(err);
            }
            else {
                //console.log(users);
                classModel.findById(classId, function (err, classroom) {
                    if (err) {
                        return done(err);
                    }
                    else {
                        let notInClassStudents = [];
                        users.map((user) => {
                            flag = 0
                            classroom.students.map((stuId) => {
                                if (stuId.equals(user._id)) {
                                    flag = 1
                                }
                            });
                            if (flag === 0) {
                                notInClassStudents.push(user);
                            }
                        });
                        req.session.addStudents = notInClassStudents
                        res.render('classroom/addStudents', {
                            users: notInClassStudents.sort(api.dynamicSort("rollnumber")),
                            classroom: classroom,
                            filterActive: true
                        });
                    }
                });
            }
        });
    }
    else if (batch == "Batch" && year == "Year") {
        userModel.find({ 'rollnumber': parseInt(roll) }, function (err, users) {
            if (err) {
                return done(err);
            }
            else {
                //console.log(users);
                classModel.findById(classId, function (err, classroom) {
                    if (err) {
                        return done(err);
                    }
                    else {
                        let notInClassStudents = [];
                        users.map((user) => {
                            flag = 0
                            classroom.students.map((stuId) => {
                                if (stuId.equals(user._id)) {
                                    flag = 1
                                }
                            });
                            if (flag === 0) {
                                notInClassStudents.push(user);
                            }
                        });
                        req.session.addStudents = notInClassStudents
                        res.render('classroom/addStudents', {
                            users: notInClassStudents.sort(api.dynamicSort("rollnumber")),
                            classroom: classroom,
                            filterActive: true
                        });
                    }
                });
            }
        });
    }
    else if (batch == "Batch") {
        batch = ""
        userModel.find({ 'year': year, 'rollnumber': parseInt(roll) }, function (err, users) {
            if (err) {
                return done(err);
            }
            else {
                //console.log(users);
                classModel.findById(classId, function (err, classroom) {
                    if (err) {
                        return done(err);
                    }
                    else {
                        let notInClassStudents = [];
                        users.map((user) => {
                            flag = 0
                            classroom.students.map((stuId) => {
                                if (stuId.equals(user._id)) {
                                    flag = 1
                                }
                            });
                            if (flag === 0) {
                                notInClassStudents.push(user);
                            }
                        });
                        req.session.addStudents = notInClassStudents
                        res.render('classroom/addStudents', {
                            users: notInClassStudents.sort(api.dynamicSort("rollnumber")),
                            classroom: classroom,
                            filterActive: true
                        });
                    }
                });
            }
        });
    }
    else if (year == "Year") {
        year = ""
        userModel.find({ 'class': batch, 'rollnumber': parseInt(roll) }, function (err, users) {
            if (err) {
                return done(err);
            }
            else {
                //console.log(users);
                classModel.findById(classId, function (err, classroom) {
                    if (err) {
                        return done(err);
                    }
                    else {
                        let notInClassStudents = [];
                        users.map((user) => {
                            flag = 0
                            classroom.students.map((stuId) => {
                                if (stuId.equals(user._id)) {
                                    flag = 1
                                }
                            });
                            if (flag === 0) {
                                notInClassStudents.push(user);
                            }
                        });
                        req.session.addStudents = notInClassStudents
                        res.render('classroom/addStudents', {
                            users: notInClassStudents.sort(api.dynamicSort("rollnumber")),
                            classroom: classroom,
                            filterActive: true
                        });
                    }
                });
            }
        });
    }
    else if (roll == "") {
        userModel.find({ 'class': batch, 'year': year }, function (err, users) {
            if (err) {
                return done(err);
            }
            else {
                //console.log(users);
                classModel.findById(classId, function (err, classroom) {
                    if (err) {
                        return done(err);
                    }
                    else {
                        let notInClassStudents = [];
                        users.map((user) => {
                            flag = 0
                            classroom.students.map((stuId) => {
                                if (stuId.equals(user._id)) {
                                    flag = 1
                                }
                            });
                            if (flag === 0) {
                                notInClassStudents.push(user);
                            }
                        });
                        req.session.addStudents = notInClassStudents
                        res.render('classroom/addStudents', {
                            users: notInClassStudents.sort(api.dynamicSort("rollnumber")),
                            classroom: classroom,
                            filterActive: true
                        });
                    }
                });
            }
        });
    }
    else {
        userModel.find({ 'class': batch, 'year': year, 'rollnumber': parseInt(roll) }, function (err, users) {
            if (err) {
                return done(err);
            }
            else {
                //console.log(users);
                classModel.findById(classId, function (err, classroom) {
                    if (err) {
                        return done(err);
                    }
                    else {
                        let notInClassStudents = [];
                        users.map((user) => {
                            flag = 0
                            classroom.students.map((stuId) => {
                                if (stuId.equals(user._id)) {
                                    flag = 1
                                }
                            });
                            if (flag === 0) {
                                notInClassStudents.push(user);
                            }
                        });
                        req.session.addStudents = notInClassStudents
                        res.render('classroom/addStudents', {
                            users: notInClassStudents.sort(api.dynamicSort("rollnumber")),
                            classroom: classroom,
                            filterActive: true
                        });
                    }
                });
            }
        });
    }
    if (message)
        res.render('classroom/addStuFilter', { message: message });
})

//Remove a student
router.get('/class-details/:id/students/remove/:stuId', isLoggedIn, requireLecturerAccess, validateMultipleObjectIds('id', 'stuId'), (req, res, next) => {
    var classId = req.params.id;
    var studentId = req.params.stuId;

    var obj = api.removeStudent(classId, studentId)

    obj.then((ob) => {
        res.redirect('/classroom/class-details/' + req.params.id);
    })


});


// Student Appeal Routes

// Display form to make an appeal
router.get('/make-appeal/:id', isLoggedIn, requireStudentAccess, validateObjectId('id'), function (req, res, next) {
    
    classModel.findById(req.params.id, function(err, classroom) {
        if (err) {
            return next(err);
        }
        
        if (!classroom) {
            const error = new Error('Classroom not found');
            error.status = 404;
            return next(error);
        }
        
        // Check if this student is enrolled in this class
        if (!classroom.students.includes(req.user.id)) {
            const error = new Error('Access denied. You are not enrolled in this classroom.');
            error.status = 403;
            return next(error);
        }
        
        // Check if the student already has an appeal for this class
        appealModel.findOne({ 
            studentId: req.user.id, 
            classId: classroom._id 
        }, function(err, existingAppeal) {
            if (existingAppeal) {
                return res.redirect('/classroom/appeal-details/' + classroom._id);
            }
            
            res.render('classroom/make-appeal', {
                classId: classroom._id,
                className: classroom.name
            });
        });
    });
});

// Submit an appeal
router.post('/submit-appeal/:id', isLoggedIn, requireStudentAccess, validateObjectId('id'), function (req, res, next) {
    // Handle file upload with custom error handling
    upload.single('document')(req, res, function (err) {
        if (err) {
            console.log('File upload error:', err);
            const errorMessage = fileValidation.handleMulterError(err);
            classModel.findById(req.params.id, function(classErr, classroom) {
                return res.render('classroom/make-appeal', {
                    message: errorMessage,
                    classId: req.params.id,
                    className: classroom ? classroom.name : 'Unknown Class'
                });
            });
            return;
        }
        
        if (!req.file) {
            classModel.findById(req.params.id, function(classErr, classroom) {
                return res.render('classroom/make-appeal', {
                    message: "Please upload a supporting document for your appeal",
                    classId: req.params.id,
                    className: classroom ? classroom.name : 'Unknown Class'
                });
            });
            return;
        }
        
        // Continue with the original logic
    console.log('=== SUBMIT APPEAL ROUTE ===');
    console.log('User ID:', req.user.id);
    console.log('Class ID:', req.params.id);
    console.log('Has file:', !!req.file);
    console.log('File details:', req.file);
    console.log('Form data:', req.body);
    
    classModel.findById(req.params.id, function(err, classroom) {
        if (err) {
            console.log('Database error:', err);
            return next(err);
        }
        
        if (!classroom) {
            console.log('Class not found for ID:', req.params.id);
            const error = new Error('Classroom not found');
            error.status = 404;
            return next(error);
        }
        
        // Check if this student is enrolled in this class
        if (!classroom.students.includes(req.user.id)) {
            console.log('Student not enrolled in class');
            const error = new Error('Access denied. You are not enrolled in this classroom.');
            error.status = 403;
            return next(error);
        }
        
        // Check if the student already has an appeal for this class
        appealModel.findOne({ 
            studentId: req.user.id, 
            classId: classroom._id 
        }, function(err, existingAppeal) {
            if (existingAppeal) {
                console.log('Appeal already exists');
                return res.redirect('/classroom/appeal-details/' + classroom._id);
            }
            
            // Validate file upload first
            if (!req.file) {
                console.log('No file uploaded - showing error');
                return res.render('classroom/make-appeal', {
                    message: "Please upload a supporting document",
                    classId: classroom._id,
                    className: classroom.name
                });
            }
            
            // Calculate current attendance using the API function
            var obj = api.forClassDeatils(classroom._id);
            obj.then((classData) => {
                var attendancePercent = 0;
                
                // Find the student's attendance in the calculated data
                if (classData.stuArray && classData.stuArray.length > 0) {
                    for (var i = 0; i < classData.stuArray.length; i++) {
                        var student = classData.stuArray[i];
                        if (student && (student._id.toString() === req.user.id.toString() || 
                                       student.rollnumber === req.user.rollnumber)) {
                            attendancePercent = parseFloat(student.percent) || 0;
                            break;
                        }
                    }
                }
                
                // Save uploaded document
                let documentUrl = "/uploads/appeals/" + req.file.filename;
                
                // Create new appeal
                var newAppeal = new appealModel({
                    studentId: req.user.id,
                    studentName: req.user.name,
                    studentRollno: req.user.rollnumber,
                    studentEmail: req.user.email,
                    classId: classroom._id,
                    className: classroom.name,
                    currentAttendance: attendancePercent,
                    requiredAttendance: 80,
                    reason: req.body.reason,
                    explanation: req.body.explanation,
                    documentUrl: documentUrl
                });
                
                newAppeal.save(function(err) {
                    if (err) {
                        return res.render('classroom/make-appeal', {
                            message: "Error submitting appeal: " + err.message,
                            classId: classroom._id,
                            className: classroom.name
                        });
                    }
                    
                    // Send email notification to the lecturer
                    userModel.findById(classroom.owner, function(err, lecturer) {
                        if (!err && lecturer) {
                            var msg = "<h2>Dear " + lecturer.name + ",</h2>" + 
                            "<div style='font-size: 18px'>A new unbarring appeal has been submitted by <strong>" + 
                            req.user.name + "</strong> for your course <strong>" + classroom.name + "</strong>.</div>" +
                            "<div style='font-size: 16px; margin-top: 15px;'>Please review the appeal in the system.</div>";
                            
                            let notification = new MailSender(lecturer.email, "New Unbarring Appeal: " + classroom.name, msg);
                            notification.send();
                        }
                    });
                    
                    res.redirect('/classroom/appeal-details/' + classroom._id);
                });
            }).catch((error) => {
                console.error('Error calculating attendance:', error);
                return res.render('classroom/make-appeal', {
                    message: "Error calculating attendance. Please try again.",
                    classId: classroom._id,
                    className: classroom.name
                });
            });
        });
    });
    }); // Close the upload.single wrapper function
});

// View appeal details (for students)
router.get('/appeal-details/:id', isLoggedIn, requireStudentAccess, validateObjectId('id'), function (req, res, next) {
    
    classModel.findById(req.params.id, function(err, classroom) {
        if (err) {
            return next(err);
        }
        
        if (!classroom) {
            const error = new Error('Classroom not found');
            error.status = 404;
            return next(error);
        }
        
        // Check if this student is enrolled in this class
        if (!classroom.students.includes(req.user.id)) {
            const error = new Error('Access denied. You are not enrolled in this classroom.');
            error.status = 403;
            return next(error);
        }
        
        // Find the student's appeal for this class
        appealModel.findOne({ 
            studentId: req.user.id, 
            classId: classroom._id 
        }, function(err, appeal) {
            if (err) {
                return next(err);
            }
            
            if (!appeal) {
                const error = new Error('Appeal not found for this classroom');
                error.status = 404;
                return next(error);
            }
            
            res.render('classroom/appeal-details', {
                appeal: appeal
            });
        });
    });
});

// Archive a class
router.post('/archive-class/:id', isLoggedIn, requireLecturerAccess, validateObjectId('id'), function (req, res, next) {
    
    classModel.findById(req.params.id, function(err, classroom) {
        if (err) {
            return next(err);
        }
        
        if (!classroom) {
            const error = new Error('Classroom not found');
            error.status = 404;
            return next(error);
        }
        
        // Check if this classroom belongs to this lecturer
        if (classroom.owner.toString() !== req.user.id.toString()) {
            const error = new Error('Access denied. You can only manage your own classrooms.');
            error.status = 403;
            return next(error);
        }
        
        // Archive the class
        classroom.archived = true;
        classroom.save(function(err) {
            if (err) {
                console.error('Error archiving class:', err);
                return res.redirect('/classroom/teacher-classrooms?error=archive_failed');
            }
            res.redirect('/classroom/teacher-classrooms?success=archived');
        });
    });
});

// Unarchive a class
router.post('/unarchive-class/:id', isLoggedIn, requireLecturerAccess, validateObjectId('id'), function (req, res, next) {
    
    classModel.findById(req.params.id, function(err, classroom) {
        if (err) {
            return next(err);
        }
        
        if (!classroom) {
            const error = new Error('Classroom not found');
            error.status = 404;
            return next(error);
        }
        
        // Check if this classroom belongs to this lecturer
        if (classroom.owner.toString() !== req.user.id.toString()) {
            const error = new Error('Access denied. You can only manage your own classrooms.');
            error.status = 403;
            return next(error);
        }
        
        // Unarchive the class
        classroom.archived = false;
        classroom.save(function(err) {
            if (err) {
                console.error('Error unarchiving class:', err);
                return res.redirect('/classroom/archived-classes?error=unarchive_failed');
            }
            res.redirect('/classroom/archived-classes?success=unarchived');
        });
    });
});

// View archived classes
router.get('/archived-classes', isLoggedIn, requireLecturerAccess, function (req, res, next) {
    
    calc(req.user.id);
    var obj = api.forTeacherClasses(req.user._id, true) // Include archived classes

    obj.then(allClasses => {
        // Filter to show only archived classes
        var archivedClasses = allClasses.filter(classroom => classroom.archived === true);
        
        // Calculate statistics for archived classes only
        var totalC = 0
        var totalP = 0;
        var totalLectures = 0;
        
        // Calculate total lectures across archived classes
        for (i = 0; i < archivedClasses.length; i++) {
            totalLectures += archivedClasses[i].totLec
        }
        
        // Calculate overall attendance for archived classes
        var totalPresentAllClasses = 0;
        var totalLecturesAllClasses = 0;
        
        archivedClasses.forEach(classData => {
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
        
        // Calculate unique students across all archived classes
        var allStudents = new Set();
        archivedClasses.forEach(classData => {
            classData.studentDetails.forEach(student => {
                if (student && student._id) {
                    allStudents.add(student._id.toString());
                }
            });
        });
        var totalStudents = allStudents.size;
        
        res.render('classroom/archived-classes', {
            user: req.user,
            classrooms: archivedClasses,
            totClass: archivedClasses.length,
            totStu: totalStudents,
            totLec: totalLectures,
            avgPercent: avgPercent,
            success: req.query.success,
            error: req.query.error
        });
    })
});

// Test routes for error page demonstration
// These demonstrate the new strict role-based access control
router.get('/test-lecturer-dashboard', isLoggedIn, roleUtils.requireLecturerAccessStrict, function(req, res, next) {
    res.render('dashboard/dashboard', {
        title: 'Test Lecturer Dashboard',
        message: 'This page requires lecturer access. If you see this, the access control is working correctly!',
        user: req.user
    });
});

router.get('/test-student-portal', isLoggedIn, roleUtils.requireStudentAccessStrict, function(req, res, next) {
    res.render('student/dashboard', {
        title: 'Test Student Portal',
        message: 'This page requires student access. If you see this, the access control is working correctly!',
        user: req.user
    });
});

// Catch-all route for unmatched classroom routes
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

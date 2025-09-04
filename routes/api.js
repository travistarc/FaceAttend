var express = require('express');
var router = express.Router();
var classModel = require('../models/class');
var recordModel = require('../models/record');
var roleUtils = require('../utils/roleUtils');

// Get classroom count for a lecturer
router.get('/lecturer/classroom-count', isLoggedIn, async function(req, res) {
  try {
    // Only for lecturers and programme leaders
    if (!roleUtils.hasLecturerAccess(req.user)) {
      return res.status(403).json({ error: 'Access denied. Only lecturers and programme leaders can access this endpoint.' });
    }
    
    // Count only non-archived classrooms
    const count = await classModel.countDocuments({ 
      'owner': req.user.id, 
      'archived': { $ne: true } 
    });
    res.json({ count: count });
  } catch (error) {
    console.error('Error fetching classroom count:', error);
    res.status(500).json({ error: 'An error occurred while fetching classroom count' });
  }
});

// API endpoint for lecture history (returns JSON for modal)
router.get('/lecture-history/:classId', isLoggedIn, async function (req, res, next) {
  // Prevent caching to ensure fresh data
  res.set({
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0'
  });
  
  try {
    const classId = req.params.classId;
    const studentId = req.user._id;
    const studentName = req.user.name;
    const studentRollNo = req.user.rollnumber;

    // Validate the class exists and student is enrolled
    const classInfo = await classModel.findById(classId);
    if (!classInfo) {
      return res.json({ success: false, error: 'Class not found.' });
    }

    // Check if student is enrolled in this class
    if (!classInfo.students.includes(studentId)) {
      return res.json({ success: false, error: 'You are not enrolled in this class.' });
    }

    // Get all attendance records for this class
    // data.Class is an array, so we need to check if classId is IN the array
    const attendanceRecords = await recordModel.find({ 
      'data.Class': { $in: [classId.toString()] }
    }); // Remove sorting here - we'll sort after processing

    let lectureHistory = [];

    // Process each attendance record
    for (const record of attendanceRecords) {
      // Skip records without data
      if (!record.data || !record.data.Name) {
        continue;
      }

      // Check if student was present (by name or roll number)
      const isPresentByName = record.data.Name && Array.isArray(record.data.Name) && record.data.Name.includes(studentName);
      const isPresentByRoll = record.data.RollNo && Array.isArray(record.data.RollNo) && record.data.RollNo.includes(parseInt(studentRollNo));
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
        status: attendanceStatus,
        detectedTime: formattedDetectedTime,
        recordId: record._id,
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
    const attendancePercentage = totalLectures > 0 ? Math.round((presentCount / totalLectures) * 100) : 0;

    res.json({
      success: true,
      lectures: lectureHistory,
      totalLectures: totalLectures,
      presentCount: presentCount,
      absentCount: absentCount,
      attendancePercentage: attendancePercentage,
      className: classInfo.name,
      classCode: classInfo.classCode
    });

  } catch (error) {
    console.error('Error fetching lecture history:', error);
    res.json({ 
      success: false, 
      error: "An error occurred while fetching lecture history." 
    });
  }
});

// Leave Expiry Management API Endpoints

// API endpoint to manually trigger leave expiry 
router.post('/admin/expire-leaves', isLoggedIn, async function(req, res) {
  try {
    // Only allow pl (who=2) to trigger manual expiry
    if (req.user.who !== "2") {
      return res.status(403).json({ 
        success: false, 
        error: 'Access denied. Only programme leaders can trigger leave expiry.' 
      });
    }

    const { expirePendingLeaves } = require('../utils/leaveExpiry');
    const expiredCount = await expirePendingLeaves();
    
    res.json({
      success: true,
      message: `Successfully expired ${expiredCount} leave applications`,
      expiredCount: expiredCount
    });

  } catch (error) {
    console.error('Error in manual leave expiry:', error);
    res.status(500).json({
      success: false,
      error: 'An error occurred while expiring leave applications'
    });
  }
});

// API endpoint to get leave expiry status and statistics
router.get('/admin/leave-expiry-status', isLoggedIn, async function(req, res) {
  try {
    // Only allow pl (who=2) to view expiry status
    if (req.user.who !== "2") {
      return res.status(403).json({ 
        success: false, 
        error: 'Access denied. Only programme leaders can view leave expiry status.' 
      });
    }

    const leaveModel = require('../models/leave');
    const { getDaysUntilExpiry, canProcessLeave } = require('../utils/leaveExpiry');
    
    // Get all leave statistics
    const allLeaves = await leaveModel.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]);
    
    const statusCounts = {
      pending: 0,
      approved: 0,
      rejected: 0,
      expired: 0
    };
    
    allLeaves.forEach(item => {
      statusCounts[item._id] = item.count;
    });

    // Get detailed info about pending leaves
    const pendingLeaves = await leaveModel.find({ status: 'pending' })
      .select('studentName studentRollno className createdAt fromDate toDate')
      .sort({ createdAt: 1 });

    const pendingDetails = pendingLeaves.map(leave => {
      const daysPending = Math.floor((new Date() - leave.createdAt) / (1000 * 60 * 60 * 24));
      const daysUntilExpiry = getDaysUntilExpiry(leave);
      const canProcess = canProcessLeave(leave);
      
      return {
        id: leave._id,
        studentName: leave.studentName,
        studentRollno: leave.studentRollno,
        className: leave.className,
        submittedDate: leave.createdAt,
        daysPending: daysPending,
        daysUntilExpiry: daysUntilExpiry,
        canProcess: canProcess,
        urgencyLevel: !canProcess ? 'expired' : daysUntilExpiry <= 5 ? 'urgent' : daysUntilExpiry <= 10 ? 'warning' : 'normal'
      };
    });

    res.json({
      success: true,
      statistics: {
        total: Object.values(statusCounts).reduce((a, b) => a + b, 0),
        ...statusCounts
      },
      pendingLeaves: pendingDetails,
      summary: {
        totalPending: pendingDetails.length,
        expiringSoon: pendingDetails.filter(l => l.urgencyLevel === 'urgent').length,
        readyToExpire: pendingDetails.filter(l => l.urgencyLevel === 'expired').length
      }
    });

  } catch (error) {
    console.error('Error fetching leave expiry status:', error);
    res.status(500).json({
      success: false,
      error: 'An error occurred while fetching leave expiry status'
    });
  }
});

// Check if student ID is already in use (excluding current user)
router.get('/check-student-id/:studentId', isLoggedIn, async function(req, res) {
  try {
    const studentId = req.params.studentId;
    const currentUserId = req.user._id;
    
    // Validate student ID format
    if (!/^\d{7}$/.test(studentId)) {
      return res.json({ 
        available: false, 
        error: 'Student ID must be exactly 7 digits' 
      });
    }
    
    // Check if student ID exists for a different user
    const userModel = require('../models/user');
    const existingUser = await userModel.findOne({ 
      'rollnumber': studentId,
      '_id': { $ne: currentUserId } // Exclude current user
    });
    
    if (existingUser) {
      return res.json({ 
        available: false, 
        error: 'This Student ID is already in use by another student' 
      });
    }
    
    res.json({ available: true });
    
  } catch (error) {
    console.error('Error checking student ID:', error);
    res.status(500).json({ 
      available: false, 
      error: 'An error occurred while checking student ID' 
    });
  }
});

// Middleware to check if user is logged in
function isLoggedIn(req, res, next) {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ error: 'Not authenticated' });
}

module.exports = router; 
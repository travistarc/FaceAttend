const express = require('express');
const router = express.Router();
const Course = require('../models/course');
const roleUtils = require('../utils/roleUtils');

// GET: Display all courses page (only for programme leaders)
router.get('/all-courses', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async function(req, res, next) {
    try {
        let filter = {};
        let sortOption = { courseCode: 1 }; // Default sort by course code
        
        // Handle filters from query parameters
        const { programme, semester, isActive, search, sort } = req.query;
        
        if (programme && programme !== 'all') {
            filter.programme = programme;
        }
        
        if (semester && semester !== 'all') {
            filter.semester = parseInt(semester);
        }
        
        if (isActive && isActive !== 'all') {
            filter.isActive = isActive === 'true';
        }
        
        if (search && search.trim()) {
            filter.$or = [
                { courseCode: { $regex: search.trim(), $options: 'i' } },
                { courseName: { $regex: search.trim(), $options: 'i' } },
                { description: { $regex: search.trim(), $options: 'i' } }
            ];
        }
        
        // Handle sorting
        if (sort) {
            switch (sort) {
                case 'name_asc':
                    sortOption = { courseName: 1 };
                    break;
                case 'name_desc':
                    sortOption = { courseName: -1 };
                    break;
                case 'code_asc':
                    sortOption = { courseCode: 1 };
                    break;
                case 'code_desc':
                    sortOption = { courseCode: -1 };
                    break;
                case 'credit_asc':
                    sortOption = { creditHours: 1 };
                    break;
                case 'credit_desc':
                    sortOption = { creditHours: -1 };
                    break;
                case 'newest':
                    sortOption = { createdAt: -1 };
                    break;
                case 'oldest':
                    sortOption = { createdAt: 1 };
                    break;
                default:
                    sortOption = { courseCode: 1 };
            }
        }
        
        // Get courses with populated creator information
        const courses = await Course.find(filter)
            .populate('createdBy', 'name email')
            .sort(sortOption)
            .lean();
        
        // Get unique values for filter dropdowns
        const allCourses = await Course.find({}).lean();
        const programmes = [...new Set(allCourses.map(course => course.programme))].sort();
        const semesters = [...new Set(allCourses.map(course => course.semester))].sort((a, b) => a - b);
        
        res.render('courses/all-courses', {
            title: 'All Courses',
            user: req.user,
            courses: courses,
            totalCourses: courses.length,
            programmes: programmes,
            semesters: semesters,
            filters: {
                programme: programme || 'all',
                semester: semester || 'all',
                isActive: isActive || 'all',
                search: search || '',
                sort: sort || 'code_asc'
            },
            success: req.query.success,
            error: req.query.error
        });
    } catch (error) {
        console.error('Error fetching courses:', error);
        next(error);
    }
});

// GET: Add course form (only for programme leaders)
router.get('/add-course', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, function(req, res, next) {
    res.render('courses/add-course', {
        title: 'Add Course',
        user: req.user,
        error: req.query.error,
        success: req.query.success
    });
});

// POST: Create new course (only for programme leaders)
router.post('/add-course', 
    isLoggedIn, 
    roleUtils.requireProgrammeLeaderAccess,
    async function(req, res, next) {
        try {
            const { courseCode, courseName, creditHours } = req.body;
            
            // Manual validation
            const errors = [];
            
            if (!courseCode || courseCode.trim().length < 2 || courseCode.trim().length > 10) {
                errors.push('Course code must be between 2 and 10 characters');
            }
            
            if (courseCode && !/^[A-Z0-9]+$/.test(courseCode.trim().toUpperCase())) {
                errors.push('Course code must contain only uppercase letters and numbers');
            }
            
            if (!courseName || courseName.trim().length < 3 || courseName.trim().length > 100) {
                errors.push('Course name must be between 3 and 100 characters');
            }
            
            const creditHoursNum = parseInt(creditHours);
            if (!creditHours || isNaN(creditHoursNum) || creditHoursNum < 1 || creditHoursNum > 6) {
                errors.push('Credit hours must be between 1 and 6');
            }
            
            if (errors.length > 0) {
                const errorMessages = errors.join(', ');
                return res.redirect(`/courses/all-courses?error=${encodeURIComponent(errorMessages)}`);
            }
            
            // Check if course code already exists
            const existingCourse = await Course.findOne({ 
                courseCode: courseCode.toUpperCase() 
            });
            
            if (existingCourse) {
                return res.redirect(`/courses/all-courses?error=${encodeURIComponent('Course code already exists')}`);
            }
            
            // Create new course
            const newCourse = new Course({
                courseCode: courseCode.toUpperCase(),
                courseName: courseName.trim(),
                description: undefined,
                creditHours: creditHoursNum,
                programme: 'ALL',
                semester: 1,
                createdBy: req.user._id,
                isActive: true
            });
            
            await newCourse.save();
            
            res.redirect(`/courses/all-courses?success=${encodeURIComponent('Course added successfully')}`);
        } catch (error) {
            console.error('Error creating course:', error);
            if (error.code === 11000) {
                return res.redirect(`/courses/all-courses?error=${encodeURIComponent('Course code already exists')}`);
            }
            next(error);
        }
    }
);

// POST: Update course (only for programme leaders)
router.post('/edit-course/:id',
    isLoggedIn,
    roleUtils.requireProgrammeLeaderAccess,
    async function(req, res, next) {
        try {
            const { courseCode, courseName, creditHours } = req.body;
            
            // Manual validation
            const errors = [];
            
            if (!courseCode || courseCode.trim().length < 2 || courseCode.trim().length > 10) {
                errors.push('Course code must be between 2 and 10 characters');
            }
            
            if (courseCode && !/^[A-Z0-9]+$/.test(courseCode.trim().toUpperCase())) {
                errors.push('Course code must contain only uppercase letters and numbers');
            }
            
            if (!courseName || courseName.trim().length < 3 || courseName.trim().length > 100) {
                errors.push('Course name must be between 3 and 100 characters');
            }
            
            const creditHoursNum = parseInt(creditHours);
            if (!creditHours || isNaN(creditHoursNum) || creditHoursNum < 1 || creditHoursNum > 6) {
                errors.push('Credit hours must be between 1 and 6');
            }
            
            if (errors.length > 0) {
                const errorMessages = errors.join(', ');
                return res.redirect(`/courses/all-courses?error=${encodeURIComponent(errorMessages)}`);
            }
            
            // Check if course code already exists (excluding current course)
            const existingCourse = await Course.findOne({ 
                courseCode: courseCode.toUpperCase(),
                _id: { $ne: req.params.id }
            });
            
            if (existingCourse) {
                return res.redirect(`/courses/all-courses?error=${encodeURIComponent('Course code already exists')}`);
            }
            
            // Update course
            const updatedCourse = await Course.findByIdAndUpdate(
                req.params.id,
                {
                    courseCode: courseCode.toUpperCase(),
                    courseName: courseName.trim(),
                    creditHours: creditHoursNum,
                    updatedAt: new Date()
                },
                { new: true }
            );
            
            if (!updatedCourse) {
                return res.redirect(`/courses/all-courses?error=${encodeURIComponent('Course not found')}`);
            }
            
            res.redirect(`/courses/all-courses?success=${encodeURIComponent('Course updated successfully')}`);
        } catch (error) {
            console.error('Error updating course:', error);
            if (error.code === 11000) {
                return res.redirect(`/courses/all-courses?error=${encodeURIComponent('Course code already exists')}`);
            }
            next(error);
        }
    }
);

// POST: Toggle course active status (only for programme leaders)
router.post('/toggle-status/:id', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async function(req, res, next) {
    try {
        const course = await Course.findById(req.params.id);
        
        if (!course) {
            return res.redirect(`/courses/all-courses?error=${encodeURIComponent('Course not found')}`);
        }
        
        course.isActive = !course.isActive;
        course.updatedAt = new Date();
        await course.save();
        
        const statusText = course.isActive ? 'activated' : 'deactivated';
        res.redirect(`/courses/all-courses?success=${encodeURIComponent(`Course ${statusText} successfully`)}`);
    } catch (error) {
        console.error('Error toggling course status:', error);
        next(error);
    }
});

// DELETE: Delete course (only for programme leaders)
router.post('/delete-course/:id', isLoggedIn, roleUtils.requireProgrammeLeaderAccess, async function(req, res, next) {
    try {
        const course = await Course.findById(req.params.id);
        
        if (!course) {
            return res.redirect(`/courses/all-courses?error=${encodeURIComponent('Course not found')}`);
        }
        
        // Check if course is being used in any timetables or classes
        // You might want to add these checks based on your data relationships
        
        await Course.findByIdAndDelete(req.params.id);
        
        res.redirect(`/courses/all-courses?success=${encodeURIComponent('Course deleted successfully')}`);
    } catch (error) {
        console.error('Error deleting course:', error);
        next(error);
    }
});

function isLoggedIn(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    res.redirect('/user/login');
}

module.exports = router;

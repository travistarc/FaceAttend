// Role utility functions for the attendance system
// This module provides helper functions to check user roles and permissions

const createError = require('http-errors');

/**
 * Check if user has lecturer-level access (Lecturer or Programme Leader)
 * @param {Object} user - The user object with 'who' property
 * @returns {boolean} - True if user is lecturer or programme leader
 */
function hasLecturerAccess(user) {
    if (!user || !user.who) return false;
    return user.who === '0' || user.who === '2'; // Lecturer or Programme Leader
}

/**
 * Check if user is a lecturer
 * @param {Object} user - The user object with 'who' property
 * @returns {boolean} - True if user is lecturer
 */
function isLecturer(user) {
    if (!user || !user.who) return false;
    return user.who === '0';
}

/**
 * Check if user is a programme leader
 * @param {Object} user - The user object with 'who' property
 * @returns {boolean} - True if user is programme leader
 */
function isProgrammeLeader(user) {
    if (!user || !user.who) return false;
    return user.who === '2';
}

/**
 * Check if user is a student
 * @param {Object} user - The user object with 'who' property
 * @returns {boolean} - True if user is student
 */
function isStudent(user) {
    if (!user || !user.who) return false;
    return user.who === '1';
}

/**
 * Get user role display name
 * @param {Object} user - The user object with 'who' property
 * @returns {string} - Display name for the role
 */
function getRoleDisplayName(user) {
    if (!user || !user.who) return 'Unknown';
    
    switch (user.who) {
        case '0':
            return 'Lecturer';
        case '1':
            return 'Student';
        case '2':
            return 'Programme Leader';
        default:
            return 'Unknown';
    }
}

/**
 * Express middleware to check if user has lecturer-level access
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
function requireLecturerAccess(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.redirect('/login');
    }
    
    if (!hasLecturerAccess(req.user)) {
        return res.redirect('/dashboard');
    }
    
    next();
}

/**
 * Express middleware to check if user is a student
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
function requireStudentAccess(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.redirect('/login');
    }
    
    if (!isStudent(req.user)) {
        return res.redirect('/dashboard');
    }
    
    next();
}

/**
 * New middleware that throws 403 errors instead of redirecting
 * Use these for proper error page display
 */

/**
 * Express middleware to check if user has lecturer-level access (throws 403)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
function requireLecturerAccessStrict(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.redirect('/user/signin');
    }
    
    if (!hasLecturerAccess(req.user)) {
        const error = createError(403, `Access denied. This page requires lecturer-level access. Your current role: ${getRoleDisplayName(req.user)}`);
        error.code = 'INSUFFICIENT_PERMISSIONS';
        error.userRole = getRoleDisplayName(req.user);
        error.requiredRoles = ['Lecturer', 'Programme Leader'];
        return next(error);
    }
    
    next();
}

/**
 * Express middleware to check if user is a student (throws 403)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
function requireStudentAccessStrict(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.redirect('/user/signin');
    }
    
    if (!isStudent(req.user)) {
        const error = createError(403, `Access denied. This page is only accessible to students. Your current role: ${getRoleDisplayName(req.user)}`);
        error.code = 'INSUFFICIENT_PERMISSIONS';
        error.userRole = getRoleDisplayName(req.user);
        error.requiredRoles = ['Student'];
        return next(error);
    }
    
    next();
}

/**
 * Express middleware to check if user is a programme leader (throws 403)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
function requireProgrammeLeaderAccess(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.redirect('/user/signin');
    }
    
    if (!isProgrammeLeader(req.user)) {
        const error = createError(403, `Access denied. This page is only accessible to programme leaders. Your current role: ${getRoleDisplayName(req.user)}`);
        error.code = 'INSUFFICIENT_PERMISSIONS';
        error.userRole = getRoleDisplayName(req.user);
        error.requiredRoles = ['Programme Leader'];
        return next(error);
    }
    
    next();
}

/**
 * Express middleware to check specific roles (throws 403)
 * @param {Array|string} allowedWhoValues - Array of allowed 'who' values or single value
 * @returns {Function} Express middleware function
 */
function requireRoleStrict(allowedWhoValues) {
    return (req, res, next) => {
        if (!req.isAuthenticated()) {
            return res.redirect('/user/signin');
        }

        const allowedValues = Array.isArray(allowedWhoValues) ? allowedWhoValues : [allowedWhoValues];
        const userWho = req.user.who;
        
        if (!allowedValues.includes(userWho)) {
            const allowedRoles = allowedValues.map(who => {
                switch(who) {
                    case '0': return 'Lecturer';
                    case '1': return 'Student';
                    case '2': return 'Programme Leader';
                    default: return 'Unknown';
                }
            });
            
            const error = createError(403, `Access denied. Required role: ${allowedRoles.join(' or ')}. Your current role: ${getRoleDisplayName(req.user)}`);
            error.code = 'INSUFFICIENT_PERMISSIONS';
            error.userRole = getRoleDisplayName(req.user);
            error.requiredRoles = allowedRoles;
            return next(error);
        }

        next();
    };
}

module.exports = {
    hasLecturerAccess,
    isLecturer,
    isProgrammeLeader,
    isStudent,
    getRoleDisplayName,
    requireLecturerAccess,
    requireStudentAccess,
    requireProgrammeLeaderAccess,
    requireLecturerAccessStrict,
    requireStudentAccessStrict,
    requireRoleStrict
};

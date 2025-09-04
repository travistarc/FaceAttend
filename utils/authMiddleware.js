const roleUtils = require('./roleUtils');

/**
 * Middleware to require lecturer access
 * Throws 403 error if user doesn't have lecturer permissions
 */
function requireLecturerAccess(req, res, next) {
    if (!req.user) {
        const error = new Error('Authentication required');
        error.status = 401;
        return next(error);
    }
    
    if (!roleUtils.hasLecturerAccess(req.user)) {
        const error = new Error('Access denied. Lecturer permissions required.');
        error.status = 403;
        return next(error);
    }
    
    next();
}

/**
 * Middleware to require student access
 * Throws 403 error if user doesn't have student permissions
 */
function requireStudentAccess(req, res, next) {
    console.log('requireStudentAccess - User:', req.user ? req.user.email : 'No user');
    console.log('requireStudentAccess - Who field:', req.user ? req.user.who : 'No who field');
    console.log('requireStudentAccess - Who type:', req.user ? typeof req.user.who : 'No type');
    
    if (!req.user) {
        const error = new Error('Authentication required');
        error.status = 401;
        return next(error);
    }
    
    if (req.user.who !== '1') { // who: '1' is student (stored as string in DB)
        console.log('Access denied - user.who is:', req.user.who, 'but expected "1"');
        const error = new Error('Access denied. Student permissions required.');
        error.status = 403;
        return next(error);
    }
    
    console.log('Student access granted');
    next();
}

/**
 * Enhanced isLoggedIn middleware that throws proper errors
 */
function requireAuthentication(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    
    const error = new Error('Authentication required. Please log in to access this resource.');
    error.status = 401;
    next(error);
}

module.exports = {
    requireLecturerAccess,
    requireStudentAccess,
    requireAuthentication
};

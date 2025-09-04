// Middleware to handle attendance session errors gracefully
const attendanceErrorHandler = (fn) => {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch((error) => {
            console.error('Attendance session error:', {
                url: req.originalUrl,
                method: req.method,
                sessionId: req.params.sessionId || req.session.attendanceSessionId,
                error: error.message,
                stack: error.stack,
                timestamp: new Date().toISOString()
            });

            // Check if it's an AJAX request
            if (req.xhr || req.headers.accept.indexOf('json') > -1) {
                return res.status(500).json({
                    success: false,
                    error: 'Session interrupted. Please refresh and try again.',
                    code: 'SESSION_ERROR'
                });
            }

            // For regular page requests, render error page
            res.status(500).render('error-500', {
                title: 'Attendance Session Error',
                error: {
                    message: 'The attendance session was interrupted. Please go back and start a new session.',
                    status: 500
                },
                url: req.originalUrl
            });
        });
    };
};

// Session validation middleware
const validateAttendanceSession = async (req, res, next) => {
    try {
        const sessionId = req.params.sessionId || req.session.attendanceSessionId;
        
        if (!sessionId) {
            if (req.xhr || req.headers.accept.indexOf('json') > -1) {
                return res.status(400).json({
                    success: false,
                    error: 'No active attendance session found',
                    code: 'NO_SESSION'
                });
            }
            return res.status(400).render('error-500', {
                title: 'Session Error',
                error: {
                    message: 'No active attendance session found. Please start a new session.',
                    status: 400
                },
                url: req.originalUrl
            });
        }

        // Validate session exists in database
        const AttendanceSession = require('../models/attendanceSession');
        const session = await AttendanceSession.findById(sessionId);
        
        if (!session) {
            if (req.xhr || req.headers.accept.indexOf('json') > -1) {
                return res.status(404).json({
                    success: false,
                    error: 'Attendance session not found or has expired',
                    code: 'SESSION_NOT_FOUND'
                });
            }
            return res.status(404).render('error-500', {
                title: 'Session Not Found',
                error: {
                    message: 'The attendance session has expired or does not exist. Please start a new session.',
                    status: 404
                },
                url: req.originalUrl
            });
        }

        // Add session to request object for use in route handlers
        req.attendanceSession = session;
        next();
    } catch (error) {
        console.error('Session validation error:', error);
        if (req.xhr || req.headers.accept.indexOf('json') > -1) {
            return res.status(500).json({
                success: false,
                error: 'Error validating session',
                code: 'VALIDATION_ERROR'
            });
        }
        res.status(500).render('error-500', {
            title: 'Session Validation Error',
            error: {
                message: 'Error validating attendance session. Please try again.',
                status: 500
            },
            url: req.originalUrl
        });
    }
};

module.exports = {
    attendanceErrorHandler,
    validateAttendanceSession
};

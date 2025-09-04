const createError = require('http-errors');

/**
 * Middleware to check user roles and permissions
 */
class ErrorHandler {
  
  /**
   * Throw a 403 Forbidden error
   * @param {string} message - Custom error message
   */
  static forbidden(message = 'Access denied. You do not have permission to access this resource.') {
    const error = createError(403, message);
    error.code = 'FORBIDDEN_ACCESS';
    throw error;
  }

  /**
   * Throw a 404 Not Found error
   * @param {string} message - Custom error message
   */
  static notFound(message = 'The requested resource was not found.') {
    const error = createError(404, message);
    error.code = 'RESOURCE_NOT_FOUND';
    throw error;
  }

  /**
   * Throw a 500 Internal Server Error
   * @param {string} message - Custom error message
   */
  static serverError(message = 'An internal server error occurred.') {
    const error = createError(500, message);
    error.code = 'INTERNAL_SERVER_ERROR';
    throw error;
  }

  /**
   * Middleware to check if user has required role
   * @param {Array|string} allowedRoles - Array of allowed roles or single role
   * @returns {Function} Express middleware function
   */
  static requireRole(allowedRoles) {
    return (req, res, next) => {
      try {
        if (!req.isAuthenticated()) {
          return res.redirect('/user/signin');
        }

        const userRole = req.user.role || req.user.userType;
        const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
        
        if (!roles.includes(userRole)) {
          const error = createError(403, `Access denied. Required role: ${roles.join(' or ')}. Your role: ${userRole}`);
          error.code = 'INSUFFICIENT_PERMISSIONS';
          error.userRole = userRole;
          error.requiredRoles = roles;
          return next(error);
        }

        next();
      } catch (error) {
        next(error);
      }
    };
  }

  /**
   * Middleware to check if user is authenticated
   * @returns {Function} Express middleware function
   */
  static requireAuth() {
    return (req, res, next) => {
      if (!req.isAuthenticated()) {
        return res.redirect('/user/signin');
      }
      next();
    };
  }

  /**
   * Middleware to check if user owns the resource or is admin
   * @param {Function} getResourceUserId - Function to get user ID from resource
   * @returns {Function} Express middleware function
   */
  static requireOwnershipOrAdmin(getResourceUserId) {
    return async (req, res, next) => {
      try {
        if (!req.isAuthenticated()) {
          return res.redirect('/user/signin');
        }

        const userRole = req.user.role || req.user.userType;
        const userId = req.user._id.toString();
        
        // Admin can access everything
        if (userRole === 'admin' || userRole === 'lecturer') {
          return next();
        }

        // Get resource owner ID
        const resourceUserId = await getResourceUserId(req);
        
        if (userId !== resourceUserId) {
          const error = createError(403, 'Access denied. You can only access your own resources.');
          error.code = 'RESOURCE_OWNERSHIP_REQUIRED';
          return next(error);
        }

        next();
      } catch (error) {
        next(error);
      }
    };
  }

  /**
   * Async error wrapper to catch async errors in route handlers
   * @param {Function} fn - Async function to wrap
   * @returns {Function} Wrapped function
   */
  static asyncWrapper(fn) {
    return (req, res, next) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };
  }

  /**
   * Log error details for monitoring
   * @param {Error} error - Error object
   * @param {Object} req - Express request object
   */
  static logError(error, req) {
    const errorLog = {
      message: error.message,
      stack: error.stack,
      code: error.code,
      status: error.status,
      url: req.originalUrl,
      method: req.method,
      timestamp: new Date().toISOString(),
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      user: req.user ? {
        id: req.user._id,
        email: req.user.email,
        role: req.user.role || req.user.userType
      } : null
    };

    console.error('Application Error:', errorLog);
    

  }
}

module.exports = ErrorHandler;

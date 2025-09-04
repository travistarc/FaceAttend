const mongoose = require('mongoose');

/**
 * Middleware to validate ObjectId parameters in routes
 * Prevents server crashes from invalid ObjectId strings
 */
function validateObjectId(paramName = 'id') {
    return (req, res, next) => {
        const id = req.params[paramName];
        
        if (!id) {
            const error = new Error('Missing required parameter: ' + paramName);
            error.status = 400;
            return next(error);
        }
        
        if (!mongoose.Types.ObjectId.isValid(id)) {
            const error = new Error('Invalid ID format');
            error.status = 400;
            error.message = `Invalid ${paramName} format. Please check the URL and try again.`;
            return next(error);
        }
        
        next();
    };
}

/**
 * Validate multiple ObjectId parameters
 */
function validateMultipleObjectIds(...paramNames) {
    return (req, res, next) => {
        for (const paramName of paramNames) {
            const id = req.params[paramName];
            
            if (id && !mongoose.Types.ObjectId.isValid(id)) {
                const error = new Error('Invalid ID format');
                error.status = 400;
                error.message = `Invalid ${paramName} format. Please check the URL and try again.`;
                return next(error);
            }
        }
        next();
    };
}

/**
 * Wrapper for database operations that might fail due to invalid ObjectIds
 */
async function safeFind(model, id, populateFields = null) {
    try {
        if (!mongoose.Types.ObjectId.isValid(id)) {
            const error = new Error('Invalid ID format');
            error.status = 400;
            throw error;
        }
        
        let query = model.findById(id);
        if (populateFields) {
            query = query.populate(populateFields);
        }
        
        const result = await query;
        if (!result) {
            const error = new Error('Resource not found');
            error.status = 404;
            throw error;
        }
        
        return result;
    } catch (error) {
        if (error.name === 'CastError') {
            const castError = new Error('Invalid ID format');
            castError.status = 400;
            throw castError;
        }
        throw error;
    }
}

module.exports = {
    validateObjectId,
    validateMultipleObjectIds,
    safeFind
};

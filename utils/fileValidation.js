// File validation utilities for upload handling
const path = require('path');

/**
 * File validation configuration for different upload types
 */
const FILE_CONFIGS = {
    PROFILE_PHOTO: {
        allowedMimeTypes: ['image/jpeg', 'image/jpg', 'image/png'],
        allowedExtensions: ['.jpg', '.jpeg', '.png'],
        maxSize: 10 * 1024 * 1024, // 10MB
        description: 'JPG, JPEG, or PNG images only (Max 10MB)'
    },
    LEAVE_DOCUMENT: {
        allowedMimeTypes: [
            'image/jpeg', 'image/jpg', 'image/png',
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        ],
        allowedExtensions: ['.jpg', '.jpeg', '.png', '.pdf', '.doc', '.docx'],
        maxSize: 10 * 1024 * 1024, // 10MB
        description: 'Images, PDF, or Word documents only (Max 10MB)'
    },
    APPEAL_DOCUMENT: {
        allowedMimeTypes: [
            'image/jpeg', 'image/jpg', 'image/png',
            'application/pdf'
        ],
        allowedExtensions: ['.jpg', '.jpeg', '.png', '.pdf'],
        maxSize: 10 * 1024 * 1024, // 10MB
        description: 'Images or PDF documents only (Max 10MB)'
    }
};

/**
 * Create multer file filter for specific upload type
 * @param {string} uploadType - Type of upload (PROFILE_PHOTO, LEAVE_DOCUMENT, APPEAL_DOCUMENT)
 * @returns {Function} Multer file filter function
 */
function createFileFilter(uploadType) {
    const config = FILE_CONFIGS[uploadType];
    if (!config) {
        throw new Error(`Unknown upload type: ${uploadType}`);
    }

    return function(req, file, cb) {
        // Check MIME type
        if (!config.allowedMimeTypes.includes(file.mimetype)) {
            const error = new Error(`Invalid file type. ${config.description}`);
            error.code = 'INVALID_FILE_TYPE';
            error.allowedTypes = config.allowedMimeTypes;
            return cb(error, false);
        }

        // Check file extension
        const fileExtension = path.extname(file.originalname).toLowerCase();
        if (!config.allowedExtensions.includes(fileExtension)) {
            const error = new Error(`Invalid file extension. ${config.description}`);
            error.code = 'INVALID_FILE_EXTENSION';
            error.allowedExtensions = config.allowedExtensions;
            return cb(error, false);
        }

        cb(null, true);
    };
}

/**
 * Create multer limits configuration for specific upload type
 * @param {string} uploadType - Type of upload
 * @returns {Object} Multer limits configuration
 */
function createLimits(uploadType) {
    const config = FILE_CONFIGS[uploadType];
    if (!config) {
        throw new Error(`Unknown upload type: ${uploadType}`);
    }

    return {
        fileSize: config.maxSize,
        files: 1 // Only allow one file per upload
    };
}

/**
 * Validate file on client side (for frontend validation)
 * @param {File} file - File object from frontend
 * @param {string} uploadType - Type of upload
 * @returns {Object} Validation result with success flag and message
 */
function validateFileClientSide(file, uploadType) {
    const config = FILE_CONFIGS[uploadType];
    if (!config) {
        return { success: false, message: `Unknown upload type: ${uploadType}` };
    }

    // Check file size
    if (file.size > config.maxSize) {
        const maxSizeMB = (config.maxSize / 1024 / 1024).toFixed(1);
        return { 
            success: false, 
            message: `File size exceeds ${maxSizeMB}MB limit. Please choose a smaller file.` 
        };
    }

    // Check file type
    if (!config.allowedMimeTypes.includes(file.type)) {
        return { 
            success: false, 
            message: `Invalid file type. ${config.description}` 
        };
    }

    // Check file extension
    const fileExtension = file.name.split('.').pop().toLowerCase();
    const allowedExts = config.allowedExtensions.map(ext => ext.substring(1)); // Remove the dot
    if (!allowedExts.includes(fileExtension)) {
        return { 
            success: false, 
            message: `Invalid file extension. ${config.description}` 
        };
    }

    return { success: true, message: 'File is valid' };
}

/**
 * Format file size for display
 * @param {number} bytes - File size in bytes
 * @returns {string} Formatted file size
 */
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Handle multer errors and convert them to user-friendly messages
 * @param {Error} error - Multer error
 * @returns {string} User-friendly error message
 */
function handleMulterError(error) {
    if (error.code === 'LIMIT_FILE_SIZE') {
        return 'File size is too large. Maximum allowed size is 10MB.';
    }
    
    if (error.code === 'LIMIT_FILE_COUNT') {
        return 'Too many files. Please upload only one file.';
    }
    
    if (error.code === 'INVALID_FILE_TYPE' || error.code === 'INVALID_FILE_EXTENSION') {
        return error.message;
    }
    
    if (error.message.includes('Only')) {
        return error.message;
    }
    
    return 'File upload failed. Please try again with a valid file.';
}

module.exports = {
    FILE_CONFIGS,
    createFileFilter,
    createLimits,
    validateFileClientSide,
    formatFileSize,
    handleMulterError
};

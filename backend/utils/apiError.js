// Small helper for consistent structured JSON errors.
const sendError = (res, status, message, extra = {}) =>
  res.status(status).json({ success: false, message, ...extra });

// Maps Mongoose driver errors to client-friendly JSON (no raw stack traces).
const handleDatabaseError = (error, res) => {
  if (error.name === 'ValidationError') {
    const messages = Object.values(error.errors).map((item) => item.message);
    return sendError(res, 400, 'Validation failed', { errors: messages });
  }
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || 'field';
    return sendError(res, 409, `${field} already exists`);
  }
  if (error.name === 'CastError') {
    return sendError(res, 400, `Invalid ${error.path}`);
  }
  return sendError(res, 500, 'Server error');
};

module.exports = { sendError, handleDatabaseError };

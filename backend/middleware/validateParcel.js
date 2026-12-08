// Runs before any database call for POST /api/v1/parcels.
const validateParcel = (req, res, next) => {
  const { destinationCity, weightKg, serviceType, originHubId } = req.body || {};
  const errors = [];

  if (typeof destinationCity !== 'string' || !destinationCity.trim()) {
    errors.push('destinationCity is required');
  }
  if (typeof weightKg !== 'number' || Number.isNaN(weightKg)) {
    errors.push('weightKg must be a number');
  } else if (weightKg < 0.1 || weightKg > 30) {
    errors.push('weightKg must be between 0.1 and 30');
  }
  if (serviceType !== undefined && !['standard', 'express'].includes(serviceType)) {
    errors.push('serviceType must be standard or express');
  }
  if (!originHubId) {
    errors.push('originHubId is required');
  }

  if (errors.length) {
    return res.status(400).json({ success: false, message: errors.join('; ') });
  }
  next();
};

module.exports = validateParcel;

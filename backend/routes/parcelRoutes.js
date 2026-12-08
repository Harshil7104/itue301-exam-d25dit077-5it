const router = require('express').Router();
const Parcel = require('../models/Parcel');
const Customer = require('../models/Customer');
const Hub = require('../models/Hub');
const authGuard = require('../middleware/authGuard');
const authorize = require('../middleware/authorize');
const validateParcel = require('../middleware/validateParcel');
const parcelEvents = require('../events/parcelEvents');
const { sendError, handleDatabaseError } = require('../utils/apiError');

const FLOW = ['booked', 'in-transit', 'out-for-delivery', 'delivered'];

// Server-side charge rule: ₹50 + ₹20/kg, ×1.5 for express, rounded to a rupee.
const calculateCharge = (weightKg, serviceType) => {
  const base = 50 + 20 * weightKg;
  return Math.round(serviceType === 'express' ? base * 1.5 : base);
};

const generateTrackingId = () =>
  `SP${Date.now()}${Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, '0')}`;

// Customer only.
router.post('/', authGuard, authorize('customer'), validateParcel, async (req, res) => {
  try {
    const { originHubId, destinationCity, weightKg, serviceType = 'standard' } = req.body;

    const hub = await Hub.findById(originHubId);
    if (!hub || !hub.isOperational) {
      return sendError(res, 400, 'Origin hub does not exist or is not operational');
    }

    const charge = calculateCharge(weightKg, serviceType);
    const parcel = await Parcel.create({
      trackingId: generateTrackingId(),
      customerId: req.user.id,
      originHubId,
      destinationCity: destinationCity.trim(),
      weightKg,
      serviceType,
      charge,
      status: 'booked',
    });

    // Fire-and-forget: response does not wait for the 2-second notification.
    const customer = await Customer.findById(req.user.id).select('email').lean();
    parcelEvents.emit('parcel-booked', {
      trackingId: parcel.trackingId,
      destinationCity: parcel.destinationCity,
      email: customer?.email || 'unknown',
    });

    return res.status(201).json({ success: true, parcel });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

// Customer only: own parcels, newest first, with origin hub name/city.
router.get('/my', authGuard, authorize('customer'), async (req, res) => {
  try {
    const parcels = await Parcel.find({ customerId: req.user.id })
      .sort({ createdAt: -1 })
      .populate('originHubId', 'name city');
    return res.json({ success: true, parcels });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

// Owner only. Cancellation is allowed only for a booked parcel.
router.patch('/:id/cancel', authGuard, async (req, res) => {
  try {
    const parcel = await Parcel.findById(req.params.id);
    if (!parcel) return sendError(res, 404, 'Parcel not found');
    if (parcel.customerId.toString() !== req.user.id) {
      return sendError(res, 403, 'You are not the owner of this parcel');
    }
    if (parcel.status !== 'booked') {
      return sendError(res, 400, 'Only a booked parcel can be cancelled');
    }

    parcel.status = 'cancelled';
    await parcel.save();
    return res.json({ success: true, parcel });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

// Agent only. Forward moves only: booked -> in-transit -> out-for-delivery -> delivered.
router.patch('/:id/status', authGuard, authorize('agent', 'admin'), async (req, res) => {
  try {
    const { status } = req.body || {};
    const parcel = await Parcel.findById(req.params.id);
    if (!parcel) return sendError(res, 404, 'Parcel not found');

    const currentIndex = FLOW.indexOf(parcel.status);
    const nextIndex = FLOW.indexOf(status);
    if (currentIndex === -1 || nextIndex !== currentIndex + 1) {
      return sendError(res, 400, 'Only the next status in the flow is allowed');
    }

    parcel.status = status;
    await parcel.save();
    return res.json({ success: true, parcel });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

module.exports = router;

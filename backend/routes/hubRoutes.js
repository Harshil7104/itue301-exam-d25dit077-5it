const router = require('express').Router();
const Hub = require('../models/Hub');
const authGuard = require('../middleware/authGuard');
const authorize = require('../middleware/authorize');
const { hubCache, HUBS_KEY } = require('../cache/hubCache');
const { sendError, handleDatabaseError } = require('../utils/apiError');

// Public + cached. X-Cache tells us whether MongoDB was hit.
router.get('/', async (req, res) => {
  try {
    const cached = hubCache.get(HUBS_KEY);
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.json({ success: true, hubs: cached });
    }

    const hubs = await Hub.find().sort({ createdAt: 1 }).lean();
    hubCache.set(HUBS_KEY, hubs);
    res.set('X-Cache', 'MISS');
    return res.json({ success: true, hubs });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

// Agent only. Toggle operational state and invalidate the single cache key.
router.patch('/:id', authGuard, authorize('agent', 'admin'), async (req, res) => {
  try {
    const hub = await Hub.findById(req.params.id);
    if (!hub) return sendError(res, 404, 'Hub not found');

    hub.isOperational = !hub.isOperational;
    await hub.save();
    hubCache.del(HUBS_KEY);

    return res.json({ success: true, hub });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

module.exports = router;

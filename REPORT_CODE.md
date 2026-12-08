# Appendix — Key Source Code (SwiftParcel, SET A)

These are the main code sections used in the report. Full source is in the GitHub repository.
**Do not paste real `.env` values** into the report.

---

## 1. Backend entry point and middleware pipeline — `backend/server.js`

```js
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const connectDB = require('./config/db');
const requestLogger = require('./middleware/requestLogger');
const authRoutes = require('./routes/authRoutes');
const hubRoutes = require('./routes/hubRoutes');
const parcelRoutes = require('./routes/parcelRoutes');

// Register the parcel-booked listener once at server start.
require('./listeners/notificationListener');

const app = express();

// Middleware order: logger -> body parser -> routers -> 404 -> global error handler.
app.use(requestLogger);
app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ success: true, message: 'SwiftParcel API is running' });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/hubs', hubRoutes);
app.use('/api/v1/parcels', parcelRoutes);

// 404 for unknown routes.
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// Global error handler (last). Never leak stack traces.
app.use((err, req, res, next) => {
  console.error('[ERROR]', err.message);
  if (res.headersSent) return next(err);

  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((item) => item.message);
    return res.status(400).json({ success: false, message: 'Validation failed', errors: messages });
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return res.status(409).json({ success: false, message: `${field} already exists` });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ success: false, message: `Invalid ${err.path}` });
  }

  return res.status(500).json({ success: false, message: 'Server error' });
});

const PORT = process.env.PORT || 5000;
```

---

## 2. Mongoose Parcel schema — `backend/models/Parcel.js`

```js
const parcelSchema = new mongoose.Schema(
  {
    trackingId: { type: String, required: true, unique: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    originHubId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hub', required: true },
    destinationCity: { type: String, required: true, trim: true },
    weightKg: { type: Number, required: true, min: 0.1, max: 30 },
    serviceType: { type: String, enum: ['standard', 'express'], default: 'standard' },
    charge: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['booked', 'in-transit', 'out-for-delivery', 'delivered', 'cancelled'],
      default: 'booked',
    },
  },
  { timestamps: true }
);

parcelSchema.index({ customerId: 1, createdAt: -1 });
```

Customer and Hub key fields:

```js
// Customer
name: { type: String, required: true, trim: true },
email: { type: String, required: true, unique: true, lowercase: true, trim: true },
password: { type: String, required: true, select: false },
phone: { type: String, default: '' },
role: { type: String, enum: ['customer', 'agent', 'admin'], default: 'customer' }

// Hub
name: { type: String, required: true, trim: true },
city: { type: String, required: true, trim: true },
pincode: { type: String, required: true, match: [/^\d{6}$/, 'Pincode must be exactly 6 digits'] },
isOperational: { type: Boolean, default: true }
```

---

## 3. JWT auth guard — `backend/middleware/authGuard.js`

```js
const jwt = require('jsonwebtoken');

const authGuard = (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication token is missing' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: decoded.id, role: decoded.role };
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Invalid or expired authentication token' });
  }
};

module.exports = authGuard;
```

---

## 4. Role authorization — `backend/middleware/authorize.js`

```js
const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'You are not allowed to perform this action' });
  }
  next();
};

module.exports = authorize;
```

---

## 5. Global request logger — `backend/middleware/requestLogger.js`

```js
const requestLogger = (req, res, next) => {
  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
    console.log(`[${req.method}] ${req.originalUrl} ${res.statusCode} ${elapsedMs.toFixed(2)}ms`);
  });

  next();
};

module.exports = requestLogger;
```

---

## 6. Parcel body validation — `backend/middleware/validateParcel.js`

```js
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
  if (!originHubId) errors.push('originHubId is required');

  if (errors.length) {
    return res.status(400).json({ success: false, message: errors.join('; ') });
  }
  next();
};

module.exports = validateParcel;
```

---

## 7. Core parcel business rules — `backend/routes/parcelRoutes.js`

```js
const FLOW = ['booked', 'in-transit', 'out-for-delivery', 'delivered'];

// Server-side charge rule: ₹50 + ₹20/kg, ×1.5 for express, rounded to a rupee.
const calculateCharge = (weightKg, serviceType) => {
  const base = 50 + 20 * weightKg;
  return Math.round(serviceType === 'express' ? base * 1.5 : base);
};

// Customer books a parcel. Client-sent charge is ignored.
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

    // Fire-and-forget: do not wait for the 2-second notification.
    parcelEvents.emit('parcel-booked', {
      trackingId: parcel.trackingId,
      destinationCity: parcel.destinationCity,
      email: req.user.email,
    });

    return res.status(201).json({ success: true, parcel });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

// Own parcels, newest first, origin hub populated.
router.get('/my', authGuard, authorize('customer'), async (req, res) => {
  const parcels = await Parcel.find({ customerId: req.user.id })
    .sort({ createdAt: -1 })
    .populate('originHubId', 'name city');
  return res.json({ success: true, parcels });
});

// Owner-only cancellation; only a booked parcel can be cancelled.
router.patch('/:id/cancel', authGuard, async (req, res) => {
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
});

// Forward-only status transition.
router.patch('/:id/status', authGuard, authorize('agent', 'admin'), async (req, res) => {
  const parcel = await Parcel.findById(req.params.id);
  if (!parcel) return sendError(res, 404, 'Parcel not found');

  const currentIndex = FLOW.indexOf(parcel.status);
  const nextIndex = FLOW.indexOf(req.body.status);
  if (currentIndex === -1 || nextIndex !== currentIndex + 1) {
    return sendError(res, 400, 'Only the next status in the flow is allowed');
  }

  parcel.status = req.body.status;
  await parcel.save();
  return res.json({ success: true, parcel });
});
```

Database error mapping — `backend/utils/apiError.js`:

```js
const handleDatabaseError = (error, res) => {
  if (error.name === 'ValidationError') {
    const messages = Object.values(error.errors).map((item) => item.message);
    return res.status(400).json({ success: false, message: 'Validation failed', errors: messages });
  }
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || 'field';
    return res.status(409).json({ success: false, message: `${field} already exists` });
  }
  if (error.name === 'CastError') {
    return res.status(400).json({ success: false, message: `Invalid ${error.path}` });
  }
  return res.status(500).json({ success: false, message: 'Server error' });
};
```

---

## 8. Hub caching with `node-cache` — `backend/cache/hubCache.js` and `backend/routes/hubRoutes.js`

```js
// cache/hubCache.js
const NodeCache = require('node-cache');
const hubCache = new NodeCache({ stdTTL: 60, checkperiod: 60 });
const HUBS_KEY = 'hubs:all';
module.exports = { hubCache, HUBS_KEY };
```

```js
// routes/hubRoutes.js
router.get('/', async (req, res) => {
  const cached = hubCache.get(HUBS_KEY);
  if (cached) {
    res.set('X-Cache', 'HIT');
    return res.json({ success: true, hubs: cached });
  }

  const hubs = await Hub.find().sort({ createdAt: 1 }).lean();
  hubCache.set(HUBS_KEY, hubs);
  res.set('X-Cache', 'MISS');
  return res.json({ success: true, hubs });
});

// Agent toggles operational status and invalidates the cache.
router.patch('/:id', authGuard, authorize('agent', 'admin'), async (req, res) => {
  const hub = await Hub.findById(req.params.id);
  if (!hub) return sendError(res, 404, 'Hub not found');

  hub.isOperational = !hub.isOperational;
  await hub.save();
  hubCache.del(HUBS_KEY);

  return res.json({ success: true, hub });
});
```

---

## 9. Event emitter and async notification listener

`backend/events/parcelEvents.js`:

```js
const EventEmitter = require('events');

class ParcelEmitter extends EventEmitter {}

const parcelEvents = new ParcelEmitter();

module.exports = parcelEvents;
```

`backend/listeners/notificationListener.js`:

```js
const parcelEvents = require('../events/parcelEvents');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

parcelEvents.on('parcel-booked', async (payload) => {
  const { trackingId, destinationCity, email } = payload || {};
  const startedAt = new Date().toISOString();
  console.log(`[NOTIFY] start ${startedAt} trackingId=${trackingId} to=${email}`);

  try {
    await delay(2000); // simulate a 2-second SMS
    const finishedAt = new Date().toISOString();
    console.log(`[NOTIFY] done ${finishedAt} trackingId=${trackingId} destination=${destinationCity}`);
  } catch (error) {
    console.error('[NOTIFY] failed:', error.message);
  }
});
```

---

## 10. Frontend global auth state — `frontend/src/context/AuthContext.jsx`

```jsx
export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('sp_token') || '');
  const [customer, setCustomer] = useState(() => {
    const saved = localStorage.getItem('sp_customer');
    return saved ? JSON.parse(saved) : null;
  });

  const role = customer?.role || '';

  const login = (data) => {
    localStorage.setItem('sp_token', data.token);
    localStorage.setItem('sp_customer', JSON.stringify(data.customer));
    setToken(data.token);
    setCustomer(data.customer);
  };

  const logout = () => {
    localStorage.removeItem('sp_token');
    localStorage.removeItem('sp_customer');
    setToken('');
    setCustomer(null);
  };

  const value = useMemo(
    () => ({ customer, token, role, login, logout }),
    [customer, token, role]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
```

---

## 11. Protected route — `frontend/src/components/ProtectedRoute.jsx`

```jsx
export default function ProtectedRoute({ children, role }) {
  const { token, role: currentRole } = useAuth();

  if (!token) return <Navigate to="/" replace />;
  if (role && currentRole !== role) return <Navigate to="/my-parcels" replace />;

  return children;
}
```

---

## 12. Lazy-loaded Agent Panel route — `frontend/src/App.jsx`

```jsx
const AgentPanel = lazy(() => import('./pages/AgentPanel'));

<Routes>
  <Route path="/" element={<LoginPage />} />
  <Route path="/book" element={<ProtectedRoute><BookParcelPage /></ProtectedRoute>} />
  <Route path="/my-parcels" element={<ProtectedRoute><MyParcelsPage /></ProtectedRoute>} />
  <Route
    path="/agent"
    element={
      <ProtectedRoute role="agent">
        <AgentPanel />
      </ProtectedRoute>
    }
  />
  <Route path="*" element={<Navigate to="/" replace />} />
</Routes>
```

---

## 13. Reusable presentational ParcelCard — `frontend/src/components/ParcelCard.jsx`

```jsx
const STATUS_COLORS = {
  booked: '#2563eb',
  'in-transit': '#ea580c',
  'out-for-delivery': '#7c3aed',
  delivered: '#16a34a',
  cancelled: '#6b7280',
};

export default function ParcelCard({
  trackingId, destinationCity, weightKg, serviceType, status, charge, onCancel,
}) {
  return (
    <article className="card">
      <div className="card-top">
        <span className="tracking">{trackingId}</span>
        <span className="pill" style={{ background: STATUS_COLORS[status] || '#6b7280' }}>
          {status}
        </span>
      </div>

      <div className="card-body">
        <p><strong>To:</strong> {destinationCity}</p>
        <p><strong>Weight:</strong> {weightKg} kg</p>
        <p>
          <strong>Service:</strong> {serviceType}
          {serviceType === 'express' && <span className="tag">EXPRESS</span>}
        </p>
        <p><strong>Charge:</strong> ₹{charge}</p>
      </div>

      {status === 'booked' && (
        <button className="button danger small" onClick={() => onCancel(trackingId)}>
          Cancel
        </button>
      )}
    </article>
  );
}
```

---

## 14. Live estimated charge — `frontend/src/pages/BookParcelPage.jsx`

```jsx
// Derived during render from the other state values (not a separate state variable).
const weight = Number(weightKg) || 0;
const estimate = Math.round((50 + 20 * weight) * (serviceType === 'express' ? 1.5 : 1));

// ...
<p className="estimate">Estimated charge: ₹{estimate}</p>
```

Booking POST:

```jsx
const response = await fetch(`${API_URL}/parcels`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({
    originHubId,
    destinationCity,
    weightKg: Number(weightKg),
    serviceType,
  }),
});
const data = await response.json();
if (!response.ok) throw new Error(data.message || 'Booking failed');
setTrackingId(data.parcel.trackingId);
```

---

## 15. Fetch, loading, filter and cancel — `frontend/src/pages/MyParcelsPage.jsx`

```jsx
useEffect(() => {
  const load = async () => {
    try {
      const response = await fetch(`${API_URL}/parcels/my`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 401) {
        logout();
        navigate('/');
        return;
      }
      if (!response.ok) throw new Error('Request failed');

      const data = await response.json();
      setParcels(data.parcels || []);
    } catch {
      setError('Unable to load your parcels. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  load();
}, [token, logout, navigate]);
```

Cancel without re-fetch:

```jsx
const data = await response.json();
setParcels((current) =>
  current.map((parcel) => (parcel._id === target._id ? data.parcel : parcel))
);
```

Client-side filter:

```jsx
const visibleParcels =
  filter === 'All' ? parcels : parcels.filter((parcel) => parcel.status === filter);
```

---

## 16. Agent Panel placeholder — `frontend/src/pages/AgentPanel.jsx`

```jsx
export default function AgentPanel() {
  return (
    <section className="panel">
      <h1>Agent Panel</h1>
      <p className="muted">Status updates will appear here.</p>
      <div className="placeholder">Status update tools — placeholder</div>
    </section>
  );
}
```

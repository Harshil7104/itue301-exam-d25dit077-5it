# SwiftParcel — Courier Booking & Tracking System (SET A)

ITUE301 Advanced Web Development Frameworks — Open-Book Practical Examination  
Stack: **React (Vite) + Express.js + MongoDB (Mongoose)** + `jsonwebtoken`, `bcrypt`, `node-cache`, Node `events`

## Project structure

```
swiftparcel/
├── backend/                 # Express API (starts with node server.js / npm start)
│   ├── config/db.js
│   ├── cache/hubCache.js
│   ├── events/parcelEvents.js
│   ├── listeners/notificationListener.js
│   ├── middleware/          # requestLogger, authGuard, authorize, validateParcel
│   ├── models/              # Customer, Hub, Parcel
│   ├── routes/              # authRoutes, hubRoutes, parcelRoutes
│   ├── utils/apiError.js
│   ├── seed.js
│   ├── server.js
│   ├── .env.example
│   └── package.json
├── frontend/                # React + Vite
│   ├── src/
│   │   ├── components/      # NavBar, ProtectedRoute, ParcelCard
│   │   ├── context/         # AuthContext
│   │   ├── pages/           # LoginPage, BookParcelPage, MyParcelsPage, AgentPanel (lazy)
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   └── package.json
└── README.md
```

## Setup

### 1) Backend
```bash
cd backend
npm install
cp .env.example .env   # then fill real values
npm run seed           # seeds 3 hubs (1 non-operational) + an agent account
npm start              # starts with: node server.js
```

Backend runs on `http://localhost:5000` (or `PORT` from `.env`).

### 2) Frontend
```bash
cd frontend
npm install
cp .env.example .env   # VITE_API_URL=http://localhost:5000/api/v1
npm run dev
```

Frontend runs on the Vite dev URL (usually `http://localhost:5173`).

## Environment variables

`backend/.env` (see `backend/.env.example`):
- `MONGO_URI` — MongoDB connection string
- `JWT_SECRET` — secret used to sign JWTs
- `PORT` — API port (default 5000)

`frontend/.env` (see `frontend/.env.example`):
- `VITE_API_URL` — backend base URL, e.g. `http://localhost:5000/api/v1`

> Do not commit real `.env` files. Only `.env.example` is committed.

## Seeded accounts / data

- Agent (created by seed, role set directly in DB): `agent@swiftparcel.test` / `agent123`
- Hubs: Ahmedabad Central (380001, operational), Surat West (395001, operational), Vadodara Hub (390001, **not operational**)
- Customers register via `POST /api/v1/auth/register` (role is always forced to `customer`).

## API ( /api/v1 )

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | /auth/register | Public | Register customer (bcrypt, role forced to customer) |
| POST | /auth/login | Public | Verify password, issue JWT `{id,role}` (1h) |
| GET | /hubs | Public | List hubs (cached, `X-Cache: HIT/MISS`) |
| PATCH | /hubs/:id | Agent/Admin | Toggle `isOperational` (invalidates hub cache) |
| POST | /parcels | Customer | Book parcel (server computes charge) |
| GET | /parcels/my | Customer | Logged-in customer's parcels (newest first) |
| PATCH | /parcels/:id/cancel | Owner | Cancel own booked parcel (403 if not owner) |
| PATCH | /parcels/:id/status | Agent/Admin | Move parcel forward one status |

Charge rule (server-side): `charge = round((₹50 + ₹20 × weightKg) × (1.5 if express else 1))`.

---

## Task 2 — Lazy loading & performance evidence

### Build output (after lazy loading `AgentPanel` with `React.lazy` + `Suspense`)

```
vite v8.4.2 building client environment for production...
✓ 33 modules transformed.
dist/index.html                       0.45 kB │ gzip:  0.29 kB
dist/assets/index-D5mOWvRq.css        2.76 kB │ gzip:  0.96 kB
dist/assets/AgentPanel-CiQc4RnH.js    0.35 kB │ gzip:  0.23 kB  <-- separate AgentPanel chunk
dist/assets/index-DwX8Seua.js       268.20 kB │ gzip: 85.08 kB
✓ built in 107ms
```

### Bundle size table (before vs after lazy loading)

| Build | Main JS bundle | AgentPanel chunk | Notes |
|---|---:|---:|---|
| Before lazy loading (AgentPanel imported directly) | ~268.55 kB (single main chunk) | none (bundled into main) | AgentPanel code ships in the initial bundle for every user |
| After lazy loading (`React.lazy` + `Suspense`) | 268.20 kB (`index-DwX8Seua.js`) | 0.35 kB (`AgentPanel-CiQc4RnH.js`) | AgentPanel is split into its own chunk and downloaded only when `/agent` is opened |

**Evidence to capture for submission:**
1. Screenshot the `npm run build` output above showing the separate `AgentPanel-*.js` chunk.
2. In DevTools > Network, enable **Slow 3G**, load the app as a customer (AgentPanel chunk should NOT load), then navigate to `/agent` as an agent and screenshot the `AgentPanel-*.js` request appearing only then.

---

## Task 3 — Richardson Maturity Model (RMM)

**Level reached: Level 2 (HTTP Verbs).**

Justification: the API uses resource-based URIs under `/api/v1` (`/hubs`, `/parcels`, `/parcels/my`, `/parcels/:id/cancel`, `/parcels/:id/status`) and uses HTTP methods semantically (GET to read, POST to create, PATCH to update), with meaningful status codes (200/201/400/401/403/404/409/500). It does not reach Level 3 because responses do not include HATEOAS hypermedia links that advertise next possible actions.

---

## Task 5 — Caching evidence (GET /api/v1/hubs)

`node-cache` TTL = 60 seconds, key = `hubs:all`. `X-Cache: MISS` means MongoDB was queried; `X-Cache: HIT` means the response was served from memory. `PATCH /api/v1/hubs/:id` deletes the key so the next GET is a MISS.

### Response-time table (Postman)

| Request | X-Cache | Time (ms) |
|---|---|---:|
| GET /api/v1/hubs (1st) | MISS | _fill from Postman_ |
| GET /api/v1/hubs (2nd) | HIT  | _fill from Postman_ |
| GET /api/v1/hubs (3rd) | HIT  | _fill from Postman_ |
| GET /api/v1/hubs (4th, after 60s TTL expiry or after PATCH) | MISS | _fill from Postman_ |
| GET /api/v1/hubs (5th) | HIT  | _fill from Postman_ |
| GET /api/v1/hubs (6th) | HIT  | _fill from Postman_ |
| **Average MISS** | MISS | _avg of MISS rows_ |
| **Average HIT** | HIT | _avg of HIT rows_ |

**Interpretation (1 sentence):** HIT responses are faster than MISS responses because the API returns the hub list from in-process memory (`node-cache`) and skips the MongoDB query and network round trip; the first request (and any request after invalidation/TTL expiry) pays the database cost and repopulates the cache.

> To capture: in Postman call `GET http://localhost:5000/api/v1/hubs` 3 times (record times + `X-Cache` header), toggle a hub with `PATCH /api/v1/hubs/:id` (agent token) to invalidate, then call GET 3 more times and record.

### Event-driven async evidence (parcel booking notification)

`POST /api/v1/parcels` emits `parcel-booked` on a shared `EventEmitter` (`events/parcelEvents.js`). The listener (`listeners/notificationListener.js`) simulates a 2-second SMS and logs `[NOTIFY] start` / `[NOTIFY] done` with timestamps. The 201 response is sent immediately (no `await` on the notification).

**Expected console order (evidence to screenshot):**
```
[POST] /api/v1/parcels 201 12.34ms        <-- requestLogger: response already sent
[NOTIFY] start 2026-... trackingId=SP... to=customer@example.com
[NOTIFY] done  2026-... trackingId=SP... destination=Surat   (~2s later)
```
The request logger line appears before `[NOTIFY] done`, proving the API did not wait for the notification.

---

## Task 5(d) — Scaling analysis (3–5 lines)

Running 3 backend instances behind a load balancer breaks both in-memory mechanisms because each instance has its own process memory: a hub cache entry (or invalidation) exists only on the instance that handled the request, so other instances may serve stale hub data, and the `parcel-booked` event is emitted on the in-process `EventEmitter` of only the booking instance so a listener on another instance never runs (and a crash loses it). To keep the service stateless, replace `node-cache` with a shared external cache such as **Redis** (all instances read/write one cache key) and replace the in-process `EventEmitter` with a durable message broker/queue such as **RabbitMQ, Redis Streams, or BullMQ** so any worker instance can consume the notification job reliably.

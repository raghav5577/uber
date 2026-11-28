# Complete Railway Deployment Guide (Uber Clone)

This guide walks you through deploying your entire full-stack Uber system to [Railway](https://railway.app):
- **Frontend** (React + Vite + Leaflet UI)
- **API Gateway** (HTTP REST + WebSockets)
- **Ride Service** (PostgreSQL CRUD + State Machine)
- **Matching Service** (RabbitMQ Worker & Dispatcher)
- **Location Service** (Redis Geospatial Tracking)
- **Redis** & **RabbitMQ** (Internal Brokers)
- **PostgreSQL Database** (Existing live database on Supabase)

---

## 1. Architecture Overview on Railway

Inside a single Railway project, your services communicate privately over Railway's internal DNS network:

```
[ Rider / Driver Browser ]
       │
       ├─► https://frontend.up.railway.app (Frontend UI)
       │
       └─► https://gateway.up.railway.app (Gateway REST & Live WSS)
                 │
                 ├──► Redis (Railway Service)
                 ├──► http://ride-service.railway.internal:3001
                 │         ├─► Supabase PostgreSQL (AWS ap-south-1)
                 │         ├─► RabbitMQ (Railway Service)
                 │         └─► Redis (Railway Service)
                 ├──► http://matching-service.railway.internal:3002
                 │         ├─► RabbitMQ
                 │         └─► Redis
                 └──► http://location-service.railway.internal:3003
                           └─► Redis
```

---

## 2. Step-by-Step Deployment Instructions

### Step 1: Push Your Code to GitHub
Ensure your latest changes are committed and pushed to your GitHub repository:
```bash
git add .
git commit -m "Configure dynamic API URLs and Dockerfile for deployment"
git push origin main
```

---

### Step 2: Create a New Project on Railway
1. Go to [railway.app](https://railway.app) and sign in with GitHub.
2. Click **"New Project"** → **"Empty Project"**.

---

### Step 3: Add Managed Redis
1. In your project canvas, click **`+ New`** → **`Database`** → **`Add Redis`**.
2. Railway creates a Redis instance automatically.
3. Note: In Railway, other services can access it using the environment variable reference `${{Redis.REDIS_URL}}`.

---

### Step 4: Add RabbitMQ
1. Click **`+ New`** → **`Docker Image`**.
2. Enter: `rabbitmq:3-management-alpine`
3. Click on the new RabbitMQ service box → go to **Settings**:
   - Change the service name to `rabbitmq`.
4. Go to **Variables** tab and add:
   ```env
   RABBITMQ_DEFAULT_USER=guest
   RABBITMQ_DEFAULT_PASS=guest
   ```
5. Note: RabbitMQ is accessible internally to other services at `amqp://guest:guest@rabbitmq.railway.internal:5672`.

---

### Step 5: Deploy the Backend Microservices

For each microservice, click **`+ New`** → **`GitHub Repo`** → select your repo.

#### A. `ride-service`
1. Go to **Settings**:
   - **Service Name**: `ride-service`
   - **Root Directory**: `/ride-service`
2. Go to **Variables** tab and add:
   ```env
   PORT=3001
   INTERNAL_KEY=your-secure-internal-key-123
   DATABASE_URL=postgresql://postgres.hrbsgowougfqsaedptid:Uber@123FSD@aws-1-ap-south-1.pooler.supabase.com:5432/postgres
   DB_SSL=true
   REDIS_URL=${{Redis.REDIS_URL}}
   RABBITMQ_URL=amqp://guest:guest@rabbitmq.railway.internal:5672
   MATCHING_SERVICE_URL=http://matching-service.railway.internal:3002
   LOCATION_SERVICE_URL=http://location-service.railway.internal:3003
   ```

#### B. `matching-service`
1. Go to **Settings**:
   - **Service Name**: `matching-service`
   - **Root Directory**: `/matching-service`
2. Go to **Variables** tab and add:
   ```env
   PORT=3002
   INTERNAL_KEY=your-secure-internal-key-123
   REDIS_URL=${{Redis.REDIS_URL}}
   RABBITMQ_URL=amqp://guest:guest@rabbitmq.railway.internal:5672
   RIDE_SERVICE_URL=http://ride-service.railway.internal:3001
   LOCATION_SERVICE_URL=http://location-service.railway.internal:3003
   ```

#### C. `location-service`
1. Go to **Settings**:
   - **Service Name**: `location-service`
   - **Root Directory**: `/location-service`
2. Go to **Variables** tab and add:
   ```env
   PORT=3003
   INTERNAL_KEY=your-secure-internal-key-123
   REDIS_URL=${{Redis.REDIS_URL}}
   ```

#### D. `gateway` (Public API & WebSockets)
1. Go to **Settings**:
   - **Service Name**: `gateway`
   - **Root Directory**: `/gateway`
   - Under **Networking**, click **"Generate Domain"** (this gives you a public HTTPS URL like `https://gateway-production-xxxx.up.railway.app`).
2. Go to **Variables** tab and add:
   ```env
   PORT=3000
   NODE_ENV=production
   JWT_SECRET=your-secure-jwt-secret-here
   REDIS_URL=${{Redis.REDIS_URL}}
   RIDE_SERVICE_URL=http://ride-service.railway.internal:3001
   LOCATION_SERVICE_URL=http://location-service.railway.internal:3003
   ```

---

### Step 6: Deploy the Frontend
1. Click **`+ New`** → **`GitHub Repo`** → select your repo.
2. Go to **Settings**:
   - **Service Name**: `frontend`
   - **Root Directory**: `/frontend`
   - Under **Networking**, click **"Generate Domain"** (this gives you your live app URL like `https://frontend-production-xxxx.up.railway.app`).
3. Go to **Variables** tab and add:
   ```env
   VITE_API_URL=https://gateway-production-xxxx.up.railway.app
   ```
   *(Replace with the actual public URL generated by your Gateway service in Step 5D!)*

Railway will build the Docker container and start serving your React UI immediately.

---

## 3. Post-Deployment Verification Checklist

1. **Gateway Health**:
   Open in browser: `https://<your-gateway-url>/health`
   Expected response: `{"service":"gateway","ok":true}`
2. **Frontend UI**:
   Open: `https://<your-frontend-url>`
   - Verify Rider booking view loads with interactive map and nearby vehicles.
   - Verify Driver console at `/driver` connects and toggles Online/Offline.
3. **Trip Dispatch & Real-Time Flow**:
   - Request a ride on the Rider tab.
   - Notice the incoming offer appearing on the Driver tab in real time via WebSockets.
   - Start trip with PIN, then complete trip to verify the payment and rating popups appear on both screens.

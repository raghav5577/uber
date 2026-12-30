# System Architecture & Technical Working Guide

This document provides a comprehensive technical overview of the distributed microservices architecture, data pipelines, message brokers, state machines, and cross-device synchronization protocols implemented in this project.

---

## 1. High-Level Architectural Topology

```mermaid
flowchart TD
    subgraph Clients["Clients & Edge"]
        RiderClient["Rider Client (Web / Mobile PWA)"]
        DriverClient["Driver Portal (Fleet App)"]
        Nginx["Nginx Reverse Proxy (:80)"]
    end

    subgraph GatewayLayer["Gateway & Real-Time Layer (:3000)"]
        Gateway["API Gateway (Express)"]
        WSS["WebSocket Server (ws + Redis Pub/Sub)"]
        Sim["Driver Location Simulator"]
    end

    subgraph Microservices["Core Microservices"]
        RideService["Ride Service (:3001)\nState Machine & Fares"]
        MatchingService["Matching Service (:3002)\nDispatch & Radius Search"]
        LocationService["Location Service (:3003)\nGeospatial Engine"]
    end

    subgraph DataPlane["Data & Messaging Infrastructure"]
        RabbitMQ["RabbitMQ (:5672)\nAMQP Event Broker"]
        Redis["Redis 7 (:6379)\nGEO Indices, Pub/Sub, Locks"]
        Postgres["PostgreSQL / Supabase\nPersistent Store & RLS"]
    end

    RiderClient -->|HTTP / WebSocket| Nginx
    DriverClient -->|HTTP / WebSocket| Nginx
    Nginx -->|Reverse Proxy| Gateway

    Gateway -->|JWT Auth, Route Proxy| RideService
    Gateway -->|Forward Location Queries| LocationService
    Gateway <-->|Pub/Sub Channels| Redis
    Gateway <-->|Active Trips & Users DB| Postgres

    RideService -->|Publish 'ride.requested'| RabbitMQ
    RideService -->|Query Nearby Drivers| LocationService
    RideService <-->|Advisory Lock & Trip Lifecycle| Postgres

    RabbitMQ -->|Consume 'ride.requested'| MatchingService
    MatchingService -->|GEORADIUS Query| LocationService
    MatchingService -->|Atomic 15s Offer Locks| Redis
    MatchingService -->|Assign Driver| RideService

    LocationService <-->|GEOADD / GEOSEARCH| Redis
    Sim -->|Simulate Driver Telemetry| LocationService
```

---

## 2. Microservice Decomposition & Core Responsibilities

### 2.1. Nginx Reverse Proxy (`:80`)
- **Role**: Edge ingress point for all client traffic.
- **Implementation**: Binds to port `80` and reverse-proxies HTTP and WebSocket upgrade traffic to the API Gateway (`:3000`).
- **Configuration** (`nginx/nginx.conf`): Passes through client IP addresses (`X-Forwarded-For`), HTTP headers, and handles HTTP-to-WebSocket connection upgrades seamlessly (`Upgrade $http_upgrade`, `Connection "upgrade"`).

### 2.2. API Gateway (`:3000`)
- **Role**: Edge security, protocol translation, rate limiting, and reverse proxying to downstream services.
- **Authentication**: JWT verification middleware (`authenticate.js`) guards downstream routes while permitting public traffic on `/auth` and `/fleet`.
- **Reverse Proxy Routing (`proxyRoutes.js`, `upstreams.js`)**:
  - `/fare/*`, `/rides/*`, `/drivers/status/*` $\rightarrow$ **Ride Service (`:3001`)**
  - `/drivers/location/*` $\rightarrow$ **Location Service (`:3003`)**
- **Real-Time WebSocket Server (`webSocketServer.js`)**:
  - Attached to the gateway HTTP server, verifying JWTs on connection upgrade.
  - Maintains `userId -> Set<WebSocket>` connection pools.
  - Subscribes dynamically to Redis Pub/Sub channels (`user:<userId>`, `ride:<rideId>`).
  - Routes real-time WebRTC/VoIP call signalling, chat messages, driver acceptance, and live vehicle location coordinates.
- **Fleet & Trips Controller (`fleetController.js`)**:
  - Interfaces directly with PostgreSQL to manage registered drivers (`drivers` table) and cross-device active trips (`active_trips` table).
- **Driver Location Simulator (`driverLocationSimulator.js`)**:
  - Simulates active driver movement along Delhi NCR road networks, periodically pushing simulated coordinates to the Location Service.

### 2.3. Location Service (`:3003`)
- **Role**: High-throughput, low-latency geospatial index for available and in-service drivers.
- **Geospatial Storage**: Leverages Redis Geospatial commands (`GEOADD`, `GEOSEARCH`) under the key `drivers:locations`.
- **Heartbeat & Liveness**:
  - Accompanies every location ping with a Redis key: `driver:<id>:alive` with a 30-second TTL (`EX 30`).
  - If a driver disconnects or drops out of network range, the key expires automatically.
- **Proximity Queries**:
  - Implements `getNearbyDrivers(lat, lng, radiusKm)` using `GEOSEARCH ... FROMLONLAT <lng> <lat> BYRADIUS <radius> km ASC WITHDIST`.
  - Filters query results against active `alive` keys to ensure stale drivers are never matched.

### 2.4. Matching Service (`:3002`)
- **Role**: Intelligent, distributed driver dispatch and offer lifecycle engine.
- **Asynchronous AMQP Consumer**: Listens to the `ride.requested` event queue on RabbitMQ.
- **Stepwise Expanding Radius Algorithm**:
  1. Inspects request pickup coordinates `(lat, lng)`.
  2. Expands search radii incrementally: **2 km $\rightarrow$ 5 km $\rightarrow$ 10 km**.
  3. Queries Location Service for drivers within the current radius.
  4. Filters out candidates who have already declined this ride (tracked in Redis set `declined:<rideId>`).
  5. Queries Ride Service to verify the driver’s operational status is `available`.
  6. **Atomic Offer Locking**: Acquires a distributed lock `offer:lock:<driverId>` in Redis using `SET NX EX 15`. This guarantees a driver is never offered two trips concurrently.
  7. Assigns the driver to the ride record in PostgreSQL and fires a WebSocket dispatch alert to the driver client with a 15-second countdown timer.
  8. If the 15-second timer expires without an answer, the offer is retracted and forwarded to the next nearest candidate.
  9. If all radii and candidates are exhausted, the ride status transitions to `no-driver-found`.

### 2.5. Ride Service (`:3001`)
- **Role**: Core business domain, dynamic pricing engine, and trip state machine.
- **Trip Lifecycle State Machine**:
  $$\text{fare-estimated} \xrightarrow{\text{rider requests}} \text{requested} \xrightarrow{\text{driver accepts}} \text{accepted} \xrightarrow{\text{driver arrives}} \text{arrived} \xrightarrow{\text{OTP/PIN starts ride}} \text{in\_progress} \xrightarrow{\text{driver completes}} \text{completed}$$
- **Postgres Advisory Locks & Automated Migrations (`migrate.js`)**:
  - Uses `pg_advisory_xact_lock(725347151)` across instances on startup to ensure sequential and idempotent execution of `schema.sql` and `trip-lifecycle.sql`.
- **Dynamic Fare Engine (`fareService.js`)**:
  - Computes distance using the Haversine formula, calculates traffic and surge multipliers, and factors base fees and per-kilometer rates across vehicle tiers (Uber Go, Go Sedan, Premier, Uber Auto, Moto).
- **Asynchronous Decoupling & Resilient Fallback**:
  - Publishes `ride.requested` events to RabbitMQ upon rider request.
  - Includes a resilient HTTP fallback to notify Matching Service directly if RabbitMQ is temporarily unreachable.

---

## 3. Data Plane & Infrastructure

| Technology | Role | Key Configuration / Data Structures |
| :--- | :--- | :--- |
| **PostgreSQL** | Primary Relational Store | Tables: `users`, `drivers`, `rides`, `active_trips`, `trip_reservations`. Row Level Security (RLS) enabled. |
| **Redis 7** | In-Memory Engine | Geospatial (`GEOADD`, `GEOSEARCH`), Distributed Locks (`SET NX EX`), Driver Liveness TTLs, Pub/Sub channels. |
| **RabbitMQ** | Asynchronous Message Broker | Exchange/Queue: `ride.requested` (AMQP protocol). Decouples ride request submission from matching computation. |
| **Docker Compose** | Orchestration | Coordinates health checks (`rabbitmq-diagnostics`, `redis-cli ping`, HTTP health endpoints) and container startup order. |

---

## 4. End-to-End Ride Lifecycle Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Rider as Rider Client
    participant Gateway as API Gateway
    participant RideSvc as Ride Service
    participant Rabbit as RabbitMQ
    participant MatchSvc as Matching Service
    participant LocSvc as Location Service
    participant Redis as Redis
    actor Driver as Driver Partner

    Rider->>Gateway: POST /fare (Pickup & Dropoff Coordinates)
    Gateway->>RideSvc: Proxy /fare
    RideSvc-->>Gateway: Quote ID, Estimated Fare & Route
    Gateway-->>Rider: Return Fare Quotation

    Rider->>Gateway: POST /rides (Request Ride with Quote ID)
    Gateway->>RideSvc: markRequested() in DB
    RideSvc->>Rabbit: Publish "ride.requested" (AMQP)
    RideSvc-->>Rider: 201 Created (Status: searching/requested)

    Rabbit->>MatchSvc: Consume "ride.requested"
    MatchSvc->>LocSvc: GET /drivers/nearby?lat=...&lng=...&radius=2km
    LocSvc->>Redis: GEOSEARCH drivers:locations
    Redis-->>LocSvc: Sorted Nearest Drivers
    LocSvc-->>MatchSvc: Candidate Driver List

    MatchSvc->>Redis: SET offer:lock:<driverId> NX EX 15
    MatchSvc->>RideSvc: PATCH /rides/:id/assign-driver
    MatchSvc->>Gateway: Push Notification / WebSocket Dispatch
    Gateway->>Driver: Incoming Trip Request Modal (15s countdown)

    Driver->>Gateway: POST /rides/:id/accept
    Gateway->>RideSvc: markAccepted() (Atomic DB update)
    RideSvc->>Redis: PUBLISH user:<riderId> RIDE_ACCEPTED
    Redis->>Gateway: Deliver WS event
    Gateway->>Rider: Driver Found! (Name, Plate, Vehicle, Live GPS)

    Driver->>Gateway: PATCH /fleet/active-trips/:id (Start Trip with PIN)
    Gateway->>Rider: Live Route Tracking & Simulated Movement

    Driver->>Gateway: POST /rides/:id/complete
    Gateway->>RideSvc: markCompleted() & credit Driver Earnings
    Gateway->>Rider: "You've Arrived!" Receipt & Rating Modal
```

---

## 5. Cross-Device Synchronization Protocol

When the same account is accessed simultaneously across multiple physical devices (e.g. PC browser and Mobile phone):

1. **Hybrid Synchronization Architecture**:
   - **Persistent WebSockets (`/ws`)**: Provides immediate, sub-second event delivery (voice calling, instant driver assignment, coordinate streams).
   - **Continuous HTTP Polling (`/fleet/active-trips`)**: Frontend runs a 1,000 ms polling cycle against PostgreSQL. This guarantees state recovery if a mobile browser suspends background WebSockets or enters low-power sleep mode.

2. **Cascading Identity Matching**:
   - Because different clients or sessions may initialize local rider tokens with differing string formats, the system resolves identity across devices via:
     $$\text{Matched} \iff (\text{trip.riderId} = \text{user.id}) \lor (\text{trip.riderEmail} = \text{user.email}) \lor (\text{trip.riderPhone} = \text{user.phone})$$

3. **Receipt Modal Persistence**:
   - When a trip transitions to `completed`, the receipt modal ("You've Arrived!" + Fare Breakdown + Star Rating) is kept open on client devices and decoupled from remote trip deletion.
   - When the rider clicks **"Done / Book another ride"**, the trip is removed from the active store, and the other device follows by returning cleanly to the home booking view.

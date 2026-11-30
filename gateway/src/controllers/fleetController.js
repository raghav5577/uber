const { pool } = require('../config/db');
const AppError = require('../utils/AppError');

/**
 * GET /fleet/drivers
 * Returns all drivers persisted in PostgreSQL
 */
exports.getAllDrivers = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT
        id,
        name,
        email,
        phone,
        vehicle,
        plate,
        tier,
        vehicle_type AS "vehicleType",
        rating,
          today_earnings AS "todayEarnings",
        today_trips AS "todayTrips",
        acceptance_rate AS "acceptanceRate",
        cancellation_rate AS "cancellationRate",
        online_hours AS "onlineHours",
        stationed_area AS "stationedArea",
        current_lat AS "currentLat",
        current_lng AS "currentLng",
        heading,
        status,
        metadata,
        created_at AS "createdAt",
        updated_at AS "updatedAt"
       FROM drivers
       ORDER BY id ASC;`
    );
    res.json({ drivers: rows });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /fleet/drivers/:id
 */
exports.getDriverById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      `SELECT
        id,
        name,
        email,
        phone,
        vehicle,
        plate,
        tier,
        vehicle_type AS "vehicleType",
        rating,
        trips,
        today_earnings AS "todayEarnings",
        today_trips AS "todayTrips",
        acceptance_rate AS "acceptanceRate",
        cancellation_rate AS "cancellationRate",
        online_hours AS "onlineHours",
        stationed_area AS "stationedArea",
        current_lat AS "currentLat",
        current_lng AS "currentLng",
        heading,
        status,
        metadata
       FROM drivers
       WHERE id = $1 LIMIT 1;`,
      [id]
    );
    if (rows.length === 0) {
      throw new AppError(404, `Driver with ID ${id} not found`);
    }
    res.json({ driver: rows[0] });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /fleet/drivers/:id
 * Updates driver status, location, earnings, or profile in PostgreSQL
 */
exports.updateDriver = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      status,
      currentLat,
      currentLng,
      heading,
      trips,
      rating,
      acceptanceRate,
      cancellationRate,
      onlineHours,
      stationedArea
    } = req.body || {};

    const updates = [];
    const values = [];
    let idx = 1;

    if (status !== undefined) {
      if (!['available', 'offline'].includes(status)) throw new AppError(400, 'Invalid availability');
      updates.push(`status = $${idx++}`);
      values.push(status);
    }
    if (currentLat !== undefined) {
      updates.push(`current_lat = $${idx++}`);
      values.push(currentLat);
    }
    if (currentLng !== undefined) {
      updates.push(`current_lng = $${idx++}`);
      values.push(currentLng);
    }
    if (heading !== undefined) {
      updates.push(`heading = $${idx++}`);
      values.push(heading);
    }
    if (rating !== undefined) {
      updates.push(`rating = $${idx++}`);
      values.push(rating);
    }
    if (acceptanceRate !== undefined) {
      updates.push(`acceptance_rate = $${idx++}`);
      values.push(acceptanceRate);
    }
    if (cancellationRate !== undefined) {
      updates.push(`cancellation_rate = $${idx++}`);
      values.push(cancellationRate);
    }
    if (onlineHours !== undefined) {
      updates.push(`online_hours = $${idx++}`);
      values.push(onlineHours);
    }
    if (stationedArea !== undefined) {
      updates.push(`stationed_area = $${idx++}`);
      values.push(stationedArea);
    }

    if (updates.length === 0) {
      throw new AppError(400, 'No valid driver update fields provided');
    }

    updates.push(`updated_at = now()`);
    values.push(id);

    const query = `
      UPDATE drivers
      SET ${updates.join(', ')}
      WHERE id = $${idx} ${status !== undefined ? "AND status <> 'inRide'" : ''}
      RETURNING
        id,
        name,
        email,
        phone,
        vehicle,
        plate,
        tier,
        vehicle_type AS "vehicleType",
        rating,
        trips,
        today_earnings AS "todayEarnings",
        today_trips AS "todayTrips",
        acceptance_rate AS "acceptanceRate",
        cancellation_rate AS "cancellationRate",
        online_hours AS "onlineHours",
        stationed_area AS "stationedArea",
        current_lat AS "currentLat",
        current_lng AS "currentLng",
        heading,
        status;
    `;

    const { rows } = await pool.query(query, values);
    if (rows.length === 0) {
      if (status !== undefined && (await pool.query('SELECT 1 FROM drivers WHERE id = $1', [id])).rowCount) {
        throw new AppError(409, 'Driver is on a trip');
      }
      throw new AppError(404, 'Driver not found');
    }

    res.json({ message: 'Driver updated successfully in database', driver: rows[0] });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /fleet/riders
 * Returns all riders persisted in PostgreSQL
 */
exports.getAllRiders = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT
        id,
        name,
        email,
        phone,
        role,
        rating,
        trips,
        home_area AS "homeArea",
        avatar,
        created_at AS "createdAt"
       FROM users
       WHERE role = 'rider'
       ORDER BY created_at ASC;`
    );
    res.json({ riders: rows });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /fleet/riders/:id
 * Updates rider profile (rating, trips, home_area, etc.)
 */
exports.updateRider = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, phone, rating, trips, homeArea, avatar } = req.body || {};

    const updates = [];
    const values = [];
    let idx = 1;

    if (name !== undefined) {
      updates.push(`name = $${idx++}`);
      values.push(name);
    }
    if (phone !== undefined) {
      updates.push(`phone = $${idx++}`);
      values.push(phone);
    }
    if (rating !== undefined) {
      updates.push(`rating = $${idx++}`);
      values.push(rating);
    }
    if (trips !== undefined) {
      updates.push(`trips = $${idx++}`);
      values.push(trips);
    }
    if (homeArea !== undefined) {
      updates.push(`home_area = $${idx++}`);
      values.push(homeArea);
    }
    if (avatar !== undefined) {
      updates.push(`avatar = $${idx++}`);
      values.push(avatar);
    }

    if (updates.length === 0) {
      throw new AppError(400, 'No rider update fields provided');
    }

    updates.push(`updated_at = now()`);
    values.push(id);

    const query = `
      UPDATE users
      SET ${updates.join(', ')}
      WHERE id = $${idx}
      RETURNING id, name, email, phone, role, rating, trips, home_area AS "homeArea", avatar, updated_at;
    `;

    const { rows } = await pool.query(query, values);
    if (rows.length === 0) {
      throw new AppError(404, `Rider with ID ${id} not found`);
    }

    res.json({ message: 'Rider updated successfully in database', rider: rows[0] });
  } catch (err) {
    next(err);
  }
};

// Compatibility endpoint for callers that need the balance after completion.
exports.creditTrip = async (req, res, next) => {
  try {
    const { tripId } = req.body || {};
    if (!tripId) throw new AppError(400, 'tripId is required');
    const { rows } = await pool.query(
      `SELECT d.id, d.today_earnings AS "todayEarnings", d.today_trips AS "todayTrips", d.trips, d.status
       FROM drivers d JOIN trip_credits c ON c.driver_id = d.id
       WHERE c.trip_id = $1 AND d.id = $2`,
      [tripId, req.params.id]
    );
    if (!rows[0]) throw new AppError(404, 'No credit for this trip and driver');
    res.json({ success: true, driver: rows[0] });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /users
 * Returns all registered users from database
 */
exports.getAllUsers = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT
        id,
        name,
        email,
        phone,
        role,
        rating,
        trips,
        home_area AS "homeArea",
        avatar,
        created_at AS "createdAt"
       FROM users
       ORDER BY created_at ASC;`
    );
    res.json({ users: rows });
  } catch (err) {
    next(err);
  }
};

const tripSelect = `SELECT
        t.id,
        t.rider_id AS "riderId",
        t.rider_name AS "riderName",
        t.rider_email AS "riderEmail",
        t.rider_phone AS "riderPhone",
        t.rider_rating AS "riderRating",
        t.driver_id AS "driverId",
        COALESCE(t.driver_name, d.name) AS "driverName",
        d.vehicle AS "vehicle",
        d.plate AS "plate",
        d.phone AS "phone",
        d.rating AS "rating",
        d.trips AS "driverTrips",
        d.vehicle_type AS "vehicleType",
        t.tier,
        t.fare,
        t.otp,
        t.pin,
        t.status,
        t.source,
        t.destination,
        t.route_coordinates AS "routeCoordinates",
        t.car_position AS "carPosition",
        t.call_state AS "callState",
        t.created_at AS "createdAt",
        t.updated_at AS "updatedAt",
        t.tracking_started_at AS "trackingStartedAt",
        t.ended_at AS "endedAt",
        t.rider_settled_at AS "riderSettledAt",
        t.rider_payment AS "riderPayment",
        t.driver_settled_at AS "driverSettledAt"
       FROM active_trips t
       LEFT JOIN drivers d ON t.driver_id = d.id
`;
const transitions = {
  accepted: ['searching', 'requested'],
  arrived: ['accepted'],
  in_progress: ['arrived'],
  completed: ['in_progress'],
  'no-driver-found': ['searching', 'requested']
};

async function readTrip(id) {
  const { rows } = await pool.query(`${tripSelect} WHERE t.id::text = $1`, [id]);
  return rows[0];
}

function lifecycleError(err) {
  if (err.code === '23505') return new AppError(409, 'Rider or driver already has an open trip');
  if (err.code === '23514') return new AppError(409, err.message);
  return err;
}

function notifyTransition(trip, type) {
  const { publisher } = require('../config/redis');
  const data = { rideId: trip.id, riderId: trip.rider_id, driverId: trip.driver_id, status: trip.status };
  for (const id of new Set([trip.rider_id, trip.driver_id].filter(Boolean))) {
    publisher.publish(`user:${id}`, JSON.stringify({ type, data })).catch(() => {});
  }
}

exports.getAllActiveTrips = async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const { rows } = await pool.query(
      `${tripSelect} WHERE trip_is_open(t.status) ORDER BY t.created_at DESC, t.id DESC`
    );
    res.json({ trips: rows, serverTime: Date.now() });
  } catch (err) {
    next(err);
  }
};

exports.getActiveTripById = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const trip = await readTrip(req.params.id);
    if (!trip) throw new AppError(404, 'Trip not found');
    res.json({ trip, serverTime: Date.now() });
  } catch (err) {
    next(err);
  }
};

// POST is create-only. Retries of an existing ID never change its stored state.
exports.saveActiveTrip = async (req, res, next) => {
  try {
    const trip = req.body || {};
    const { id, riderId, riderEmail, source, destination } = trip;
    const fare = Number(trip.fare);
    const pin = String(trip.pin || trip.otp || '');
    if (typeof id !== 'string' || !id || typeof riderId !== 'string' || !riderId.trim() ||
        !source || !destination || trip.fare == null || !Number.isFinite(fare) || fare < 0 ||
        !/^\d{4}$/.test(pin)) {
      throw new AppError(400, 'Trip ID, rider, route, fare and four-digit PIN are required');
    }
    if (trip.status && !['searching', 'requested'].includes(trip.status)) {
      throw new AppError(409, 'A new trip must begin with a search');
    }

    const { rows: accounts } = await pool.query(
      `SELECT id::text AS id FROM users
       WHERE role = 'rider' AND (id::text = $1 OR lower(email) = lower(NULLIF($2, '')))
       ORDER BY (id::text = $1) DESC LIMIT 2`,
      [riderId, riderEmail || '']
    );
    const canonicalId = accounts[0]?.id === riderId || accounts.length === 1 ? accounts[0].id : riderId;

    await pool.query(
      `INSERT INTO active_trips (
        id, rider_id, rider_name, rider_email, rider_phone, rider_rating,
        tier, fare, otp, pin, status, source, destination, route_coordinates
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, 'searching', $10, $11, $12)
      ON CONFLICT (id) DO NOTHING`,
      [id, canonicalId, trip.riderName || 'Rider', riderEmail, trip.riderPhone, trip.riderRating,
        trip.tier || 'uber_go', fare, pin, JSON.stringify(source), JSON.stringify(destination),
        JSON.stringify(trip.routeCoordinates || [])]
    );

    const saved = await readTrip(id);
    if (saved?.riderId !== canonicalId || !['searching', 'requested'].includes(saved.status)) {
      throw new AppError(409, 'Trip already exists');
    }
    res.status(201).json({ trip: saved });
  } catch (err) {
    next(lifecycleError(err));
  }
};

exports.updateActiveTrip = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, driverId, pin, carPosition } = req.body || {};
    if (!status) {
      if (!carPosition) throw new AppError(400, 'No trip update provided');
      const result = await pool.query(
        `UPDATE active_trips SET car_position = $2, updated_at = now()
         WHERE id::text = $1 AND trip_is_open(status)`,
        [id, JSON.stringify(carPosition)]
      );
      if (!result.rowCount) throw new AppError(409, 'Trip is closed or missing');
      return res.json({ trip: await readTrip(id) });
    }
    if (!Object.hasOwn(transitions, status) || (status !== 'no-driver-found' && !driverId)) {
      throw new AppError(400, 'A valid transition and its assigned driver are required');
    }

    const { rows } = await pool.query(
      `UPDATE active_trips SET status = $2,
         driver_id = CASE WHEN $2 = 'accepted' THEN $3 ELSE driver_id END,
         driver_name = CASE WHEN $2 = 'accepted' THEN (SELECT name FROM drivers WHERE id = $3) ELSE driver_name END,
         updated_at = now()
       WHERE id::text = $1 AND status = ANY($4::text[])
         AND CASE WHEN $2 IN ('accepted', 'no-driver-found')
                  THEN driver_id IS NULL ELSE driver_id = $3 END
         AND ($2 <> 'in_progress' OR COALESCE(pin, otp) = $5)
       RETURNING *`,
      [id, status, driverId || null, transitions[status], pin || null]
    );

    const trip = await readTrip(id);
    if (!trip) throw new AppError(404, 'Trip not found');
    if (!rows[0] && (trip.status !== status || (driverId && trip.driverId !== driverId) ||
        (status === 'in_progress' && String(trip.pin || trip.otp) !== String(pin)))) {
      throw new AppError(409, 'Trip changed or is already assigned');
    }
    if (rows[0]) notifyTransition(rows[0], {
      accepted: 'RIDE_ACCEPTED', arrived: 'RIDE_ARRIVED', in_progress: 'TRIP_STARTED',
      completed: 'RIDE_COMPLETED', 'no-driver-found': 'NO_DRIVER_FOUND'
    }[status]);
    res.json({ trip });
  } catch (err) {
    next(lifecycleError(err));
  }
};

exports.settleActiveTrip = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role, participantId, payment } = req.body || {};
    if (!['rider', 'driver'].includes(role) || !participantId) {
      throw new AppError(400, 'Settlement requires a trip participant');
    }
    const settledAt = role === 'rider' ? 'rider_settled_at' : 'driver_settled_at';
    const participant = role === 'rider' ? 'rider_id' : 'driver_id';
    const values = [id, participantId];
    let paymentUpdate = '';
    if (role === 'rider') {
      const { method, tip = 0 } = payment || {};
      if (payment && (typeof method !== 'string' || method.length > 40 ||
          !Number.isFinite(tip) || tip < 0)) throw new AppError(400, 'Invalid payment details');
      values.push(payment ? JSON.stringify({ method, tip }) : null);
      paymentUpdate = ', rider_payment = CASE WHEN rider_settled_at IS NULL THEN $3::jsonb ELSE rider_payment END';
    }
    const { rowCount } = await pool.query(
      `UPDATE active_trips SET ${settledAt} = COALESCE(${settledAt}, now())${paymentUpdate}
       WHERE id::text = $1 AND status = 'completed' AND ${participant} = $2`,
      values
    );
    if (!rowCount) throw new AppError(409, 'Only a completed trip can be settled by its participant');
    res.json({ trip: await readTrip(id) });
  } catch (err) {
    next(err);
  }
};

exports.setCallState = async (req, res, next) => {
  try {
    const { id } = req.params;
    const callState = req.body || {};
    const { rideId, status, startedAt, callId, callerRole, callerId, targetId } = callState;
    if (rideId !== id || !Number.isSafeInteger(startedAt) ||
        !['ringing', 'connected', 'ended'].includes(status) ||
        !['rider', 'driver'].includes(callerRole) || !callerId || !targetId ||
        (callId !== undefined && (typeof callId !== 'string' || !callId))) {
      throw new AppError(400, 'Invalid trip call');
    }

    const { rows } = await pool.query(
      `UPDATE active_trips SET call_state = $1::jsonb, updated_at = now()
       WHERE id::text = $2 AND trip_is_open(status)
         AND CASE $6::text
           WHEN 'rider' THEN rider_id = $7 AND driver_id = $8
           ELSE driver_id = $7 AND rider_id = $8
         END
         AND (
           ($3::text = 'ringing' AND (call_state IS NULL OR call_state->>'startedAt' IS NULL OR (
             call_state->>'status' = 'ended' AND
             CASE WHEN jsonb_typeof(call_state->'startedAt') = 'number'
                  THEN (call_state->>'startedAt')::numeric < $4::numeric ELSE true END
           )))
           OR (
             COALESCE(call_state->>'callId', call_state->>'startedAt') = $5
             AND call_state->>'startedAt' = $4::numeric::text
             AND (($3 = 'connected' AND call_state->>'status' = 'ringing')
               OR ($3 = 'ended' AND call_state->>'status' IN ('ringing', 'connected')))
           )
         ) RETURNING call_state AS "callState"`,
      [JSON.stringify(callState), id, status, startedAt, callId || String(startedAt), callerRole, callerId, targetId]
    );
    if (rows[0]) {
      const saved = rows[0].callState;
      const { publisher } = require('../config/redis');
      const event = JSON.stringify({ type: 'TRIP_CALL_STATE', data: { rideId: id, callState: saved } });
      for (const participant of new Set([saved.callerId, saved.targetId])) {
        publisher.publish(`user:${participant}`, event).catch(() => {});
      }
      return res.json({ success: true, callState: saved });
    }

    const trip = await readTrip(id);
    if (!trip) throw new AppError(404, 'Trip not found');
    const saved = trip.callState;
    if (saved?.startedAt === startedAt && saved.callId === callId && saved.status === status) {
      return res.json({ success: true, callState: saved });
    }
    throw new AppError(409, 'Call already changed or the trip has ended');
  } catch (err) {
    next(err);
  }
};

exports.endCallState = async (req, res, next) => {
  try {
    await pool.query(
      `UPDATE active_trips
       SET call_state = call_state || '{"status":"ended"}'::jsonb, updated_at = now()
       WHERE id::text = $1 AND trip_is_open(status) AND call_state->>'status' IN ('ringing', 'connected')`,
      [req.params.id]
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

// Keep terminal rows so a replayed create can never recreate a cancelled ride.
exports.clearActiveTrip = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE active_trips SET status = 'cancelled', updated_at = now()
       WHERE id::text = $1 AND status IN ('searching', 'requested', 'accepted', 'arrived') RETURNING *`,
      [req.params.id]
    );
    const trip = await readTrip(req.params.id);
    if (trip?.status === 'in_progress') throw new AppError(409, 'Trip has already started');
    if (rows[0]) notifyTransition(rows[0], 'RIDE_CANCELLED');
    res.json({ success: true, trip });
  } catch (err) {
    next(lifecycleError(err));
  }
};

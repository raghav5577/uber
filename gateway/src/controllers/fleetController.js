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
      todayEarnings,
      todayTrips,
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
    if (todayEarnings !== undefined) {
      updates.push(`today_earnings = $${idx++}`);
      values.push(todayEarnings);
    }
    if (todayTrips !== undefined) {
      updates.push(`today_trips = $${idx++}`);
      values.push(todayTrips);
    }
    if (trips !== undefined) {
      updates.push(`trips = $${idx++}`);
      values.push(trips);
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
      WHERE id = $${idx}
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
      throw new AppError(404, `Driver with ID ${id} not found`);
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

/**
 * POST /fleet/drivers/:id/credit-trip
 * Credits earnings and increments trip count for a driver upon trip completion
 */
exports.creditTrip = async (req, res, next) => {
  try {
    const { id } = req.params;
    const fare = Number(req.body.fare) || 0;

    const { rows } = await pool.query(
      `UPDATE drivers
       SET today_earnings = COALESCE(today_earnings, 0) + $1,
           today_trips = COALESCE(today_trips, 0) + 1,
           trips = COALESCE(trips, 0) + 1,
           status = 'available',
           updated_at = now()
       WHERE id = $2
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
         status;`,
      [fare, id]
    );

    if (rows.length === 0) {
      throw new AppError(404, `Driver with ID ${id} not found`);
    }

    // Also increment trips count in users table
    try {
      await pool.query(
        `UPDATE users
         SET trips = COALESCE(trips, 0) + 1,
             updated_at = now()
         WHERE email = $1;`,
        [rows[0].email]
      );
    } catch (_) {}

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

/**
 * GET /fleet/active-trips
 * Returns all active trips across devices
 */
exports.getAllActiveTrips = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');

    const { rows } = await pool.query(
      `SELECT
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
        t.updated_at AS "updatedAt"
       FROM active_trips t
       LEFT JOIN drivers d ON t.driver_id = d.id
       WHERE (
         t.status NOT IN ('completed', 'cancelled', 'no-driver-found')
         AND t.created_at > now() - INTERVAL '3 hours'
       ) OR (
         t.status IN ('completed', 'no-driver-found')
         AND t.updated_at > now() - INTERVAL '2 minutes'
       )
       ORDER BY t.created_at DESC;`
    );
    res.json({ trips: rows });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /fleet/active-trips
 * Creates or updates an active trip across devices (without regressing status)
 */
exports.saveActiveTrip = async (req, res, next) => {
  try {
    const trip = req.body || {};
    if (!trip.id) {
      throw new AppError(400, 'trip.id is required');
    }

    const { rows } = await pool.query(
      `INSERT INTO active_trips (
        id, rider_id, rider_name, rider_email, rider_phone, rider_rating,
        driver_id, driver_name, tier, fare, otp, pin, status,
        source, destination, route_coordinates, car_position, call_state, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, now())
      ON CONFLICT (id) DO UPDATE SET
        rider_email = COALESCE(EXCLUDED.rider_email, active_trips.rider_email),
        driver_id = COALESCE(EXCLUDED.driver_id, active_trips.driver_id),
        driver_name = COALESCE(EXCLUDED.driver_name, active_trips.driver_name),
        call_state = COALESCE(EXCLUDED.call_state, active_trips.call_state),
        status = CASE
          WHEN (
            CASE active_trips.status
              WHEN 'searching' THEN 1
              WHEN 'requested' THEN 1
              WHEN 'accepted' THEN 2
              WHEN 'arrived' THEN 3
              WHEN 'in_progress' THEN 4
              WHEN 'completed' THEN 5
              WHEN 'cancelled' THEN 5
              WHEN 'no-driver-found' THEN 5
              ELSE 0
            END
          ) <= (
            CASE EXCLUDED.status
              WHEN 'searching' THEN 1
              WHEN 'requested' THEN 1
              WHEN 'accepted' THEN 2
              WHEN 'arrived' THEN 3
              WHEN 'in_progress' THEN 4
              WHEN 'completed' THEN 5
              WHEN 'cancelled' THEN 5
              WHEN 'no-driver-found' THEN 5
              ELSE 0
            END
          ) THEN EXCLUDED.status
          ELSE active_trips.status
        END,
        fare = EXCLUDED.fare,
        otp = COALESCE(EXCLUDED.otp, active_trips.otp),
        pin = COALESCE(EXCLUDED.pin, active_trips.pin),
        car_position = COALESCE(EXCLUDED.car_position, active_trips.car_position),
        updated_at = now()
      RETURNING *;`,
      [
        trip.id,
        trip.riderId || trip.rider_id || null,
        trip.riderName || trip.rider_name || 'Rider',
        trip.riderEmail || trip.rider_email || null,
        trip.riderPhone || trip.rider_phone || null,
        trip.riderRating || trip.rider_rating || '5.00 ★',
        trip.driverId || trip.driver_id || null,
        trip.driverName || trip.driver_name || null,
        trip.tier || 'uber_go',
        Number(trip.fare) || 0,
        trip.otp || trip.pin || '1234',
        trip.pin || trip.otp || '1234',
        trip.status || 'searching',
        JSON.stringify(trip.source || trip.pickup || {}),
        JSON.stringify(trip.destination || trip.dropoff || {}),
        JSON.stringify(trip.routeCoordinates || []),
        trip.carPosition ? JSON.stringify(trip.carPosition) : null,
        trip.callState || trip.call_state ? JSON.stringify(trip.callState || trip.call_state) : null
      ]
    );

    res.json({ success: true, trip: rows[0] });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /fleet/active-trips/:id
 * Partial update for active trip (e.g. status accepted, pin verified, call state)
 */
exports.updateActiveTrip = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, driverId, driverName, carPosition, fare, callState } = req.body || {};

    const updates = [];
    const values = [];
    let idx = 1;

    if (status) {
      updates.push(`status = $${idx++}`);
      values.push(status);
    }
    if (driverId) {
      updates.push(`driver_id = $${idx++}`);
      values.push(driverId);
    }
    if (driverName) {
      updates.push(`driver_name = $${idx++}`);
      values.push(driverName);
    }
    if (carPosition) {
      updates.push(`car_position = $${idx++}`);
      values.push(JSON.stringify(carPosition));
    }
    if (fare !== undefined) {
      updates.push(`fare = $${idx++}`);
      values.push(Number(fare));
    }
    if (callState !== undefined) {
      updates.push(`call_state = $${idx++}`);
      values.push(callState ? JSON.stringify(callState) : null);
    }

    if (updates.length === 0) {
      return res.json({ message: 'No updates provided' });
    }

    updates.push(`updated_at = now()`);
    values.push(id);

    const query = `
      UPDATE active_trips
      SET ${updates.join(', ')}
      WHERE id = $${idx}
      RETURNING *;
    `;

    const { rows } = await pool.query(query, values);
    if (rows.length === 0) {
      throw new AppError(404, `Trip ${id} not found`);
    }

    res.json({ success: true, trip: rows[0] });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /fleet/active-trips/:id/call
 * Sets or updates active voice call state for trip
 */
exports.setCallState = async (req, res, next) => {
  try {
    const { id } = req.params;
    const callState = req.body || {};

    const { rows } = await pool.query(
      `UPDATE active_trips
       SET call_state = $1, updated_at = now()
       WHERE id = $2
       RETURNING id, call_state AS "callState";`,
      [JSON.stringify(callState), id]
    );

    if (rows.length === 0) {
      throw new AppError(404, `Trip ${id} not found`);
    }

    res.json({ success: true, callState: rows[0].callState });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /fleet/active-trips/:id/call
 * Clears voice call state for trip
 */
exports.endCallState = async (req, res, next) => {
  try {
    const { id } = req.params;
    await pool.query(
      `UPDATE active_trips
       SET call_state = NULL, updated_at = now()
       WHERE id = $1;`,
      [id]
    );
    res.json({ success: true, message: 'Call ended' });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /fleet/active-trips/:id
 */
exports.clearActiveTrip = async (req, res, next) => {
  try {
    const { id } = req.params;
    await pool.query(
      "UPDATE active_trips SET status = 'cancelled', updated_at = now() WHERE id = $1 AND status <> 'completed';",
      [id]
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};



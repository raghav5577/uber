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


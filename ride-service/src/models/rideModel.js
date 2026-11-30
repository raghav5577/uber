const { pool } = require('../config/db');

// Supports executing either on the main pool or inside an ongoing transaction client
const run = (client) => client || pool;
const first = (result) => result.rows[0] || null;

// Creates initial ride row when rider requests a fare estimate
async function create({ riderId, fare, eta, source, destination }) {
    const result = await pool.query(
        `INSERT INTO rides (rider_id, fare, eta, source, destination)
     VALUES ($1, $2, $3, $4, $5) 
     RETURNING *`,
        [riderId, fare, eta, JSON.stringify(source), JSON.stringify(destination)]
    );
    return first(result);
}

async function findById(id, client) {
    const result = await run(client).query('SELECT *, offer_expires_at <= now() AS offer_expired FROM rides WHERE id = $1', [id]);
    return first(result);
}

// Transition: fare-estimated -> requested
async function markRequested(id, riderId) {
    const result = await pool.query(
        `UPDATE rides 
     SET status = 'requested'
     WHERE id = $1 AND rider_id = $2 AND status = 'fare-estimated' 
     RETURNING *`,
        [id, riderId]
    );
    return first(result);
}

// Transition: requested -> accepted (assigned driver accepts the offer)
async function markAccepted(id, driverId, client) {
    const result = await run(client).query(
        `UPDATE rides 
     SET status = 'accepted', offer_expires_at = NULL
     WHERE id = $1 AND driver_id = $2 AND status = 'requested' AND offer_expires_at > now()
     RETURNING *`,
        [id, driverId]
    );
    return first(result);
}

// Transition: accepted -> completed
async function markCompleted(id, driverId, client) {
    const result = await run(client).query(
        `UPDATE rides 
     SET status = 'completed'
     WHERE id = $1 AND driver_id = $2 AND status = 'accepted' 
     RETURNING *`,
        [id, driverId]
    );
    return first(result);
}

// Check if a ride is currently offered to a specific driver
async function findOfferedTo(id, driverId) {
    const result = await pool.query(
        `SELECT * FROM rides 
     WHERE id = $1 AND driver_id = $2 AND status = 'requested'`,
        [id, driverId]
    );
    return first(result);
}

// Check if a driver has an incoming pending offer
async function findCurrentOfferFor(driverId) {
    const result = await pool.query(
        `SELECT * FROM rides 
     WHERE driver_id = $1 AND status = 'requested' AND offer_expires_at > now()
     LIMIT 1`,
        [driverId]
    );
    return first(result);
}

// A delayed matcher may only change the offer it observed.
async function updateOffer(id, { driverId, expectedDriverId, status = 'requested', expiredOnly = false }) {
    const result = await pool.query(
        `UPDATE rides SET driver_id = $2, status = $4,
           offer_expires_at = CASE WHEN $2::text IS NOT NULL THEN now() + INTERVAL '15 seconds' END
         WHERE id = $1 AND status = 'requested' AND driver_id IS NOT DISTINCT FROM $3
           AND (NOT $5::boolean OR offer_expires_at <= now())
         RETURNING *`,
        [id, driverId, expectedDriverId, status, expiredOnly]
    );
    return first(result);
}

async function expireAbandonedSearches() {
    await pool.query(`
        UPDATE active_trips SET status = 'no-driver-found', updated_at = now()
        WHERE status IN ('searching', 'requested') AND created_at < now() - INTERVAL '3 hours';
        UPDATE rides SET status = 'no-driver-found', driver_id = NULL, offer_expires_at = NULL
        WHERE status = 'requested' AND created_at < now() - INTERVAL '3 hours';
    `);
}

async function findStalledSearches() {
    const { rows } = await pool.query(`
        SELECT id FROM rides WHERE status = 'requested' AND (
          offer_expires_at <= now()
          OR (driver_id IS NULL AND created_at < now() - INTERVAL '20 seconds')
        ) ORDER BY created_at LIMIT 25
    `);
    return rows;
}

module.exports = {
    expireAbandonedSearches,
    findStalledSearches,
    create,
    findById,
    markRequested,
    markAccepted,
    markCompleted,
    findOfferedTo,
    findCurrentOfferFor,
    updateOffer,
};
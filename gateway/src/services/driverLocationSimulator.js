const { pool } = require('../config/db');

// Simulation centers around Bennett University & Greater Noida
const BENNETT_LAT = 28.4518;
const BENNETT_LNG = 77.5841;
const MAX_RADIUS_KM = 8.0;

function haversineDist(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

let simInterval = null;

function startDriverLocationSimulator() {
  if (simInterval) return;

  console.log('[driverLocationSimulator] Starting dynamic proximity movement simulation...');

  simInterval = setInterval(async () => {
    try {
      const res = await pool.query(
        "SELECT id, current_lat, current_lng, heading, status FROM drivers WHERE status = 'available'"
      );

      for (const d of res.rows) {
        if (!d.current_lat || !d.current_lng) continue;

        // Wander angle: slight road turns ±15 degrees
        let heading = (d.heading || 0) + (Math.random() * 30 - 15);
        if (heading < 0) heading += 360;
        if (heading >= 360) heading -= 360;

        // Realistic driving distance per 4 seconds (~25-35 km/h: 0.00025 to 0.00035 degrees)
        const step = 0.00025 + Math.random() * 0.0001;
        const rad = (heading * Math.PI) / 180;
        let newLat = d.current_lat + step * Math.cos(rad);
        let newLng = d.current_lng + step * Math.sin(rad);

        // If driver drifts too far (> 8km from Bennett), steer back towards center
        const distFromCenter = haversineDist(newLat, newLng, BENNETT_LAT, BENNETT_LNG);
        if (distFromCenter > MAX_RADIUS_KM) {
          const steerRad = Math.atan2(BENNETT_LNG - newLng, BENNETT_LAT - newLat);
          heading = (steerRad * 180) / Math.PI;
          if (heading < 0) heading += 360;
        }

        // Update in DB
        await pool.query(
          'UPDATE drivers SET current_lat = $1, current_lng = $2, heading = $3, updated_at = now() WHERE id = $4',
          [+newLat.toFixed(6), +newLng.toFixed(6), Math.round(heading), d.id]
        );
      }
    } catch (err) {
      // Non-fatal warning if db is briefly busy
      // console.warn('[driverLocationSimulator] tick error:', err.message);
    }
  }, 4000);
}

module.exports = { startDriverLocationSimulator };

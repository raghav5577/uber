// Universal API_BASE: On any HTTPS origin (e.g. uber.raghavv.dev or vercel.app), route via same-origin /api to avoid Mixed Content blocks
export const API_BASE = (
  typeof window !== 'undefined' && window.location.protocol === 'https:' && (!import.meta.env.VITE_API_URL || import.meta.env.VITE_API_URL.startsWith('http://'))
    ? `${window.location.origin}/api`
    : (import.meta.env.VITE_API_URL || 'http://3-110-169-18.sslip.io')
);
export const WS_BASE = import.meta.env.VITE_WS_URL || 'ws://3-110-169-18.sslip.io/ws';

export async function getAuthToken(role, userId) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${API_BASE}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ role, userId })
    });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`Auth failed: ${res.statusText}`);
    return res.json();
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

export async function getFareEstimate(source, destination, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${API_BASE}/fare`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        source,
        pickupLocation: source,
        destination
      })
    });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`Fare request failed: ${res.statusText}`);
    return res.json();
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

export async function requestRide(fareId, token) {
  const res = await fetch(`${API_BASE}/rides`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ fareId })
  });
  if (!res.ok) throw new Error(`Ride request failed: ${res.statusText}`);
  return res.json();
}

export async function getRideDetails(rideId, token) {
  const res = await fetch(`${API_BASE}/rides/${rideId}`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`Failed to fetch ride: ${res.statusText}`);
  return res.json();
}

export async function setDriverStatus(status, token) {
  const res = await fetch(`${API_BASE}/drivers/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ status })
  });
  if (!res.ok) throw new Error(`Status update failed: ${res.statusText}`);
  return res.json();
}

export async function updateDriverLocation(lat, lng, token) {
  const res = await fetch(`${API_BASE}/drivers/location`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ lat, lng })
  });
  if (!res.ok) throw new Error(`Location update failed: ${res.statusText}`);
  return res.json();
}

export async function acceptRideOffer(rideId, driverId, token) {
  // Accepts the ride offer
  const res = await fetch(`${API_BASE}/rides/${rideId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ action: 'accept', status: 'accepted', driverId })
  });
  if (!res.ok) throw new Error(`Failed to accept ride: ${res.statusText}`);
  return res.json();
}

export async function declineRideOffer(rideId, driverIdOrToken, maybeToken) {
  const token = maybeToken || (typeof driverIdOrToken === 'string' && driverIdOrToken.length > 50 ? driverIdOrToken : '');
  const driverId = maybeToken ? driverIdOrToken : null;
  
  if (driverId) {
    try {
      const res = await fetch(`${API_BASE}/internal/match/decline`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-key': 'uber-secret-internal-key'
        },
        body: JSON.stringify({ rideId, driverId })
      });
      if (res.ok) return res.json();
    } catch (_) {}
  }

  const res = await fetch(`${API_BASE}/rides/${rideId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    },
    body: JSON.stringify({ action: 'deny' })
  });
  if (!res.ok) throw new Error(`Failed to decline ride: ${res.statusText}`);
  return res.json();
}

export async function getDriverOffer(token) {
  const res = await fetch(`${API_BASE}/drivers/offer`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`Failed to fetch driver offer: ${res.statusText}`);
  return res.json();
}

export async function completeRide(rideId, token) {
  const res = await fetch(`${API_BASE}/rides/${rideId}/complete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    }
  });
  if (!res.ok) throw new Error(`Failed to complete ride: ${res.statusText}`);
  return res.json();
}

export function createRideWebSocket(token, onMessage, onError, onClose) {
  // If the page is loaded over HTTPS, modern browsers strictly prohibit unencrypted ws:// connections
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  if (isHttps && WS_BASE.startsWith('ws://')) {
    console.warn('[WebSocket] Insecure ws:// connection blocked on HTTPS origin. Safe fallback active.');
    return {
      send: () => {},
      close: () => {},
      readyState: 3,
      addEventListener: () => {},
      removeEventListener: () => {}
    };
  }

  try {
    const ws = new WebSocket(`${WS_BASE}?token=${token}`);

    ws.onopen = () => {
      console.log('[WebSocket] Connected');
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        onMessage(data);
      } catch (e) {
        console.error('[WebSocket] Parse error:', e);
      }
    };

    ws.onerror = (err) => {
      console.error('[WebSocket] Error:', err);
      if (onError) onError(err);
    };

    ws.onclose = (evt) => {
      console.log('[WebSocket] Closed:', evt);
      if (onClose) onClose(evt);
    };

    return ws;
  } catch (err) {
    console.warn('[WebSocket] Exception during connection setup:', err.message);
    if (onError) onError(err);
    return {
      send: () => {},
      close: () => {},
      readyState: 3,
      addEventListener: () => {},
      removeEventListener: () => {}
    };
  }
}

// Database Persistence for Fleet Drivers & Riders (PostgreSQL / Supabase)

export async function fetchDbFleetDrivers() {
  try {
    const res = await fetch(`${API_BASE}/fleet/drivers`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.drivers || [];
  } catch (err) {
    console.warn('[fetchDbFleetDrivers] Failed to fetch from database, falling back:', err.message);
    return null;
  }
}

export async function updateDbDriver(driverId, updateFields) {
  try {
    const res = await fetch(`${API_BASE}/fleet/drivers/${driverId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updateFields)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.driver;
  } catch (err) {
    console.warn('[updateDbDriver] Failed to update driver in database:', err.message);
    return null;
  }
}

// Cross-Device Active Trips Sync (Mobile Phone <-> Laptop)
export async function fetchRemoteActiveTrips() {
  try {
    const res = await fetch(`${API_BASE}/fleet/active-trips?_t=${Date.now()}`, {
      cache: 'no-store'
    });
    if (!res.ok) {
      fetchRemoteActiveTrips.lastOk = false;
      return [];
    }
    const data = await res.json();
    fetchRemoteActiveTrips.lastOk = true;
    return data.trips || [];
  } catch {
    fetchRemoteActiveTrips.lastOk = false;
    return [];
  }
}
fetchRemoteActiveTrips.lastOk = true;

export async function syncRemoteActiveTrip(trip) {
  if (!trip?.id) return null;
  try {
    const res = await fetch(`${API_BASE}/fleet/active-trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(trip)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

export async function updateRemoteActiveTrip(id, fields) {
  if (!id) return null;
  try {
    const res = await fetch(`${API_BASE}/fleet/active-trips/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(fields)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

export async function deleteRemoteActiveTrip(id) {
  if (!id) return null;
  try {
    const res = await fetch(`${API_BASE}/fleet/active-trips/${id}`, {
      method: 'DELETE',
      cache: 'no-store'
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

export async function setRemoteTripCall(tripId, callState) {
  if (!tripId) return null;
  try {
    const res = await fetch(`${API_BASE}/fleet/active-trips/${tripId}/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(callState)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

export async function endRemoteTripCall(tripId) {
  if (!tripId) return null;
  try {
    const res = await fetch(`${API_BASE}/fleet/active-trips/${tripId}/call`, {
      method: 'DELETE',
      cache: 'no-store'
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

export async function fetchDbRiders() {
  try {
    const res = await fetch(`${API_BASE}/fleet/riders`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.riders || [];
  } catch (err) {
    console.warn('[fetchDbRiders] Failed to fetch riders from database:', err.message);
    return null;
  }
}

export async function updateDbRider(riderId, updateFields) {
  try {
    const res = await fetch(`${API_BASE}/fleet/riders/${riderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updateFields)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.rider;
  } catch (err) {
    console.warn('[updateDbRider] Failed to update rider in database:', err.message);
    return null;
  }
}

export async function creditDriverTripEarnings(driverId, fare) {
  try {
    const res = await fetch(`${API_BASE}/fleet/drivers/${driverId}/credit-trip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fare: Number(fare) || 0 })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.driver;
  } catch (err) {
    console.warn('[creditDriverTripEarnings] Failed to credit driver in db:', err.message);
    return null;
  }
}


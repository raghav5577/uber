// Uber Authentication & Multi-Account Store
import { FLEET_DRIVERS } from '../constants/fleet';
import { API_BASE } from './api';
import { isOpenTrip, matchesRider, mergeTripSnapshot } from './tripState.js';

const RIDERS_STORAGE_KEY = 'uber_all_riders';
const CURRENT_RIDER_KEY = 'uber_current_rider';
const DRIVER_AUTH_KEY = 'uber_driver_partner_auth';
const RIDE_HISTORY_KEY = 'uber_ride_history';
const TERMINAL_TRIP_PREFIX = 'uber_terminal_trip_';
const ACTIVE_TRIPS_MAP_KEY = 'uber_active_trips_map';

// Initial base rider
const INITIAL_BASE_RIDER = {
  id: 'rider_raghav',
  name: 'Raghav Karnatak',
  email: 'raghav@uber.com',
  phone: '+91 98100 11223',
  password: 'password123',
  rating: '5.00 ★',
  trips: 48,
  avatar: 'RK'
};

// Initialize storage without fake mock riders and WITHOUT auto-login
export function initAuthStorage() {
  const existingRidersRaw = localStorage.getItem(RIDERS_STORAGE_KEY);
  if (!existingRidersRaw) {
    localStorage.setItem(RIDERS_STORAGE_KEY, JSON.stringify([]));
  } else {
    try {
      let riders = JSON.parse(existingRidersRaw);
      // Cleanse any test garbage and purge legacy hardcoded mock rider
      if (Array.isArray(riders)) {
        riders = riders.filter((r) => {
          if (!r || typeof r !== 'object') return false;
          if (r.id === 'rider_raghav') return false; // remove phantom base rider
          if (r.email?.includes('up-gzb-4471') || r.email?.includes('UP-GZB')) return false;
          if (r.id?.includes('UP-GZB')) return false;
          if (!r.email && !r.phone) return false;
          return true;
        });
        localStorage.setItem(RIDERS_STORAGE_KEY, JSON.stringify(riders));
      }
    } catch (_) {
      localStorage.setItem(RIDERS_STORAGE_KEY, JSON.stringify([]));
    }
  }

  // Clean current rider if it was contaminated with vehicle number
  try {
    const current = JSON.parse(localStorage.getItem(CURRENT_RIDER_KEY) || 'null');
    if (current && (current.email?.includes('up-gzb-4471') || current.id?.includes('UP-GZB'))) {
      localStorage.removeItem(CURRENT_RIDER_KEY);
    }
  } catch (_) {}
  const storedDriverAuth = localStorage.getItem(DRIVER_AUTH_KEY);
  if (!storedDriverAuth) {
    localStorage.setItem(
      DRIVER_AUTH_KEY,
      JSON.stringify({
        partnerName: 'Delhi-NCR Master Fleet Partner',
        partnerEmail: 'driver@uber.com',
        activeDriverId: FLEET_DRIVERS[0].id,
        isLoggedIn: true
      })
    );
  } else {
    try {
      const parsed = JSON.parse(storedDriverAuth);
      // Cleanse only if not a valid fleet driver or master account
      const isKnownDriver = FLEET_DRIVERS.some((d) => d.email?.toLowerCase() === parsed.partnerEmail?.toLowerCase());
      if (parsed.partnerEmail !== 'driver@uber.com' && !isKnownDriver) {
        parsed.partnerEmail = 'driver@uber.com';
        parsed.partnerName = 'Delhi-NCR Master Fleet Partner';
        parsed.isSingleDriver = false;
        localStorage.setItem(DRIVER_AUTH_KEY, JSON.stringify(parsed));
      }
    } catch (_) {}
  }
  if (!localStorage.getItem(RIDE_HISTORY_KEY)) {
    localStorage.setItem(RIDE_HISTORY_KEY, JSON.stringify([]));
  }
  localStorage.removeItem('uber_active_trip');
}

// Ensure storage initialized immediately
initAuthStorage();

// Cross-tab synchronization via native storage events
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === ACTIVE_TRIPS_MAP_KEY || e.key?.startsWith(TERMINAL_TRIP_PREFIX)) {
      window.dispatchEvent(new Event('uber_trip_updated'));
    } else if (e.key === CURRENT_RIDER_KEY) {
      window.dispatchEvent(new Event('uber_auth_changed'));
    } else if (e.key === DRIVER_AUTH_KEY) {
      window.dispatchEvent(new Event('uber_driver_auth_changed'));
    }
  });
}

// --- Rider Auth APIs ---

export function getAllRiders() {
  try {
    const data = localStorage.getItem(RIDERS_STORAGE_KEY);
    return data ? JSON.parse(data) : [INITIAL_BASE_RIDER];
  } catch {
    return [INITIAL_BASE_RIDER];
  }
}

export function getCurrentRider() {
  try {
    const data = localStorage.getItem(CURRENT_RIDER_KEY);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

export async function signupRider({ name, email, phone, password }) {
  if (!name || !name.trim()) {
    throw new Error('Please enter your full name.');
  }

  const cleanEmail = (email || '').trim().toLowerCase();
  const rawPhone = (phone || '').trim();
  const digitsOnly = rawPhone.replace(/[^0-9]/g, '');

  const isEmailValid = cleanEmail ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) : false;
  const isPhoneValid = digitsOnly ? digitsOnly.length >= 10 && digitsOnly.length <= 15 : false;

  if (!isEmailValid && !isPhoneValid) {
    throw new Error('Please enter a valid email address or 10-digit mobile number.');
  }

  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  // 1. Submit to real PostgreSQL backend with bcrypt hashing
  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        email: cleanEmail,
        phone: rawPhone || (isPhoneValid ? `+91 ${digitsOnly.slice(-10)}` : null),
        password,
        role: 'rider'
      })
    });

    if (res.ok) {
      const data = await res.json();
      if (data.token) {
        localStorage.setItem('uber_auth_token', data.token);
      }
      const newRider = {
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        phone: data.user.phone,
        password: password,
        rating: '5.00 ★',
        trips: 0,
        avatar: data.user.name?.[0]?.toUpperCase() || 'UB'
      };
      const riders = getAllRiders();
      riders.push(newRider);
      localStorage.setItem(RIDERS_STORAGE_KEY, JSON.stringify(riders));
      localStorage.setItem(CURRENT_RIDER_KEY, JSON.stringify(newRider));
      window.dispatchEvent(new Event('uber_auth_changed'));
      return newRider;
    } else {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || errJson.error || 'Registration failed on server.');
    }
  } catch (apiErr) {
    // If backend returned a specific error (e.g. duplicate email, validation), rethrow immediately
    if (apiErr.message && !apiErr.message.includes('fetch') && !apiErr.message.includes('Failed to fetch')) {
      throw apiErr;
    }
    console.warn('[signupRider] Gateway offline or unreachable, falling back to local storage:', apiErr.message);
  }

  // Local storage fallback if gateway is temporarily offline
  const riders = getAllRiders();
  const alreadyExists = riders.some((r) => {
    if (cleanEmail && r.email?.toLowerCase() === cleanEmail) return true;
    if (isPhoneValid && r.phone?.replace(/[^0-9]/g, '') === digitsOnly) return true;
    return false;
  });

  if (alreadyExists) {
    throw new Error('An account with this email or phone number already exists. Please sign in.');
  }

  const id = `rider_${Date.now()}`;
  const initials = name
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const newRider = {
    id,
    name: name.trim(),
    email: cleanEmail,
    phone: isPhoneValid ? `+91 ${digitsOnly.slice(-10)}` : rawPhone,
    password: password,
    rating: '5.00 ★',
    trips: 0,
    avatar: initials || 'UB'
  };

  riders.push(newRider);
  localStorage.setItem(RIDERS_STORAGE_KEY, JSON.stringify(riders));
  localStorage.setItem(CURRENT_RIDER_KEY, JSON.stringify(newRider));
  window.dispatchEvent(new Event('uber_auth_changed'));
  return newRider;
}

export async function loginRider(identifier, password, autoCreate = false) {
  if (!identifier || !identifier.trim()) {
    throw new Error('Please enter your email or phone number.');
  }

  const rawId = identifier.trim();
  const cleanEmail = rawId.toLowerCase();
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawId);
  const digitsOnly = rawId.replace(/[^0-9]/g, '');
  const isPhone = digitsOnly.length >= 10 && digitsOnly.length <= 15;

  if (!isEmail && !isPhone) {
    throw new Error('Invalid format. Please enter a valid email (e.g. name@example.com) or 10-digit phone number.');
  }

  if (!autoCreate && !password) {
    throw new Error('Please enter your password.');
  }

  // 1. Attempt authentication against PostgreSQL Gateway (/auth/login) with bcrypt
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: rawId, password })
    });

    if (res.ok) {
      const data = await res.json();
      if (data.token) {
        localStorage.setItem('uber_auth_token', data.token);
      }
      if (data.user.role === 'driver') {
        loginDriverPartner(rawId, password);
      }
      const riderObj = {
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        phone: data.user.phone,
        role: data.user.role || 'rider',
        password: password,
        rating: data.user.rating ? `${data.user.rating} ★` : '5.00 ★',
        trips: data.user.trips || 0,
        avatar: data.user.avatar || data.user.name?.[0]?.toUpperCase() || 'UB'
      };
      // Keep local riders storage in sync
      const riders = getAllRiders();
      const existingIdx = riders.findIndex((r) => r.email?.toLowerCase() === riderObj.email.toLowerCase());
      if (existingIdx >= 0) {
        riders[existingIdx] = { ...riders[existingIdx], ...riderObj };
      } else {
        riders.push(riderObj);
      }
      localStorage.setItem(RIDERS_STORAGE_KEY, JSON.stringify(riders));
      localStorage.setItem(CURRENT_RIDER_KEY, JSON.stringify(riderObj));
      window.dispatchEvent(new Event('uber_auth_changed'));
      return riderObj;
    } else {
      const errJson = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 400 || res.status === 404) {
        throw new Error(errJson.message || errJson.error || 'Authentication failed. Please check your credentials.');
      }
    }
  } catch (apiErr) {
    // If backend returned a deliberate auth failure (e.g. incorrect password, not found), rethrow!
    if (apiErr.message && !apiErr.message.includes('fetch') && !apiErr.message.includes('Failed to fetch')) {
      throw apiErr;
    }
    console.warn('[loginRider] Gateway offline or unreachable, falling back to local credentials store:', apiErr.message);
  }

  // Local storage check fallback (if gateway is not currently started)
  const riders = getAllRiders();

  let match = riders.find((r) => {
    if (isEmail && r.email?.toLowerCase() === cleanEmail) return true;
    if (isPhone && r.phone?.replace(/[^0-9]/g, '') === digitsOnly) return true;
    return false;
  });

  if (!match) {
    if (autoCreate) {
      // Allowed only for verified external OAuth handshakes (Google/Apple)
      match = await signupRider({
        name: isEmail ? cleanEmail.split('@')[0] : 'Rider',
        email: isEmail ? cleanEmail : '',
        phone: isPhone ? `+91 ${digitsOnly.slice(-10)}` : '',
        password: password || 'oauth-secure-pass'
      });
    } else {
      throw new Error('No account found with this phone number or email. Please sign up to create your account.');
    }
  }

  // Strict password verification
  if (!autoCreate) {
    if (!password) {
      throw new Error('Please enter your password.');
    }
    if (match.password && match.password !== password) {
      throw new Error('Incorrect password. Please try again.');
    }
  }

  localStorage.setItem(CURRENT_RIDER_KEY, JSON.stringify(match));
  window.dispatchEvent(new Event('uber_auth_changed'));
  return match;
}

export function switchActiveRider(riderId) {
  const riders = getAllRiders();
  const target = riders.find((r) => r.id === riderId);
  if (target) {
    localStorage.setItem(CURRENT_RIDER_KEY, JSON.stringify(target));
    window.dispatchEvent(new Event('uber_auth_changed'));
    return target;
  }
  return getCurrentRider();
}

export function logoutRider() {
  localStorage.removeItem(CURRENT_RIDER_KEY);
  window.dispatchEvent(new Event('uber_auth_changed'));
}

// --- Driver Partner Auth APIs & Official Credentials ---

export const OFFICIAL_DRIVER_CREDENTIALS = {
  email: 'driver@uber.com',
  password: 'password123',
  fleetId: 'FLEET_NCR_01',
  partnerName: 'Delhi-NCR Master Fleet Partner',
  description: 'Master Driver Partner account managing all 6 fleet drivers at once.'
};

export function getDriverPartnerAuth() {
  try {
    const data = localStorage.getItem(DRIVER_AUTH_KEY);
    const parsed = data ? JSON.parse(data) : null;
    return {
      partnerName: parsed?.partnerName || OFFICIAL_DRIVER_CREDENTIALS.partnerName,
      partnerEmail: parsed?.partnerEmail || OFFICIAL_DRIVER_CREDENTIALS.email,
      activeDriverId: parsed?.activeDriverId || FLEET_DRIVERS[0].id,
      isSingleDriver: Boolean(parsed?.isSingleDriver),
      isLoggedIn: parsed?.isLoggedIn ?? true
    };
  } catch {
    return {
      partnerName: OFFICIAL_DRIVER_CREDENTIALS.partnerName,
      partnerEmail: OFFICIAL_DRIVER_CREDENTIALS.email,
      activeDriverId: FLEET_DRIVERS[0].id,
      isSingleDriver: false,
      isLoggedIn: true
    };
  }
}

export function setActiveFleetDriver(driverId) {
  const current = getDriverPartnerAuth();
  current.activeDriverId = driverId;
  const matched = FLEET_DRIVERS.find((d) => d.id === driverId);
  if (matched && current.isSingleDriver) {
    current.partnerName = matched.name;
    current.partnerEmail = matched.email;
  }
  localStorage.setItem(DRIVER_AUTH_KEY, JSON.stringify(current));
  window.dispatchEvent(new Event('uber_driver_changed'));
}

export function loginDriverPartner(emailOrPhone = 'driver@uber.com', password = 'password123') {
  const clean = (emailOrPhone || '').trim().toLowerCase();
  const current = getDriverPartnerAuth();
  current.isLoggedIn = true;

  // Check if logging in as an individual driver (rajesh@uber.com, amit@uber.com, rahul@uber.com, etc.)
  const matchedDriver = FLEET_DRIVERS.find(
    (d) =>
      d.id.toLowerCase() === clean ||
      d.email?.toLowerCase() === clean ||
      d.name.toLowerCase().includes(clean) ||
      clean.includes(d.name.toLowerCase().split(' ')[0]) ||
      d.phone?.replace(/[\s+-]/g, '') === clean.replace(/[\s+-]/g, '')
  );

  if (matchedDriver) {
    // Individual Driver Portal (shows only their vehicle, stats & earnings)
    current.activeDriverId = matchedDriver.id;
    current.partnerEmail = matchedDriver.email;
    current.partnerName = matchedDriver.name;
    current.isSingleDriver = true;
  } else {
    // Master Fleet Manager Portal (oversees and manages all 6 drivers)
    current.activeDriverId = current.activeDriverId || FLEET_DRIVERS[0].id;
    current.partnerEmail = OFFICIAL_DRIVER_CREDENTIALS.email;
    current.partnerName = OFFICIAL_DRIVER_CREDENTIALS.partnerName;
    current.isSingleDriver = false;
  }

  localStorage.setItem(DRIVER_AUTH_KEY, JSON.stringify(current));
  window.dispatchEvent(new Event('uber_driver_changed'));
  return current;
}

export function logoutDriverPartner() {
  const current = getDriverPartnerAuth();
  current.isLoggedIn = false;
  localStorage.setItem(DRIVER_AUTH_KEY, JSON.stringify(current));
  window.dispatchEvent(new Event('uber_driver_changed'));
}

// --- Shared Trip State & Cross-Route / Cross-Tab Synchronization ---

// --- Multi-Account Concurrent Active Trips & Isolated State ---

function readTrips() {
  try {
    return JSON.parse(localStorage.getItem(ACTIVE_TRIPS_MAP_KEY)) || {};
  } catch {
    return {};
  }
}

export function isLocallyClosedTrip(id) {
  return Boolean(id && localStorage.getItem(TERMINAL_TRIP_PREFIX + id));
}

export function getAllActiveTrips() {
  return Object.values(readTrips()).filter((trip) => isOpenTrip(trip) && !isLocallyClosedTrip(trip.id))
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
}

export function getActiveTrip(participantId = null) {
  const rider = getCurrentRider();
  const id = participantId || rider?.id || getDriverPartnerAuth()?.activeDriverId;
  if (!id) return null;
  return getAllActiveTrips().find((trip) => (
    matchesRider(trip, id === rider?.id ? rider : { id }) || trip.driverId === id
  )) || null;
}

// Browser storage caches confirmed state. Only the API can transition a trip.
export function saveActiveTrip(trip, tripId = trip?.id) {
  if (!tripId) return null;
  const map = readTrips();
  if (trip && !isOpenTrip(trip)) {
    localStorage.setItem(TERMINAL_TRIP_PREFIX + tripId, trip.status);
  }

  const next = trip && isOpenTrip(trip) && !isLocallyClosedTrip(tripId)
    ? mergeTripSnapshot(map[tripId], trip)
    : null;
  if (next) {
    let removedDuplicate = false;
    for (const [id, existing] of Object.entries(map)) {
      if (id !== tripId && (existing.riderId === next.riderId ||
          (next.driverId && existing.driverId === next.driverId))) {
        if (Date.parse(existing.createdAt) > Date.parse(next.createdAt)) return null;
        delete map[id];
        removedDuplicate = true;
      }
    }
    const changed = !map[tripId] || JSON.stringify(map[tripId]) !== JSON.stringify(next);
    if (!changed && !removedDuplicate) return map[tripId];
    map[tripId] = next;
  } else {
    if (!map[tripId]) return null;
    delete map[tripId];
  }
  localStorage.setItem(ACTIVE_TRIPS_MAP_KEY, JSON.stringify(map));
  window.dispatchEvent(new Event('uber_trip_updated'));
  return next;
}

// --- Ride History APIs ---

export function getRideHistory(filterRiderId = null, filterDriverId = null) {
  try {
    const data = localStorage.getItem(RIDE_HISTORY_KEY);
    let history = data ? JSON.parse(data) : [];
    if (filterRiderId) {
      history = history.filter((h) => h.riderId === filterRiderId);
    }
    if (filterDriverId) {
      history = history.filter((h) => h.driverId === filterDriverId);
    }
    return history;
  } catch {
    return [];
  }
}

export function addRideToHistory(tripRecord) {
  try {
    const data = localStorage.getItem(RIDE_HISTORY_KEY);
    const history = data ? JSON.parse(data) : [];
    const recordId = tripRecord.id || tripRecord.rideId || `trip_${Date.now()}`;
    const existing = history.find((h) => h.id === recordId);
    if (existing) {
      return existing;
    }
    const endedAt = new Date(tripRecord.endedAt || tripRecord.completedAt || Date.now());
    const entry = {
      id: recordId,
      riderId: tripRecord.riderId || getCurrentRider()?.id,
      driverId: tripRecord.driverId || tripRecord.driver?.id || 'driver_101',
      driverName: tripRecord.driverName || tripRecord.driver?.name || 'Rajesh Kumar',
      vehicle: tripRecord.vehicle || tripRecord.driver?.vehicle || 'White Maruti Dzire',
      plate: tripRecord.plate || tripRecord.driver?.plate || 'DL 01 AB 1234',
      tier: tripRecord.tier || 'uber_go',
      tierName: tripRecord.tierName || 'Uber Go',
      sourceName: tripRecord.source?.name || tripRecord.pickup?.name || 'Pickup Location',
      destinationName: tripRecord.destination?.name || tripRecord.dropoff?.name || 'Dropoff Location',
      fare: tripRecord.fare ?? 150,
      date: endedAt.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      }),
      time: endedAt.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit'
      }),
      status: 'Completed',
      rating: tripRecord.rating || 5
    };
    history.unshift(entry);
    localStorage.setItem(RIDE_HISTORY_KEY, JSON.stringify(history));
    window.dispatchEvent(new Event('uber_history_updated'));

    return entry;
  } catch (err) {
    console.error('Failed to save ride to history:', err);
  }
}

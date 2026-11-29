import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap
} from 'react-leaflet';
import L from 'leaflet';
import {
  Car,
  Navigation,
  Power,
  Shield,
  Phone,
  MessageSquare,
  Clock,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  MapPin,
  ChevronRight,
  ChevronDown,
  Compass,
  KeyRound,
  Sparkles,
  Award,
  Layers,
  Crosshair,
  FastForward,
  Zap,
  Volume2,
  VolumeX,
  Check,
  ArrowRight,
  RotateCcw,
  History,
  X,
  UserCheck,
  CheckCircle,
  FileText
} from 'lucide-react';

import {
  getAuthToken,
  setDriverStatus,
  updateDriverLocation,
  acceptRideOffer,
  declineRideOffer,
  completeRide,
  createRideWebSocket,
  getDriverOffer
} from '../services/api';
import { LOCATIONS } from '../constants/locations';
import { FLEET_DRIVERS, getDriverById, getDriverForTier } from '../constants/fleet';

// Standardized benchmark locations
const BENNETT_LOCATION = LOCATIONS.find((l) => l.id === 'bennett_uni') || {
  id: 'bennett_uni',
  name: 'Bennett University',
  address: 'Plot No 8-11, TechZone II, Greater Noida, UP',
  lat: 28.4506,
  lng: 77.5839
};

const INDIA_GATE_LOCATION = LOCATIONS.find((l) => l.id === 'india_gate') || {
  id: 'india_gate',
  name: 'India Gate',
  address: 'Rajpath, India Gate, New Delhi',
  lat: 28.6129,
  lng: 77.2295
};

// Seed default history with 4 realistic Delhi-NCR trips
const DEFAULT_TRIP_HISTORY = [
  {
    id: 'trip_seed_1',
    date: 'Today',
    time: '9:30 AM',
    riderName: 'Aarav Mehta',
    pickup: 'Bennett University',
    dropoff: 'Pari Chowk, Greater Noida',
    fare: 180,
    payment: 'Cash',
    tier: 'Uber Go',
    status: 'Completed'
  },
  {
    id: 'trip_seed_2',
    date: 'Today',
    time: '11:15 AM',
    riderName: 'Sneha Gupta',
    pickup: 'Noida Sector 62',
    dropoff: 'Connaught Place, Central Delhi',
    fare: 340,
    payment: 'Online (UPI)',
    tier: 'Uber Premier',
    status: 'Completed'
  },
  {
    id: 'trip_seed_3',
    date: 'Today',
    time: '2:00 PM',
    riderName: 'Kabir Singhania',
    pickup: 'DLF Cyber Hub, Gurugram',
    dropoff: 'IGI Terminal 3, New Delhi',
    fare: 280,
    payment: 'Cash',
    tier: 'Uber Go',
    status: 'Completed'
  },
  {
    id: 'trip_seed_4',
    date: 'Today',
    time: '4:20 PM',
    riderName: 'Ananya Roy',
    pickup: 'Hauz Khas Village',
    dropoff: 'India Gate, New Delhi',
    fare: 210,
    payment: 'Online (Uber Pay)',
    tier: 'Uber Go',
    status: 'Completed'
  }
];

// Highway turn-by-turn maneuvers between Bennett University & India Gate
const TRIP_MANEUVERS = [
  { progress: 0, text: 'Head north on TechZone II Rd towards Expressway', sub: 'In 600m, turn right onto Knowledge Park II Rd' },
  { progress: 0.15, text: 'Merge onto Noida-Greater Noida Expressway', sub: 'Continue straight for 18 km towards Delhi' },
  { progress: 0.40, text: 'Keep right on Noida Expressway', sub: 'Fastag Toll Plaza ahead • Lane 4 open' },
  { progress: 0.65, text: 'Take DND Flyway towards Central Delhi', sub: 'Speed limit 70 km/h • Traffic is flowing smoothly' },
  { progress: 0.85, text: 'Take exit towards Mathura Road / Nizamuddin', sub: 'In 1.5 km, keep left for Barapullah Elevated corridor' },
  { progress: 0.96, text: 'Turn onto Rajpath / Kartavya Path', sub: 'India Gate Circle approaching in 400m' },
  { progress: 1.0, text: 'Arrived at Destination: India Gate', sub: 'Safely pull over at the designated dropoff bay' }
];

// Helper: Calculate bearing between two GPS coordinates
function calculateBearing(startLat, startLng, endLat, endLng) {
  const dLng = ((endLng - startLng) * Math.PI) / 180;
  const lat1 = (startLat * Math.PI) / 180;
  const lat2 = (endLat * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  let brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

// Helper: Generate curved waypoints simulating real road geometries
function generateRouteWaypoints(start, end, count = 50) {
  const points = [];
  const dLat = end.lat - start.lat;
  const dLng = end.lng - start.lng;
  const perpLat = -dLng * 0.16;
  const perpLng = dLat * 0.16;

  for (let i = 0; i <= count; i++) {
    const t = i / count;
    // S-curve profile simulating highway bends
    const curve1 = Math.sin(t * Math.PI) * 0.14;
    const curve2 = Math.sin(t * Math.PI * 2) * 0.05;
    const lat = start.lat + dLat * t + perpLat * (curve1 + curve2);
    const lng = start.lng + dLng * t + perpLng * (curve1 + curve2);
    points.push({ lat, lng });
  }
  return points;
}

// Helper: Get initials from driver name
function getDriverInitials(name = '') {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

// Helper: Tier visual badge styling
function getTierBadge(tier = '') {
  const t = tier.toLowerCase();
  if (t.includes('auto')) {
    return { label: 'Auto', bg: 'bg-amber-500/20', text: 'text-amber-300', border: 'border-amber-500/40' };
  }
  if (t.includes('premier')) {
    return { label: 'Premier', bg: 'bg-purple-500/20', text: 'text-purple-300', border: 'border-purple-500/40' };
  }
  return { label: 'Uber Go', bg: 'bg-blue-500/20', text: 'text-blue-300', border: 'border-blue-500/40' };
}

// Leaflet custom SVG marker icons supporting car vs auto
const createDriverIcon = (heading = 0, isFastForward = false, vehicleType = 'car') => {
  const isAuto = vehicleType === 'auto';
  return L.divIcon({
    className: 'custom-driver-icon',
    html: `
      <div style="transform: rotate(${heading}deg); transition: transform 0.3s ease; display: flex; align-items: center; justify-content: center;">
        <div style="background-color: ${isAuto ? '#047857' : '#000000'}; width: 46px; height: 46px; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 6px 20px ${isFastForward ? 'rgba(234, 179, 8, 0.7)' : isAuto ? 'rgba(4, 120, 87, 0.6)' : 'rgba(0,0,0,0.5)'}; border: 3px solid ${isFastForward ? '#facc15' : isAuto ? '#fbbf24' : '#ffffff'}; position: relative;">
          ${isAuto ? `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M5 17h14M5 17a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h9l4 4v4a2 2 0 0 1-2 2M7 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 7l1-3h4l1 3" />
            </svg>
          ` : `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/>
              <circle cx="7" cy="17" r="2"/>
              <path d="M9 17h6"/>
              <circle cx="17" cy="17" r="2"/>
            </svg>
          `}
          <div style="position: absolute; top: -6px; width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 8px solid ${isFastForward ? '#facc15' : isAuto ? '#fbbf24' : '#10b981'};"></div>
        </div>
      </div>
    `,
    iconSize: [46, 46],
    iconAnchor: [23, 23]
  });
};

const createPickupIcon = () => {
  return L.divIcon({
    className: 'custom-pickup-icon',
    html: `
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: center;">
        <div style="background-color: #10b981; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.25), 0 4px 14px rgba(0,0,0,0.4); border: 2.5px solid #ffffff;">
          <div style="width: 10px; height: 10px; background-color: #ffffff; border-radius: 50%;"></div>
        </div>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18]
  });
};

const createDropoffIcon = () => {
  return L.divIcon({
    className: 'custom-dropoff-icon',
    html: `
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: center;">
        <div style="background-color: #000000; width: 36px; height: 36px; border-radius: 8px; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 6px rgba(0, 0, 0, 0.25), 0 4px 14px rgba(0,0,0,0.4); border: 2.5px solid #ffffff;">
          <div style="width: 10px; height: 10px; background-color: #ffffff; border-radius: 2px;"></div>
        </div>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18]
  });
};

// Map controller for smooth camera tracking and fitting bounds
function MapController({ center, targetLocation, routeCoordinates, followCar }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (followCar && center?.lat && center?.lng) {
      map.panTo([center.lat, center.lng], { animate: true, duration: 0.5 });
    } else if (routeCoordinates && routeCoordinates.length >= 2) {
      try {
        const bounds = L.latLngBounds(routeCoordinates);
        map.fitBounds(bounds, { padding: [60, 60], maxZoom: 15, animate: true });
      } catch (_) {}
    } else if (center?.lat && center?.lng) {
      map.panTo([center.lat, center.lng], { animate: true, duration: 0.8 });
    }
  }, [map, center?.lat, center?.lng, routeCoordinates, followCar]);

  return null;
}

// Subtle audio synthesizer for incoming offer alert
const playOfferAlertChime = () => {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.type = 'sine';
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.setValueAtTime(880, now + 0.15); // A5

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.start(now);
    osc.stop(now + 0.45);
  } catch (_) {}
};

export default function DriverView({
  token: propToken,
  driverId = 'driver_101',
  activeDriver: propActiveDriver,
  activeDriverId: propActiveDriverId,
  onDriverChange,
  incomingOffer: propIncomingOffer,
  activeRide: propActiveRide,
  rideState: propRideState,
  onOfferAccepted,
  onOfferDeclined,
  onTripCompleted,
  onTripReset,
  onResetTrip,
  onTripStateChange,
  onLocationUpdate
}) {
  // Driver Switcher & Active Partner State
  const initialDriverId = propActiveDriver?.id || propActiveDriverId || driverId || 'driver_101';
  const [selectedDriverId, setSelectedDriverId] = useState(initialDriverId);
  const [showDriverSwitcher, setShowDriverSwitcher] = useState(false);
  const [showTripHistory, setShowTripHistory] = useState(false);

  // Sync selectedDriverId when prop changes
  useEffect(() => {
    const nextId = propActiveDriver?.id || propActiveDriverId || driverId;
    if (nextId && nextId !== selectedDriverId) {
      setSelectedDriverId(nextId);
    }
  }, [propActiveDriver, propActiveDriverId, driverId, selectedDriverId]);

  // Current active driver partner object
  const currentDriver = useMemo(() => {
    return FLEET_DRIVERS.find((d) => d.id === selectedDriverId) || FLEET_DRIVERS[0];
  }, [selectedDriverId]);

  // Driver Trip History stored in localStorage
  const [tripHistory, setTripHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('uber_driver_history');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
    try {
      localStorage.setItem('uber_driver_history', JSON.stringify(DEFAULT_TRIP_HISTORY));
    } catch (_) {}
    return DEFAULT_TRIP_HISTORY;
  });

  // Authentication & Status
  const [authToken, setAuthToken] = useState(propToken || '');
  const [isOnline, setIsOnline] = useState(() => {
    try {
      const saved = localStorage.getItem('uber_driver_is_online');
      if (saved !== null) return saved === 'true';
    } catch (_) {}
    return true; // default: online
  });
  const [gpsStatus, setGpsStatus] = useState('active'); // 'active' | 'syncing' | 'error'
  const [speedKmh, setSpeedKmh] = useState(48);

  // Driver Statistics
  const [dailyEarnings, setDailyEarnings] = useState(1450.0);
  const [acceptanceRate, setAcceptanceRate] = useState(98);
  const completedTripsCount = tripHistory.length;

  // Driver Location (Default: offset near Bennett University based on driver)
  const initialDriverPos = useMemo(() => {
    return {
      lat: BENNETT_LOCATION.lat + (currentDriver.dLat || 0.0035),
      lng: BENNETT_LOCATION.lng + (currentDriver.dLng || 0.0042)
    };
  }, [currentDriver]);

  const [driverPos, setDriverPos] = useState(initialDriverPos);
  const [vehicleHeading, setVehicleHeading] = useState(currentDriver.heading || 45);
  const [followCar, setFollowCar] = useState(true);

  // Ride Offer State (Step 1)
  const [offer, setOffer] = useState(null);
  const [offerSecondsLeft, setOfferSecondsLeft] = useState(15);
  const offerTimerRef = useRef(null);

  // Active Trip State Machine:
  // 'IDLE' -> 'EN_ROUTE' (Step 2) -> 'ARRIVED' (Step 3) -> 'IN_PROGRESS' (Step 4) -> 'COMPLETED' (Step 5)
  const [tripState, setTripState] = useState('IDLE');
  const [activeTrip, setActiveTrip] = useState(null);

  // Step 3 (Arrived at Pickup) State
  const [otpInput, setOtpInput] = useState('');
  const [otpError, setOtpError] = useState(false);
  const [waitTimeSeconds, setWaitTimeSeconds] = useState(0);

  // Step 4 (Trip In Progress & Navigation) State
  const [isFastForward, setIsFastForward] = useState(false);
  const [waypointIndex, setWaypointIndex] = useState(0);
  const [navigationRoute, setNavigationRoute] = useState([]);
  const [destinationReached, setDestinationReached] = useState(false);

  // Step 5 Celebration State
  const [celebrationData, setCelebrationData] = useState(null);

  // Map theme: 'default' | 'satellite'
  const [mapLayer, setMapLayer] = useState('default');

  // Exact OTP PIN from offer, active ride, or fallback
  const requiredOtp = useMemo(() => {
    return (
      activeTrip?.otp ||
      activeTrip?.pin ||
      propIncomingOffer?.otp ||
      propIncomingOffer?.pin ||
      offer?.otp ||
      offer?.pin ||
      '4821'
    );
  }, [activeTrip, propIncomingOffer, offer]);

  // Notify parent of state changes
  const transitionToState = useCallback((nextState, tripData = activeTrip) => {
    setTripState(nextState);
    onTripStateChange?.(nextState, tripData);
  }, [activeTrip, onTripStateChange]);

  // Auth token initialization & sync on driver switch
  useEffect(() => {
    if (propToken && selectedDriverId === 'driver_101') {
      setAuthToken(propToken);
      return;
    }
    let isMounted = true;
    getAuthToken('driver', selectedDriverId)
      .then((res) => {
        if (isMounted && res.token) setAuthToken(res.token);
      })
      .catch((err) => {
        console.warn('[DriverView] Token auto-fetch warning:', err.message);
      });
    return () => { isMounted = false; };
  }, [propToken, selectedDriverId]);

  // Handle Driver Partner switch
  const handleSelectDriver = async (driver) => {
    setSelectedDriverId(driver.id);
    setShowDriverSwitcher(false);
    onDriverChange?.(driver);

    const newPos = {
      lat: BENNETT_LOCATION.lat + (driver.dLat || 0.0035),
      lng: BENNETT_LOCATION.lng + (driver.dLng || 0.0042)
    };
    setDriverPos(newPos);
    setVehicleHeading(driver.heading || 45);
    onLocationUpdate?.(newPos);

    try {
      const res = await getAuthToken('driver', driver.id);
      if (res?.token) {
        setAuthToken(res.token);
        if (isOnline) {
          await setDriverStatus('available', res.token);
          await updateDriverLocation(newPos.lat, newPos.lng, res.token);
        }
      }
    } catch (err) {
      console.warn('[DriverView] Switch driver token error:', err.message);
    }
  };

  // Set initial driver availability when online
  useEffect(() => {
    if (!authToken || !isOnline) return;
    setDriverStatus('available', authToken).catch(() => {});
    updateDriverLocation(driverPos.lat, driverPos.lng, authToken).catch(() => {});
  }, [authToken, isOnline, driverPos]);

  // Online / Offline Status Toggle
  const handleToggleOnline = async () => {
    const nextStatus = !isOnline;
    setIsOnline(nextStatus);
    try { localStorage.setItem('uber_driver_is_online', String(nextStatus)); } catch (_) {}
    if (!authToken) return;

    try {
      await setDriverStatus(nextStatus ? 'available' : 'offline', authToken);
      if (nextStatus) {
        await updateDriverLocation(driverPos.lat, driverPos.lng, authToken);
        setGpsStatus('active');
      }
    } catch (err) {
      console.warn('[DriverView] Toggle online error:', err.message);
    }
  };

  // Periodic GPS Telemetry Ping (Every 5 seconds when online)
  useEffect(() => {
    if (!isOnline || !authToken) return;

    const ping = async () => {
      try {
        setGpsStatus('syncing');
        await updateDriverLocation(driverPos.lat, driverPos.lng, authToken);
        setGpsStatus('active');
        onLocationUpdate?.(driverPos);
      } catch (_) {
        setGpsStatus('error');
      }
    };

    ping();
    const interval = setInterval(ping, 5000);
    return () => clearInterval(interval);
  }, [isOnline, authToken, driverPos, onLocationUpdate]);

  // Sync with activeRide or rideState prop from App.jsx
  useEffect(() => {
    const ride = propActiveRide || propRideState;
    if (!ride) return;

    const rideId = ride.id || ride.rideId;
    const status = (ride.status || '').toLowerCase();
    const sourceLoc = ride.source || BENNETT_LOCATION;
    const destLoc = ride.destination || INDIA_GATE_LOCATION;
    const fare = Number(ride.fare) || 682.0;
    const rideOtp = ride.otp || ride.pin || '4821';

    const formattedTrip = {
      rideId,
      id: rideId,
      fare,
      pickup: sourceLoc,
      dropoff: destLoc,
      pickupAddress: sourceLoc.name || sourceLoc.address || 'Bennett University',
      dropoffAddress: destLoc.name || destLoc.address || 'India Gate',
      riderName: ride.riderName || 'Raghav',
      riderRating: ride.riderRating || '4.9 ★',
      riderPhone: ride.riderPhone || '+91 98765 43210',
      distanceKm: ride.distanceKm || 48,
      durationMin: ride.durationMin || 42,
      tier: ride.tier || currentDriver.tier === 'uber_auto' ? 'Uber Auto' : 'Uber Go',
      otp: rideOtp,
      pin: rideOtp
    };

    // Driver-Trip Isolation: If the ride is accepted by a specific driver, only that driver should view/drive it
    const isThisDriverAssigned = !ride.driverId || ride.driverId === currentDriver.id;
    if (!isThisDriverAssigned && ['accepted', 'driver_assigned', 'en_route', 'arrived', 'in_progress', 'completed'].includes(status)) {
      if (activeTrip?.rideId === rideId || activeTrip?.id === rideId) {
        setActiveTrip(null);
        setTripState('IDLE');
      }
      return;
    }

    if (status === 'requested' || status === 'matching' || status === 'finding_driver') {
      if (tripState === 'IDLE' && !offer) {
        setOffer(formattedTrip);
        setOfferSecondsLeft(15);
        playOfferAlertChime();
      }
    } else if (status === 'accepted' || status === 'driver_assigned' || status === 'en_route') {
      if (tripState !== 'EN_ROUTE') {
        setActiveTrip(formattedTrip);
        setTripState('EN_ROUTE');
        setOffer(null);
      }
    } else if (status === 'arrived') {
      if (tripState !== 'ARRIVED') {
        setActiveTrip(formattedTrip);
        setTripState('ARRIVED');
        setOffer(null);
      }
    } else if (status === 'in_progress') {
      if (tripState !== 'IN_PROGRESS') {
        setActiveTrip(formattedTrip);
        setTripState('IN_PROGRESS');
        setOffer(null);
      }
    } else if (status === 'completed') {
      if (tripState !== 'COMPLETED') {
        setActiveTrip(formattedTrip);
        setTripState('COMPLETED');
        setCelebrationData({
          rideId,
          amount: fare,
          rider: formattedTrip.riderName,
          pickup: formattedTrip.pickupAddress,
          dropoff: formattedTrip.dropoffAddress
        });
        setOffer(null);
      }
    }
  }, [propActiveRide, propRideState, tripState, offer, currentDriver]);

  // Sync with propIncomingOffer
  useEffect(() => {
    if (!propIncomingOffer) return;
    const rideId = propIncomingOffer.rideId || propIncomingOffer.id;
    if (!rideId) return;

    if (tripState === 'IDLE') {
      // Automatically switch active driver persona to match the requested vehicle tier or assigned driver
      const targetDriver =
        propIncomingOffer.driver ||
        (propIncomingOffer.driverId ? getDriverById(propIncomingOffer.driverId) : null) ||
        getDriverForTier(propIncomingOffer.tier);

      if (targetDriver && targetDriver.id !== selectedDriverId) {
        setSelectedDriverId(targetDriver.id);
        onDriverChange?.(targetDriver);
      }

      const activeOfferDriver = targetDriver || currentDriver;
      const sourceLoc = propIncomingOffer.source || BENNETT_LOCATION;
      const destLoc = propIncomingOffer.destination || INDIA_GATE_LOCATION;
      const fare = Number(propIncomingOffer.fare) || 682.0;
      const offerOtp = propIncomingOffer.otp || propIncomingOffer.pin || '4821';

      const newOffer = {
        rideId,
        id: rideId,
        fare,
        source: sourceLoc,
        destination: destLoc,
        pickupAddress: sourceLoc.name || sourceLoc.address || 'Bennett University',
        dropoffAddress: destLoc.name || destLoc.address || 'India Gate',
        riderName: propIncomingOffer.riderName || 'Raghav',
        riderRating: propIncomingOffer.riderRating || '4.9 ★',
        riderPhone: propIncomingOffer.riderPhone || '+91 98765 43210',
        distanceKm: propIncomingOffer.distanceKm || 48,
        durationMin: propIncomingOffer.durationMin || 42,
        tier: propIncomingOffer.tier || (activeOfferDriver.tier === 'uber_auto' ? 'Uber Auto' : 'Uber Go'),
        otp: offerOtp,
        pin: offerOtp,
        driver: activeOfferDriver,
        driverId: activeOfferDriver.id
      };

      setOffer(newOffer);
      setOfferSecondsLeft(15);
      playOfferAlertChime();
    }
  }, [propIncomingOffer, tripState, currentDriver, selectedDriverId, onDriverChange]);

  // Real-time WebSocket connection for ride offers & events
  useEffect(() => {
    if (!authToken) return;

    const ws = createRideWebSocket(
      authToken,
      (msg) => {
        if (msg.type === 'RIDE_OFFER' && msg.data && tripState === 'IDLE') {
          const sourceLoc = msg.data.source || BENNETT_LOCATION;
          const destLoc = msg.data.destination || INDIA_GATE_LOCATION;
          const wsOtp = msg.data.otp || msg.data.pin || '4821';
          const newOffer = {
            rideId: msg.data.id || msg.data.rideId,
            fare: Number(msg.data.fare) || 682.0,
            source: sourceLoc,
            destination: destLoc,
            pickupAddress: sourceLoc.name || sourceLoc.address || 'Bennett University',
            dropoffAddress: destLoc.name || destLoc.address || 'India Gate',
            riderName: msg.data.riderName || 'Raghav',
            riderRating: '4.9 ★',
            riderPhone: '+91 98765 43210',
            distanceKm: msg.data.distanceKm || 48,
            durationMin: msg.data.durationMin || 42,
            tier: msg.data.tier || (currentDriver.tier === 'uber_auto' ? 'Uber Auto' : 'Uber Go'),
            otp: wsOtp,
            pin: wsOtp
          };
          setOffer(newOffer);
          setOfferSecondsLeft(15);
          playOfferAlertChime();
        }
      },
      (err) => console.warn('[DriverView WS Error]', err),
      () => {}
    );

    return () => {
      try { ws.close(); } catch (_) {}
    };
  }, [authToken, tripState, currentDriver]);

  // Background Offer Polling: When Online and IDLE and no offer currently showing
  useEffect(() => {
    if (!isOnline || !authToken || tripState !== 'IDLE' || offer) return;

    const pollInterval = setInterval(async () => {
      try {
        const data = await getDriverOffer(authToken);
        if (data?.offer?.id && tripState === 'IDLE') {
          const sourceLoc = data.offer.source || BENNETT_LOCATION;
          const destLoc = data.offer.destination || INDIA_GATE_LOCATION;
          const polledOtp = data.offer.otp || data.offer.pin || '4821';
          setOffer({
            rideId: data.offer.id,
            fare: Number(data.offer.fare) || 682.0,
            source: sourceLoc,
            destination: destLoc,
            pickupAddress: sourceLoc.name || sourceLoc.address || 'Bennett University',
            dropoffAddress: destLoc.name || destLoc.address || 'India Gate',
            riderName: 'Raghav',
            riderRating: '4.9 ★',
            riderPhone: '+91 98765 43210',
            distanceKm: 48,
            durationMin: 42,
            tier: currentDriver.tier === 'uber_auto' ? 'Uber Auto' : 'Uber Go',
            otp: polledOtp,
            pin: polledOtp
          });
          setOfferSecondsLeft(15);
          playOfferAlertChime();
        }
      } catch (_) {}
    }, 5000);

    return () => clearInterval(pollInterval);
  }, [isOnline, authToken, tripState, offer, currentDriver]);

  // 15-second Offer Timer (Strict Countdown)
  useEffect(() => {
    if (!offer) {
      if (offerTimerRef.current) clearInterval(offerTimerRef.current);
      return;
    }

    if (offerTimerRef.current) clearInterval(offerTimerRef.current);

    offerTimerRef.current = setInterval(() => {
      setOfferSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(offerTimerRef.current);
          handleDeclineOffer(offer, true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (offerTimerRef.current) clearInterval(offerTimerRef.current);
    };
  }, [offer]);

  // Decline Offer
  const handleDeclineOffer = async (targetOffer = offer, wasTimeout = false) => {
    if (offerTimerRef.current) clearInterval(offerTimerRef.current);
    const rideId = targetOffer?.rideId || targetOffer?.id;

    if (rideId && authToken) {
      try {
        await declineRideOffer(rideId, selectedDriverId, authToken);
      } catch (_) {}
    }

    setOffer(null);
    onOfferDeclined?.(targetOffer, wasTimeout);
  };

  // Accept Offer (Step 1 -> Step 2: EN_ROUTE)
  const handleAcceptOffer = async () => {
    if (!offer) return;
    if (offerTimerRef.current) clearInterval(offerTimerRef.current);

    const targetOffer = offer;
    const rideId = targetOffer.rideId || targetOffer.id;

    try {
      if (authToken && rideId) {
        await acceptRideOffer(rideId, selectedDriverId, authToken);
      }
    } catch (err) {
      console.warn('[DriverView] acceptRideOffer warning:', err.message);
    }

    const activeDriverObj = targetOffer.driver || getDriverById(selectedDriverId) || currentDriver;
    const tripData = {
      ...targetOffer,
      driverId: activeDriverObj.id,
      driver: activeDriverObj,
      driverName: activeDriverObj.name,
      vehicle: activeDriverObj.vehicle,
      plate: activeDriverObj.plate,
      status: 'accepted'
    };

    setActiveTrip(tripData);
    setOffer(null);
    transitionToState('EN_ROUTE', tripData);
    onOfferAccepted?.(tripData);

    // Compute route to pickup
    const pickupLoc = targetOffer.source || BENNETT_LOCATION;
    const waypoints = generateRouteWaypoints(driverPos, pickupLoc, 25);
    setNavigationRoute(waypoints);
    setWaypointIndex(0);
    setSpeedKmh(46);
  };

  // Step 2 -> Step 3: Arrived at Pickup
  const handleArrivedAtPickup = () => {
    if (activeTrip?.pickup) {
      setDriverPos({ lat: activeTrip.pickup.lat, lng: activeTrip.pickup.lng });
      onLocationUpdate?.({ lat: activeTrip.pickup.lat, lng: activeTrip.pickup.lng });
    }
    setSpeedKmh(0);
    setIsFastForward(false);
    setOtpInput('');
    setOtpError(false);
    transitionToState('ARRIVED');
  };

  // Wait time counter during Step 3 (Arrived at Pickup)
  useEffect(() => {
    if (tripState !== 'ARRIVED') {
      setWaitTimeSeconds(0);
      return;
    }
    setOtpInput('');
    setOtpError(false);

    const timer = setInterval(() => {
      setWaitTimeSeconds((s) => s + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [tripState]);

  // Step 3 -> Step 4: Verify PIN & Start Trip (ON TRIP NAVIGATION)
  const handleVerifyAndStartTrip = () => {
    const entered = otpInput.trim();
    const target = String(requiredOtp).trim();

    // Must accept user typing exact required OTP
    if (entered && entered === target) {
      setOtpError(false);
      setOtpInput('');
      transitionToState('IN_PROGRESS');

      // Compute navigation waypoints between Bennett University and India Gate
      const startLoc = activeTrip?.pickup || BENNETT_LOCATION;
      const endLoc = activeTrip?.dropoff || INDIA_GATE_LOCATION;
      const waypoints = generateRouteWaypoints(startLoc, endLoc, 65);
      setNavigationRoute(waypoints);
      setWaypointIndex(0);
      setDestinationReached(false);
      setSpeedKmh(48);
    } else {
      setOtpError(true);
    }
  };

  // Live Navigation & Car Animation (Step 2: EN_ROUTE and Step 4: IN_PROGRESS)
  useEffect(() => {
    if (tripState !== 'EN_ROUTE' && tripState !== 'IN_PROGRESS') return;
    if (!navigationRoute || navigationRoute.length === 0) return;

    const intervalDelay = isFastForward ? 140 : 1100;
    const stepIncrement = isFastForward ? 4 : 1;

    const navInterval = setInterval(() => {
      setWaypointIndex((prev) => {
        const nextIndex = Math.min(prev + stepIncrement, navigationRoute.length - 1);
        const nextPt = navigationRoute[nextIndex];

        if (nextPt) {
          const brng = calculateBearing(driverPos.lat, driverPos.lng, nextPt.lat, nextPt.lng);
          setVehicleHeading(brng);
          setDriverPos({ lat: nextPt.lat, lng: nextPt.lng });
          onLocationUpdate?.({ lat: nextPt.lat, lng: nextPt.lng });

          if (isFastForward) {
            setSpeedKmh(Math.floor(92 + Math.random() * 8));
          } else {
            setSpeedKmh(Math.floor(45 + Math.random() * 6));
          }
        }

        // Check if reached destination or pickup
        if (nextIndex >= navigationRoute.length - 1) {
          clearInterval(navInterval);
          if (tripState === 'EN_ROUTE') {
            handleArrivedAtPickup();
          } else if (tripState === 'IN_PROGRESS') {
            setDestinationReached(true);
            setSpeedKmh(0);
            setIsFastForward(false);
          }
          return navigationRoute.length - 1;
        }

        return nextIndex;
      });
    }, intervalDelay);

    return () => clearInterval(navInterval);
  }, [tripState, navigationRoute, isFastForward, driverPos]);

  // Step 4 -> Step 5: Complete Trip
  const handleCompleteTrip = async () => {
    const rideId = activeTrip?.rideId || activeTrip?.id;
    try {
      if (rideId && authToken) {
        await completeRide(rideId, authToken);
      }
    } catch (err) {
      console.warn('[DriverView] completeRide error:', err.message);
    }

    const earned = Number(activeTrip?.fare) || 682.0;
    setDailyEarnings((prev) => prev + earned);

    const celebration = {
      rideId,
      amount: earned,
      rider: activeTrip?.riderName || 'Raghav',
      pickup: activeTrip?.pickupAddress || 'Bennett University',
      dropoff: activeTrip?.dropoffAddress || 'India Gate',
      distance: activeTrip?.distanceKm || 48
    };

    // Save completed trip to persistent Trip History
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
    const completedRecord = {
      id: `trip_${Date.now()}`,
      date: 'Today',
      time: timeStr,
      riderName: celebration.rider,
      pickup: celebration.pickup,
      dropoff: celebration.dropoff,
      fare: earned,
      payment: 'Online (Uber Pay)',
      tier: activeTrip?.tier || (currentDriver.tier === 'uber_auto' ? 'Uber Auto' : currentDriver.tier === 'uber_premier' ? 'Premier' : 'Uber Go'),
      status: 'Completed'
    };

    setTripHistory((prev) => {
      const updated = [completedRecord, ...prev];
      try {
        localStorage.setItem('uber_driver_history', JSON.stringify(updated));
      } catch (_) {}
      return updated;
    });

    setCelebrationData(celebration);
    transitionToState('COMPLETED');
    setIsFastForward(false);
    setSpeedKmh(0);
    onTripCompleted?.(celebration);
  };

  // Step 5: Clean reset driver on "FIND NEXT TRIP"
  const handleDismissCelebration = (andGoOffline = false) => {
    const completedInfo = celebrationData;
    setCelebrationData(null);
    setActiveTrip(null);
    setOffer(null);
    setTripState('IDLE');
    setOtpInput('');
    setWaypointIndex(0);
    setNavigationRoute([]);
    setDestinationReached(false);
    transitionToState('IDLE', null);

    if (andGoOffline) {
      setIsOnline(false);
      try { localStorage.setItem('uber_driver_is_online', 'false'); } catch (_) {}
      if (authToken) {
        setDriverStatus('offline', authToken).catch(() => {});
      }
    }

    if (completedInfo) {
      onTripCompleted?.(completedInfo);
    }
    onTripReset?.();
    onResetTrip?.();
  };

  // Current turn maneuver during trip in progress
  const currentManeuver = useMemo(() => {
    if (tripState !== 'IN_PROGRESS' || navigationRoute.length === 0) return TRIP_MANEUVERS[0];
    const progress = waypointIndex / (navigationRoute.length - 1);
    for (let i = TRIP_MANEUVERS.length - 1; i >= 0; i--) {
      if (progress >= TRIP_MANEUVERS[i].progress) {
        return TRIP_MANEUVERS[i];
      }
    }
    return TRIP_MANEUVERS[0];
  }, [tripState, waypointIndex, navigationRoute.length]);

  // Map route polyline coordinates
  const polylineCoords = useMemo(() => {
    if (offer) {
      const p = offer.source || BENNETT_LOCATION;
      const d = offer.destination || INDIA_GATE_LOCATION;
      return generateRouteWaypoints(p, d, 30).map((pt) => [pt.lat, pt.lng]);
    }
    if (navigationRoute && navigationRoute.length > 0) {
      return navigationRoute.map((pt) => [pt.lat, pt.lng]);
    }
    return null;
  }, [offer, navigationRoute]);

  // Radial countdown SVG metrics
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (offerSecondsLeft / 15) * circumference;
  const countdownColor =
    offerSecondsLeft > 8 ? '#10b981' : offerSecondsLeft > 4 ? '#f59e0b' : '#ef4444';

  const driverBadge = getTierBadge(currentDriver.tier);

  return (
    <div className="relative w-full h-full flex flex-col bg-zinc-950 text-white font-sans overflow-hidden select-none">
      {/* =========================================================================
          1. TOP APP HEADER WITH ACTIVE DRIVER PARTNER SWITCHER & GPS STATUS
         ========================================================================= */}
      <header className="relative z-30 bg-black/95 backdrop-blur-md border-b border-zinc-800 px-3 sm:px-4 py-2.5 flex items-center justify-between shadow-2xl">
        {/* Left: Interactive Driver Partner Switcher Dropdown Trigger */}
        <div className="relative">
          <button
            onClick={() => setShowDriverSwitcher((prev) => !prev)}
            className="flex items-center space-x-3 text-left p-1.5 -m-1.5 rounded-2xl hover:bg-zinc-900 border border-transparent hover:border-zinc-800 transition-all duration-200"
            title="Click to switch Active Driver Partner (Auto, Premier, Go)"
          >
            <div className="relative shrink-0">
              <div className="w-10 h-10 rounded-full bg-zinc-800 border-2 border-zinc-700 flex items-center justify-center font-bold text-sm text-zinc-100">
                {getDriverInitials(currentDriver.name)}
              </div>
              {isOnline && (
                <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-black animate-pulse" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-sm tracking-wide text-white truncate">
                  {currentDriver.name}
                </span>
                <span className="text-[10px] font-bold bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-700 font-mono shrink-0">
                  {currentDriver.plate}
                </span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${driverBadge.bg} ${driverBadge.text} ${driverBadge.border} shrink-0`}>
                  {driverBadge.label}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              </div>

              <div className="flex items-center space-x-2 text-[11px] text-zinc-400 truncate">
                <span className="text-zinc-300 font-medium truncate">{currentDriver.vehicle}</span>
                <span>•</span>
                <span className="text-amber-400 font-bold shrink-0">★ {currentDriver.rating}</span>
                <span>•</span>
                <span className="flex items-center space-x-1 shrink-0">
                  <span
                    className={`inline-block w-1.5 h-1.5 rounded-full ${
                      gpsStatus === 'active'
                        ? 'bg-emerald-400'
                        : gpsStatus === 'syncing'
                        ? 'bg-blue-400 animate-ping'
                        : 'bg-rose-400'
                    }`}
                  />
                  <span>GPS {gpsStatus === 'active' ? 'Live' : 'Syncing'}</span>
                </span>
              </div>
            </div>
          </button>

          {/* ACTIVE DRIVER PARTNER SELECTION POPOVER */}
          {showDriverSwitcher && (
            <>
              <div
                className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs"
                onClick={() => setShowDriverSwitcher(false)}
              />
              <div className="absolute top-full left-0 mt-2 z-50 w-80 sm:w-96 bg-zinc-900 border border-zinc-700/80 rounded-2xl shadow-2xl p-2.5 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                      Switch Driver Partner
                    </h4>
                    <p className="text-[10px] text-zinc-500">Select active partner for ride offers</p>
                  </div>
                  <span className="text-[10px] font-bold bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded-full">
                    5 Fleet Drivers
                  </span>
                </div>

                <div className="mt-1.5 space-y-1 max-h-72 overflow-y-auto">
                  {FLEET_DRIVERS.map((d) => {
                    const isSelected = d.id === selectedDriverId;
                    const badge = getTierBadge(d.tier);
                    return (
                      <button
                        key={d.id}
                        onClick={() => handleSelectDriver(d)}
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-all ${
                          isSelected
                            ? 'bg-zinc-800 border border-emerald-500/50 shadow-md'
                            : 'hover:bg-zinc-800/60 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center space-x-3 min-w-0">
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                            isSelected ? 'bg-emerald-500 text-black font-black' : 'bg-zinc-800 text-zinc-200 border border-zinc-700'
                          }`}>
                            {getDriverInitials(d.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center space-x-1.5">
                              <span className="text-xs font-bold text-white truncate">{d.name}</span>
                              <span className="text-[10px] text-amber-400 font-bold shrink-0">★ {d.rating}</span>
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {d.vehicle} • <span className="font-mono text-zinc-300">{d.plate}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center space-x-2 shrink-0 ml-2">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${badge.bg} ${badge.text} ${badge.border}`}>
                            {badge.label}
                          </span>
                          {isSelected && <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right: Trip History Button & Online/Offline Toggle */}
        <div className="flex items-center space-x-2 shrink-0">
          {/* Trip History Modal Trigger */}
          <button
            onClick={() => setShowTripHistory(true)}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-zinc-800/80 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-300 hover:text-white transition-all shadow-sm active:scale-95"
            title="View completed trips and earnings history"
          >
            <History className="w-3.5 h-3.5 text-blue-400" />
            <span className="hidden sm:inline">Trip History</span>
          </button>

          {/* Online / Offline Status Button */}
          <button
            onClick={handleToggleOnline}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-full font-bold text-xs transition-all duration-300 shadow-md ${
              isOnline
                ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25'
                : 'bg-zinc-800 border border-zinc-700 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            <Power className={`w-3.5 h-3.5 ${isOnline ? 'text-emerald-400' : 'text-zinc-400'}`} />
            <span>{isOnline ? 'ONLINE' : 'OFFLINE'}</span>
            {isOnline && (
              <span className="relative flex h-2 w-2 ml-0.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
            )}
          </button>
        </div>
      </header>

      {/* =========================================================================
          2. DRIVER STATS / KPI BAR (WITH CLICKABLE TRIP HISTORY)
         ========================================================================= */}
      <div className="relative z-20 bg-zinc-900/95 border-b border-zinc-800/80 px-4 py-2 flex items-center justify-around text-center text-xs">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Today's Earnings</div>
          <div className="text-base font-extrabold text-emerald-400 tracking-tight">
            ₹{dailyEarnings.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="h-6 w-px bg-zinc-800" />
        <button
          onClick={() => setShowTripHistory(true)}
          className="group hover:bg-zinc-800/60 px-2 py-1 rounded-lg transition-all text-left"
          title="Click to view itemized Trip History"
        >
          <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1">
            <span>Completed</span>
            <History className="w-3 h-3 text-blue-400 group-hover:text-blue-300 inline" />
          </div>
          <div className="text-sm font-bold text-zinc-100 group-hover:text-white underline decoration-zinc-600 decoration-dotted underline-offset-2">
            {completedTripsCount} Trips
          </div>
        </button>
        <div className="h-6 w-px bg-zinc-800" />
        <div>
          <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Acceptance</div>
          <div className="text-sm font-bold text-zinc-100">{acceptanceRate}%</div>
        </div>
        <div className="h-6 w-px bg-zinc-800" />
        <div>
          <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Speed</div>
          <div className={`text-sm font-bold ${isFastForward ? 'text-amber-400 animate-pulse' : 'text-blue-400'}`}>
            {speedKmh} km/h
          </div>
        </div>
      </div>

      {/* =========================================================================
          3. NAVIGATION TOP BANNERS (STEP 2, 3, 4)
         ========================================================================= */}
      {/* STEP 2: EN ROUTE TO PICKUP TOP BANNER */}
      {tripState === 'EN_ROUTE' && activeTrip && (
        <div className="relative z-30 bg-emerald-600 text-white px-4 py-3 shadow-xl flex items-center justify-between border-b border-emerald-500 animate-in slide-in-from-top duration-300">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700/80 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <Navigation className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-emerald-100">
                Navigating to Pickup Location
              </div>
              <div className="text-base font-extrabold text-white truncate max-w-xs sm:max-w-md">
                {activeTrip.pickupAddress}
              </div>
              <div className="text-xs text-emerald-100 font-medium">
                1.2 km away • 3 mins ETA
              </div>
            </div>
          </div>

          <div className="text-right">
            <span className="text-xs font-black bg-black/30 px-2.5 py-1 rounded-full text-white">
              STEP 2 OF 4
            </span>
          </div>
        </div>
      )}

      {/* STEP 3: ARRIVED AT PICKUP TOP BANNER */}
      {tripState === 'ARRIVED' && activeTrip && (
        <div className="relative z-30 bg-amber-500 text-black px-4 py-3 shadow-xl flex items-center justify-between border-b border-amber-400 animate-in slide-in-from-top duration-300">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-black/15 border border-black/20 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5 text-black" />
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-amber-950">
                You Have Arrived at Pickup
              </div>
              <div className="text-base font-black text-black">
                Waiting for {activeTrip.riderName}
              </div>
              <div className="text-xs text-amber-950 font-bold flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5 inline" />
                <span>
                  Wait Time: {Math.floor(waitTimeSeconds / 60).toString().padStart(2, '0')}:
                  {(waitTimeSeconds % 60).toString().padStart(2, '0')} (Wait fee applies after 3 mins)
                </span>
              </div>
            </div>
          </div>

          <div className="text-right">
            <span className="text-xs font-black bg-black text-amber-400 px-2.5 py-1 rounded-full">
              STEP 3 OF 4
            </span>
          </div>
        </div>
      )}

      {/* STEP 4: TRIP IN PROGRESS TURN-BY-TURN TOP BANNER */}
      {tripState === 'IN_PROGRESS' && activeTrip && (
        <div className="relative z-30 bg-black/95 text-white border-b border-zinc-800 px-4 py-3 shadow-2xl flex items-center justify-between animate-in slide-in-from-top duration-300">
          <div className="flex items-center space-x-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500 text-black flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/20 font-black">
              <Navigation className="w-6 h-6 rotate-45" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center space-x-1.5">
                <span>Trip in Progress • {destinationReached ? 'Destination Reached' : '32 mins ETA'}</span>
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <div className="text-base font-extrabold text-white tracking-tight">
                {currentManeuver.text}
              </div>
              <div className="text-xs text-zinc-400 font-medium">
                {currentManeuver.sub}
              </div>
            </div>
          </div>

          <div className="text-right hidden sm:block">
            <div className="text-lg font-black text-white">₹{Number(activeTrip.fare).toFixed(2)}</div>
            <div className="text-[10px] text-zinc-400">Guaranteed Fare</div>
          </div>
        </div>
      )}

      {/* =========================================================================
          4. INTERACTIVE LEAFLET MAP VIEW
         ========================================================================= */}
      <div className="relative flex-1 w-full h-full">
        <MapContainer
          center={[driverPos.lat, driverPos.lng]}
          zoom={13}
          zoomControl={false}
          className="w-full h-full z-10"
        >
          {mapLayer === 'default' ? (
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
          ) : (
            <TileLayer
              attribution='&copy; ESRI World Imagery'
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            />
          )}

          <MapController
            center={driverPos}
            routeCoordinates={polylineCoords}
            followCar={followCar}
          />

          {/* DRIVER VEHICLE MARKER (CAR vs AUTO-RICKSHAW DYNAMIC SVG) */}
          <Marker
            position={[driverPos.lat, driverPos.lng]}
            icon={createDriverIcon(vehicleHeading, isFastForward, currentDriver.vehicleType)}
          >
            <Popup>
              <div className="text-xs font-bold text-zinc-900">
                {currentDriver.name} ({currentDriver.plate})
                <div className="text-[10px] font-normal text-zinc-600">
                  {currentDriver.vehicle} • {driverBadge.label}
                </div>
                <div className="text-[10px] font-normal text-zinc-600">
                  Speed: {speedKmh} km/h • Heading: {Math.round(vehicleHeading)}°
                </div>
              </div>
            </Popup>
          </Marker>

          {/* PICKUP MARKER */}
          {(offer?.source || (activeTrip && (tripState === 'EN_ROUTE' || tripState === 'ARRIVED'))) && (
            <Marker
              position={[
                (offer ? offer.source.lat : activeTrip?.pickup?.lat) || BENNETT_LOCATION.lat,
                (offer ? offer.source.lng : activeTrip?.pickup?.lng) || BENNETT_LOCATION.lng
              ]}
              icon={createPickupIcon()}
            >
              <Popup>
                <div className="text-xs font-bold text-emerald-800">
                  Pickup: {(offer ? offer.pickupAddress : activeTrip?.pickupAddress) || 'Bennett University'}
                </div>
              </Popup>
            </Marker>
          )}

          {/* DROPOFF MARKER */}
          {(offer?.destination || (activeTrip && tripState === 'IN_PROGRESS')) && (
            <Marker
              position={[
                (offer ? offer.destination.lat : activeTrip?.dropoff?.lat) || INDIA_GATE_LOCATION.lat,
                (offer ? offer.destination.lng : activeTrip?.dropoff?.lng) || INDIA_GATE_LOCATION.lng
              ]}
              icon={createDropoffIcon()}
            >
              <Popup>
                <div className="text-xs font-bold text-zinc-900">
                  Dropoff: {(offer ? offer.dropoffAddress : activeTrip?.dropoffAddress) || 'India Gate'}
                </div>
              </Popup>
            </Marker>
          )}

          {/* ROUTE POLYLINE */}
          {polylineCoords && polylineCoords.length > 1 && (
            <Polyline
              positions={polylineCoords}
              color={tripState === 'IN_PROGRESS' ? '#000000' : '#10b981'}
              weight={6}
              opacity={0.88}
              dashArray={tripState === 'EN_ROUTE' ? '8, 8' : undefined}
            />
          )}
        </MapContainer>

        {/* MAP FLOATING CONTROLS (RIGHT SIDE) */}
        <div className="absolute top-4 right-4 z-20 flex flex-col space-y-2">
          {/* Recenter / Follow Car */}
          <button
            onClick={() => {
              setFollowCar(true);
              setDriverPos({ ...driverPos });
            }}
            title="Recenter on your vehicle"
            className="w-10 h-10 rounded-full bg-black/85 backdrop-blur-md border border-zinc-700 shadow-xl flex items-center justify-center text-zinc-200 hover:text-white hover:bg-black transition-all"
          >
            <Crosshair className="w-5 h-5 text-emerald-400" />
          </button>

          {/* Toggle Map Layer */}
          <button
            onClick={() => setMapLayer((prev) => (prev === 'default' ? 'satellite' : 'default'))}
            title="Toggle Satellite / Standard layer"
            className="w-10 h-10 rounded-full bg-black/85 backdrop-blur-md border border-zinc-700 shadow-xl flex items-center justify-center text-zinc-200 hover:text-white transition-all"
          >
            <Layers className="w-5 h-5 text-blue-400" />
          </button>

          {/* Reset position button for testing */}
          <button
            onClick={() => {
              setDriverPos(initialDriverPos);
              setVehicleHeading(currentDriver.heading || 45);
              setWaypointIndex(0);
              setDestinationReached(false);
            }}
            title="Reset position to Bennett University start"
            className="w-10 h-10 rounded-full bg-black/85 backdrop-blur-md border border-zinc-700 shadow-xl flex items-center justify-center text-zinc-200 hover:text-white transition-all"
          >
            <RotateCcw className="w-4 h-4 text-zinc-400" />
          </button>
        </div>

        {/* FAST-FORWARD TRIP (15X SPEED) FLOATING ACTION PILL */}
        {(tripState === 'EN_ROUTE' || tripState === 'IN_PROGRESS') && (
          <div className="absolute top-4 left-4 z-20 animate-in fade-in duration-300">
            <button
              onClick={() => setIsFastForward((prev) => !prev)}
              className={`flex items-center space-x-2 px-4 py-2.5 rounded-full font-black text-xs shadow-2xl transition-all duration-200 border ${
                isFastForward
                  ? 'bg-amber-400 border-amber-300 text-black shadow-amber-400/50 scale-105 animate-pulse'
                  : 'bg-black/85 backdrop-blur-md border-zinc-700 text-white hover:bg-black hover:border-zinc-500'
              }`}
            >
              <Zap className={`w-4 h-4 ${isFastForward ? 'text-black fill-black' : 'text-amber-400 fill-amber-400'}`} />
              <span>{isFastForward ? 'FAST-FORWARD ACTIVE (15x)' : '⚡ Fast-Forward Trip (15x)'}</span>
            </button>
          </div>
        )}

        {/* RADAR FINDING TRIPS BADGE (WHEN ONLINE & IDLE) */}
        {isOnline && tripState === 'IDLE' && !offer && (
          <div className="absolute top-4 left-4 z-20 bg-black/85 backdrop-blur-md border border-zinc-800 px-4 py-2.5 rounded-full flex items-center space-x-3 shadow-xl">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
            </span>
            <span className="text-xs font-semibold text-zinc-200">
              Finding {driverBadge.label} Trips in Delhi NCR...
            </span>
          </div>
        )}

        {/* OFFLINE COVER SHIELD */}
        {!isOnline && (
          <div className="absolute inset-0 z-20 bg-zinc-950/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
            <div className="w-16 h-16 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-400 mb-4 shadow-2xl">
              <Power className="w-8 h-8 text-zinc-500" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">You are currently Offline</h2>
            <p className="text-zinc-400 text-xs max-w-xs mb-6">
              Go online to receive incoming ride offers, accept trips, and start navigation across Delhi NCR as {currentDriver.name}.
            </p>
            <button
              onClick={handleToggleOnline}
              className="bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-sm px-8 py-3.5 rounded-full shadow-lg shadow-emerald-500/20 active:scale-95 transition-all"
            >
              GO ONLINE
            </button>
          </div>
        )}
      </div>

      {/* =========================================================================
          5. STEP 1: INCOMING OFFER BOTTOM SHEET (15S STRICT TIMER)
         ========================================================================= */}
      {offer && tripState === 'IDLE' && (
        <div className="absolute inset-x-0 bottom-0 z-40 p-4 bg-gradient-to-t from-black via-black/95 to-transparent animate-in slide-in-from-bottom duration-300">
          <div className="max-w-md mx-auto bg-zinc-900 border-2 border-emerald-500/50 rounded-3xl p-5 shadow-2xl text-white">
            {/* Header: Radial timer + Fare */}
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4 mb-4">
              <div className="flex items-center space-x-3.5">
                {/* SVG Radial countdown ring */}
                <div className="relative w-16 h-16 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90">
                    <circle
                      cx="32"
                      cy="32"
                      r={radius}
                      stroke="#27272a"
                      strokeWidth="5"
                      fill="transparent"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r={radius}
                      stroke={countdownColor}
                      strokeWidth="5"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeOffset}
                      strokeLinecap="round"
                      fill="transparent"
                      className="transition-all duration-1000 ease-linear"
                    />
                  </svg>
                  <div className="absolute text-center">
                    <span className="text-base font-black tracking-tight" style={{ color: countdownColor }}>
                      {offerSecondsLeft}s
                    </span>
                  </div>
                </div>

                <div>
                  <span className="inline-block text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 px-2.5 py-0.5 rounded-full mb-1">
                    NEW RIDE OFFER
                  </span>
                  <h3 className="text-2xl font-black text-white tracking-tight">
                    ₹{(Number(offer.fare) || 682).toFixed(2)}
                  </h3>
                  <p className="text-[11px] text-zinc-400">Guaranteed upfront fare</p>
                </div>
              </div>

              <div className="text-right">
                <span className="text-xs font-bold bg-zinc-800 text-zinc-200 px-2 py-1 rounded-md border border-zinc-700">
                  {offer.tier || driverBadge.label}
                </span>
                <p className="text-[11px] text-amber-400 font-semibold mt-1.5">
                  {offer.riderName || 'Raghav'} • 4.9 ★
                </p>
              </div>
            </div>

            {/* Route Details */}
            <div className="space-y-3 mb-5 text-xs">
              <div className="flex items-start space-x-3">
                <div className="mt-1 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white shrink-0" />
                <div className="truncate">
                  <div className="text-[10px] font-bold text-zinc-400 uppercase">Pickup Location (1.2 km away)</div>
                  <div className="font-bold text-zinc-100 text-sm truncate">
                    {offer.pickupAddress || 'Bennett University'}
                  </div>
                </div>
              </div>

              <div className="flex items-start space-x-3">
                <div className="mt-1 w-3 h-3 rounded-sm bg-white border border-black shrink-0" />
                <div className="truncate">
                  <div className="text-[10px] font-bold text-zinc-400 uppercase">
                    Destination ({offer.distanceKm || 48} km trip)
                  </div>
                  <div className="font-bold text-zinc-100 text-sm truncate">
                    {offer.dropoffAddress || 'India Gate'}
                  </div>
                </div>
              </div>
            </div>

            {/* Action Buttons: DECLINE & ACCEPT */}
            <div className="grid grid-cols-3 gap-3">
              <button
                onClick={() => handleDeclineOffer(offer, false)}
                className="col-span-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold py-3.5 px-4 rounded-2xl transition-all active:scale-95 text-xs text-center border border-zinc-700"
              >
                DECLINE
              </button>
              <button
                onClick={handleAcceptOffer}
                className="col-span-2 bg-white hover:bg-zinc-100 text-black font-extrabold py-3.5 px-4 rounded-2xl shadow-xl transition-all active:scale-95 text-sm flex items-center justify-center space-x-2"
              >
                <span>ACCEPT RIDE</span>
                <ChevronRight className="w-5 h-5 stroke-[3]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          6. ACTIVE TRIP BOTTOM SHEET & NAVIGATION CONTROLS (STEP 2, 3, 4)
         ========================================================================= */}
      {tripState !== 'IDLE' && tripState !== 'COMPLETED' && activeTrip && (
        <div className="relative z-30 bg-zinc-900 border-t border-zinc-800 p-4 shadow-2xl animate-in slide-in-from-bottom duration-300">
          <div className="max-w-md mx-auto">
            {/* Passenger Information Card */}
            <div className="bg-zinc-950 rounded-2xl p-3 border border-zinc-800 mb-4 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center font-bold text-sm text-zinc-100">
                  {activeTrip.riderName?.slice(0, 2).toUpperCase() || 'RG'}
                </div>
                <div>
                  <div className="font-bold text-sm text-zinc-100">{activeTrip.riderName}</div>
                  <div className="text-xs text-amber-400 font-medium">{activeTrip.riderRating || '4.9 ★'}</div>
                </div>
              </div>

              {/* Passenger Quick Action Buttons */}
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => alert(`Calling passenger at ${activeTrip.riderPhone || '+91 98765 43210'}`)}
                  title="Call passenger"
                  className="w-9 h-9 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300 transition-all active:scale-95"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  onClick={() => alert(`Opening chat with ${activeTrip.riderName}`)}
                  title="Send message to passenger"
                  className="w-9 h-9 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300 transition-all active:scale-95"
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
                <button
                  onClick={() => alert('Uber Driver Safety Toolkit: 24/7 Incident Support & Live GPS location sharing is active.')}
                  title="Safety toolkit"
                  className="w-9 h-9 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 flex items-center justify-center text-blue-400 transition-all active:scale-95"
                >
                  <Shield className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* STEP 3: OTP PIN VERIFICATION BOX (FIXED WITH AUTO-FILL & EXACT RIDER PIN MATCH) */}
            {tripState === 'ARRIVED' && (
              <div className="bg-zinc-950 border border-amber-500/40 rounded-2xl p-4 mb-4 shadow-lg">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-zinc-200 flex items-center space-x-1.5">
                    <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Enter Rider's 4-Digit PIN to Start (PIN: {requiredOtp})</span>
                  </span>
                  <span className="text-xs font-black text-amber-400 bg-amber-400/10 border border-amber-400/30 px-2 py-0.5 rounded font-mono shrink-0">
                    PIN: {requiredOtp}
                  </span>
                </div>

                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="••••"
                    value={otpInput}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                      setOtpInput(val);
                      setOtpError(false);
                    }}
                    className={`w-full bg-zinc-900 border ${
                      otpError ? 'border-rose-500 text-rose-300' : 'border-zinc-700 text-white'
                    } rounded-xl px-4 py-3 text-center text-2xl font-black tracking-[0.5em] focus:outline-none focus:border-emerald-400 transition-all font-mono`}
                  />
                </div>

                {otpError && (
                  <p className="text-rose-400 text-[11px] font-semibold mt-2 flex items-center space-x-1">
                    <AlertCircle className="w-3.5 h-3.5 inline mr-1 shrink-0" />
                    <span>Incorrect PIN. Please enter the 4-digit PIN given to you verbally by the rider.</span>
                  </p>
                )}
              </div>
            )}

            {/* STEP 2 ACTION BUTTON: ARRIVED AT PICKUP */}
            {tripState === 'EN_ROUTE' && (
              <button
                onClick={handleArrivedAtPickup}
                className="w-full bg-white hover:bg-zinc-100 text-black font-extrabold py-4 px-6 rounded-2xl shadow-xl transition-all active:scale-98 text-sm flex items-center justify-center space-x-2"
              >
                <span>ARRIVED AT PICKUP</span>
                <ChevronRight className="w-5 h-5 stroke-[3]" />
              </button>
            )}

            {/* STEP 3 ACTION BUTTON: VERIFY & START TRIP */}
            {tripState === 'ARRIVED' && (
              <button
                onClick={handleVerifyAndStartTrip}
                className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-4 px-6 rounded-2xl shadow-xl transition-all active:scale-98 text-sm flex items-center justify-center space-x-2"
              >
                <span>VERIFY & START TRIP</span>
                <ChevronRight className="w-5 h-5 stroke-[3]" />
              </button>
            )}

            {/* STEP 4 ACTION BUTTON: COMPLETE TRIP */}
            {tripState === 'IN_PROGRESS' && (
              <button
                onClick={handleCompleteTrip}
                className={`w-full font-black py-4 px-6 rounded-2xl shadow-xl transition-all active:scale-98 text-sm flex items-center justify-center space-x-2 ${
                  destinationReached
                    ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                    : 'bg-zinc-100 hover:bg-white text-black'
                }`}
              >
                <span>COMPLETE TRIP</span>
                <CheckCircle2 className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          7. STEP 5: TRIP COMPLETED CELEBRATION MODAL (WITH WORKING RESET BUTTON)
         ========================================================================= */}
      {tripState === 'COMPLETED' && celebrationData && (
        <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-6 animate-in fade-in duration-300">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl relative">
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-4 border border-emerald-500/30">
              <Sparkles className="w-8 h-8" />
            </div>

            <span className="text-[11px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 px-3 py-1 rounded-full">
              TRIP COMPLETED!
            </span>

            <h3 className="text-3xl font-black text-white mt-3 mb-1">
              +₹{celebrationData.amount.toFixed(2)}
            </h3>
            <p className="text-zinc-400 text-xs mb-6">Added to your daily driver wallet</p>

            <div className="bg-zinc-950 rounded-2xl p-4 text-left space-y-2 mb-6 border border-zinc-800 text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Rider:</span>
                <span className="font-semibold text-zinc-200">{celebrationData.rider}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Distance Traveled:</span>
                <span className="font-semibold text-zinc-200">{celebrationData.distance || 48} km</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Base Fare:</span>
                <span className="text-zinc-200">₹{(celebrationData.amount * 0.25).toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Distance & Time Fare:</span>
                <span className="text-zinc-200">₹{(celebrationData.amount * 0.75).toFixed(2)}</span>
              </div>
              <div className="pt-2 border-t border-zinc-800 flex justify-between font-bold text-white">
                <span>Total Payout:</span>
                <span className="text-emerald-400 text-sm">₹{celebrationData.amount.toFixed(2)}</span>
              </div>
            </div>

            {/* ACTION BUTTONS: FIND NEXT TRIP / RESET & GO OFFLINE */}
            <div className="space-y-2">
              <button
                onClick={() => handleDismissCelebration(false)}
                className="w-full bg-white hover:bg-zinc-200 text-black font-extrabold py-3.5 px-6 rounded-2xl shadow-xl transition-all active:scale-98 text-sm flex items-center justify-center space-x-2"
              >
                <span>FIND NEXT TRIP</span>
                <ChevronRight className="w-4 h-4 stroke-[3]" />
              </button>
              <button
                onClick={() => handleDismissCelebration(true)}
                className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold py-2.5 px-6 rounded-xl transition-all active:scale-98 text-xs flex items-center justify-center space-x-1.5"
              >
                <Power className="w-3.5 h-3.5 text-rose-400" />
                <span>GO OFFLINE / FIND NEXT TRIP</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          8. DRIVER RIDE / TRIP HISTORY MODAL
         ========================================================================= */}
      {showTripHistory && (
        <div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="bg-zinc-900 border border-zinc-700/80 rounded-3xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between shrink-0 bg-zinc-950">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center border border-blue-500/30">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">
                    Driver Trip History
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Past completed trips for {currentDriver.name}
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-full">
                  {tripHistory.length} Trips
                </span>
                <button
                  onClick={() => setShowTripHistory(false)}
                  className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white flex items-center justify-center transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body: Itemized Trip List */}
            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              {tripHistory.length === 0 ? (
                <div className="text-center py-12 text-zinc-500 text-xs">
                  <FileText className="w-10 h-10 mx-auto mb-2 opacity-40" />
                  No completed trips recorded yet.
                </div>
              ) : (
                tripHistory.map((trip) => {
                  const badge = getTierBadge(trip.tier || 'uber_go');
                  return (
                    <div
                      key={trip.id}
                      className="bg-zinc-950 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-3.5 space-y-2.5 transition-all shadow-sm"
                    >
                      {/* Top row: Date/time + Fare */}
                      <div className="flex items-center justify-between border-b border-zinc-800/60 pb-2">
                        <div className="flex items-center space-x-2 text-[11px]">
                          <span className="font-bold text-zinc-300">{trip.date} • {trip.time}</span>
                          <span className="text-zinc-600">•</span>
                          <span className={`text-[10px] font-bold px-2 py-0.2 rounded border ${badge.bg} ${badge.text} ${badge.border}`}>
                            {trip.tier || badge.label}
                          </span>
                        </div>
                        <div className="text-sm font-black text-emerald-400">
                          +₹{Number(trip.fare).toFixed(2)}
                        </div>
                      </div>

                      {/* Route Details */}
                      <div className="space-y-1.5 text-xs">
                        <div className="flex items-start space-x-2.5">
                          <div className="mt-1 w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          <div className="text-zinc-300 font-medium truncate">{trip.pickup}</div>
                        </div>
                        <div className="flex items-start space-x-2.5">
                          <div className="mt-1 w-2 h-2 rounded-sm bg-white shrink-0" />
                          <div className="text-zinc-300 font-medium truncate">{trip.dropoff}</div>
                        </div>
                      </div>

                      {/* Bottom row: Rider & Payment status */}
                      <div className="flex items-center justify-between pt-1 text-[11px] text-zinc-400">
                        <div className="flex items-center space-x-1.5">
                          <span>Rider:</span>
                          <span className="font-semibold text-zinc-200">{trip.riderName}</span>
                          <span className="text-zinc-600">•</span>
                          <span className="text-zinc-400">{trip.payment || 'Online'}</span>
                        </div>
                        <span className="flex items-center space-x-1 text-emerald-400 font-bold text-[10px]">
                          <CheckCircle className="w-3 h-3" />
                          <span>Completed</span>
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950 flex items-center justify-between shrink-0">
              <div className="text-xs text-zinc-400">
                Total Earned: <span className="font-bold text-emerald-400">₹{dailyEarnings.toFixed(2)}</span>
              </div>
              <button
                onClick={() => setShowTripHistory(false)}
                className="bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

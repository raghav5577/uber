import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  MapPin,
  Navigation,
  Car,
  ShieldCheck,
  Star,
  Clock,
  CreditCard,
  ArrowRight,
  ArrowLeft,
  Search,
  X,
  Phone,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  ArrowLeftRight,
  User,
  Radio,
  Sparkles,
  ChevronDown,
  ChevronRight,
  LocateFixed,
  Crosshair,
  Gauge,
  Share2,
  ShieldAlert,
  FastForward,
  Flag,
  History,
  RotateCcw,
  Check,
  Tag,
  Calendar,
  Package,
  Briefcase,
  Home,
  Grid,
  Info,
  Loader2
} from 'lucide-react';
import { LOCATIONS, VEHICLE_TIERS } from '../constants/locations';
import { FLEET_DRIVERS, RIDERS, getDriverForTier, getDriversForTier, getDriverById } from '../constants/fleet';
import { searchLocations, searchLocalLocations, reverseGeocode } from '../services/geocoding';
import { saveActiveTrip, getActiveTrip, getRideHistory, addRideToHistory } from '../services/auth';
import {
  getFareEstimate,
  requestRide,
  getRideDetails,
  createRideWebSocket,
  creditDriverTripEarnings,
  syncRemoteActiveTrip,
  deleteRemoteActiveTrip
} from '../services/api';
import { playRideStartedChime } from '../services/sound';
import ActiveCallModal from './ActiveCallModal';
import ActiveChatModal from './ActiveChatModal';
import {
  registerCommsWebSocket,
  initiateVoiceCall,
  getActiveCallState
} from '../services/tripComms';

// --- Custom Leaflet DivIcons (Zero 404 asset bugs, sharp high-DPI rendering) ---

const createPickupIcon = () =>
  L.divIcon({
    className: 'custom-leaflet-icon pickup-marker',
    html: `
      <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 34px; height: 34px;">
        <span style="position: absolute; width: 32px; height: 32px; border-radius: 9999px; background: rgba(6, 193, 103, 0.4); animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></span>
        <div style="position: relative; width: 24px; height: 24px; background: #000000; border: 3px solid #06C167; border-radius: 9999px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.45);">
          <div style="width: 7px; height: 7px; background: #ffffff; border-radius: 9999px;"></div>
        </div>
      </div>
    `,
    iconSize: [34, 34],
    iconAnchor: [17, 17]
  });

const createDropoffIcon = () =>
  L.divIcon({
    className: 'custom-leaflet-icon dropoff-marker',
    html: `
      <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 34px; height: 34px;">
        <div style="position: relative; width: 22px; height: 22px; background: #000000; border: 3px solid #ffffff; border-radius: 5px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.45);">
          <div style="width: 7px; height: 7px; background: #06C167; border-radius: 1px;"></div>
        </div>
      </div>
    `,
    iconSize: [34, 34],
    iconAnchor: [17, 17]
  });

const createCarIcon = (bearing = 0, isMoving = false, vehicleType = 'car') => {
  const isAuto = vehicleType === 'auto';
  const isMoto = vehicleType === 'moto';
  return L.divIcon({
    className: 'custom-leaflet-icon car-marker',
    html: `
      <div style="
        position: relative; 
        width: 48px; 
        height: 48px; 
        display: flex; 
        align-items: center; 
        justify-content: center;
        transform: rotate(${bearing}deg); 
        transition: transform 0.25s linear, filter 0.2s ease;
        filter: drop-shadow(0 6px 14px rgba(0,0,0,0.45));
      ">
        <div style="
          width: 38px; 
          height: 38px; 
          background: ${isAuto ? '#059669' : isMoto ? '#2563eb' : '#000000'}; 
          border: 2.5px solid #ffffff; 
          border-radius: 9999px; 
          display: flex; 
          align-items: center; 
          justify-content: center;
          box-shadow: 0 0 0 2px rgba(0,0,0,0.3);
        ">
          ${isAuto ? `
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FDE047" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 11h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z"/>
              <path d="M7 11V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v5"/>
              <circle cx="6.5" cy="19.5" r="2.5"/>
              <circle cx="17.5" cy="19.5" r="2.5"/>
              <path d="M12 4v7"/>
            </svg>
          ` : isMoto ? `
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="5" cy="16" r="3"/>
              <circle cx="19" cy="16" r="3"/>
              <path d="M12 16h3l3-7h-4l-2 4h-3l-2-4H3"/>
            </svg>
          ` : `
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9C2.1 11.1 2 11.5 2 12v4c0 .6.4 1 1 1h2"/>
              <circle cx="7" cy="17" r="2"/>
              <path d="M9 17h6"/>
              <circle cx="17" cy="17" r="2"/>
            </svg>
          `}
        </div>
        ${isMoving ? '<span style="position: absolute; top: -3px; width: 8px; height: 8px; background: #06C167; border: 1.5px solid white; border-radius: 9999px; box-shadow: 0 0 6px #06C167;"></span>' : ''}
      </div>
    `,
    iconSize: [48, 48],
    iconAnchor: [24, 24]
  });
};

const createNearbyCarIcon = (vehicleType = 'car', etaText = null, isSelected = false) => {
  const isAuto = vehicleType === 'auto';
  const isMoto = vehicleType === 'moto';
  const bgColor = isAuto ? '#047857' : isMoto ? '#1d4ed8' : '#000000';
  const borderColor = isAuto ? '#34d399' : isMoto ? '#93c5fd' : '#ffffff';

  return L.divIcon({
    className: 'custom-leaflet-icon nearby-car-marker',
    html: `
      <div style="position: relative; display: flex; flex-direction: column; align-items: center;">
        ${etaText ? `
          <div style="
            position: absolute;
            top: -24px;
            background: #000000;
            color: #ffffff;
            font-size: 10px;
            font-weight: 800;
            padding: 2.5px 7px;
            border-radius: 9999px;
            white-space: nowrap;
            box-shadow: 0 2px 8px rgba(0,0,0,0.5);
            border: 1.5px solid rgba(255,255,255,0.4);
            letter-spacing: 0.3px;
            z-index: 10;
          ">
            ${etaText}
          </div>
        ` : ''}
        <div style="
          width: 32px; 
          height: 32px; 
          background: ${bgColor}; 
          border: ${isAuto ? '2px solid #34d399' : isMoto ? '2px solid #93c5fd' : '2.5px solid #ffffff'}; 
          border-radius: 9999px; 
          display: flex; 
          align-items: center; 
          justify-content: center;
          box-shadow: 0 4px 12px rgba(0,0,0,0.45);
          ${isSelected ? 'transform: scale(1.1); box-shadow: 0 0 0 2.5px rgba(255,255,255,0.9), 0 4px 14px rgba(0,0,0,0.6);' : ''}
        ">
          ${isAuto ? `
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 11h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z"/>
              <path d="M7 11V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v5"/>
              <circle cx="6.5" cy="19.5" r="2.5"/>
              <circle cx="17.5" cy="19.5" r="2.5"/>
            </svg>
          ` : isMoto ? `
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="5" cy="16" r="3"/>
              <circle cx="19" cy="16" r="3"/>
              <path d="M12 16h3l3-7h-4l-2 4h-3l-2-4H3"/>
            </svg>
          ` : `
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9C2.1 11.1 2 11.5 2 12v4c0 .6.4 1 1 1h2"/>
              <circle cx="7" cy="17" r="2"/>
              <path d="M9 17h6"/>
              <circle cx="17" cy="17" r="2"/>
            </svg>
          `}
        </div>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });
};

// Clean empty default ride history for new accounts
const DEFAULT_RIDE_HISTORY = [];

// Reference Popular/Recent Destinations
const POPULAR_DESTINATIONS = [
  {
    id: 'alpha_2_market',
    name: 'Alpha 2 Main Market',
    address: 'Block F, Sector Alpha II, Greater Noida',
    lat: 28.4735,
    lng: 77.5132
  },
  {
    id: 'stringing_shop',
    name: 'The stringing shop/sports shop',
    address: 'C-263, P3 Rd, Block C, Phi III, Greater Noida',
    lat: 28.4682,
    lng: 77.5255
  },
  {
    id: 'pari_chowk',
    name: 'Pari Chowk Metro Station',
    address: 'Knowledge Park I, Greater Noida',
    lat: 28.4635,
    lng: 77.5188
  },
  {
    id: 'grand_venice',
    name: 'The Grand Venice Mall',
    address: 'Pari Chowk, Greater Noida',
    lat: 28.4611,
    lng: 77.5290
  },
  {
    id: 'cp',
    name: 'Connaught Place',
    address: 'Inner Circle, New Delhi',
    lat: 28.6315,
    lng: 77.2167
  },
  {
    id: 'india_gate',
    name: 'India Gate',
    address: 'Rajpath, New Delhi',
    lat: 28.6129,
    lng: 77.2295
  }
];

// Category chips for "For you" section on Welcome Screen
const FOR_YOU_CATEGORIES = [
  {
    id: 'uber_go',
    name: 'Uber Go',
    tag: 'Affordable',
    icon: Car,
    bg: 'bg-neutral-800'
  },
  {
    id: 'bike_saver',
    name: 'Moto / Bike',
    tag: 'Fastest',
    icon: Navigation,
    bg: 'bg-neutral-800'
  },
  {
    id: 'uber_auto',
    name: 'Auto',
    tag: 'Doorstep',
    icon: Sparkles,
    bg: 'bg-neutral-800'
  },
  {
    id: 'uber_premier',
    name: 'Premier',
    tag: 'Top-rated',
    icon: ShieldCheck,
    bg: 'bg-neutral-800'
  }
];

// --- Mathematical & Navigational Helpers ---

function calculateBearing(startLat, startLng, endLat, endLng) {
  const dLng = ((endLng - startLng) * Math.PI) / 180;
  const lat1 = (startLat * Math.PI) / 180;
  const lat2 = (endLat * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  let brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

function haversineDistanceKm(p1, p2) {
  const R = 6371;
  const dLat = ((p2.lat - p1.lat) * Math.PI) / 180;
  const dLng = ((p2.lng - p1.lng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((p1.lat * Math.PI) / 180) *
      Math.cos((p2.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return +(2 * R * Math.asin(Math.sqrt(a))).toFixed(2);
}

// Dense NCR Road Network Waypoint Interpolation for authentic road tracing
function interpolateLine(p1, p2, count = 8) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    pts.push([
      +(p1[0] + (p2[0] - p1[0]) * t).toFixed(6),
      +(p1[1] + (p2[1] - p1[1]) * t).toFixed(6)
    ]);
  }
  return pts;
}

// Key arterial road network corridors in Greater Noida & NCR (Kasna Road, Pari Chowk, Commercial Belt, Noida Expressway)
const NCR_ROAD_NETWORK = [
  [28.45064, 77.58392], // Bennett Gate
  [28.45220, 77.57550], // TechZone 2 Service Road
  [28.45450, 77.56100], // Knowledge Park Kasna Road
  [28.45780, 77.54200], // GBU Main Gate
  [28.46100, 77.52800], // Ansal Golf Links Crossing
  [28.46350, 77.51880], // Pari Chowk Roundabout
  [28.46750, 77.51680], // Alpha 1 Metro
  [28.47050, 77.51520], // Sector Alpha 1
  [28.47350, 77.51320], // Sector Alpha 2 Market
  [28.47500, 77.50200], // Sector 148 Metro
  [28.49800, 77.47200], // Sector 142 Advant Navis
  [28.52000, 77.43200], // Sector 137 Metro
  [28.54400, 77.38800], // Sector 128 Jaypee
  [28.56400, 77.33400]  // Botanical Garden / Noida Sector 18
];

function generateRoadSnappedRoute(start, end) {
  if (!start?.lat || !end?.lat) return [];

  const startPt = [start.lat, start.lng];
  const endPt = [end.lat, end.lng];

  // Find nearest network nodes
  let nearestStartIdx = 0;
  let minDistStart = Infinity;
  NCR_ROAD_NETWORK.forEach((node, idx) => {
    const d = Math.hypot(node[0] - startPt[0], node[1] - startPt[1]);
    if (d < minDistStart) {
      minDistStart = d;
      nearestStartIdx = idx;
    }
  });

  let nearestEndIdx = 0;
  let minDistEnd = Infinity;
  NCR_ROAD_NETWORK.forEach((node, idx) => {
    const d = Math.hypot(node[0] - endPt[0], node[1] - endPt[1]);
    if (d < minDistEnd) {
      minDistEnd = d;
      nearestEndIdx = idx;
    }
  });

  const fullNodes = [startPt];

  if (nearestStartIdx !== nearestEndIdx) {
    const step = nearestStartIdx < nearestEndIdx ? 1 : -1;
    for (let i = nearestStartIdx; i !== nearestEndIdx; i += step) {
      fullNodes.push(NCR_ROAD_NETWORK[i]);
    }
    fullNodes.push(NCR_ROAD_NETWORK[nearestEndIdx]);
  } else {
    fullNodes.push(NCR_ROAD_NETWORK[nearestStartIdx]);
  }

  fullNodes.push(endPt);

  // Interpolate densely along road vectors
  const dense = [];
  for (let i = 0; i < fullNodes.length - 1; i++) {
    const seg = interpolateLine(fullNodes[i], fullNodes[i + 1], 8);
    if (i > 0) seg.shift();
    dense.push(...seg);
  }

  return dense;
}

// Multi-endpoint OSRM highway & street router
async function fetchOsrmRoadRoute(start, end) {
  if (!start?.lat || !start?.lng || !end?.lat || !end?.lng) return null;
  const urls = [
    `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson`,
    `https://routing.openstreetmap.de/routed-car/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson`
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const data = await res.json();
        if (data.routes && data.routes[0]?.geometry?.coordinates?.length > 1) {
          return data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        }
      }
    } catch (_) {
      // try next endpoint
    }
  }
  return null;
}

// Alias for backwards compatibility
const generateWaypoints = (start, end) => generateRoadSnappedRoute(start, end);

function calculateStandardFare(distanceKm, etaMinutes) {
  return Math.round(30 + distanceKm * 12 + etaMinutes * 1.5);
}

// Map bounds controller to keep ride elements smoothly framed
function MapBoundsController({ pickup, dropoff, driverPos, isOnTrip }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    try {
      const markers = [];
      if (isOnTrip && driverPos?.lat && driverPos?.lng) {
        markers.push([driverPos.lat, driverPos.lng]);
        if (dropoff?.lat && dropoff?.lng) markers.push([dropoff.lat, dropoff.lng]);
      } else {
        if (pickup?.lat && pickup?.lng) markers.push([pickup.lat, pickup.lng]);
        if (dropoff?.lat && dropoff?.lng) markers.push([dropoff.lat, dropoff.lng]);
        if (driverPos?.lat && driverPos?.lng) markers.push([driverPos.lat, driverPos.lng]);
      }

      if (markers.length > 1) {
        const bounds = L.latLngBounds(markers);
        map.fitBounds(bounds, {
          padding: [75, 75],
          maxZoom: 15,
          animate: true,
          duration: 1.0
        });
      } else if (markers.length === 1) {
        map.setView(markers[0], 14, { animate: true });
      }
    } catch (err) {
      console.warn('[MapBounds] fitBounds error:', err);
    }
  }, [map, pickup?.lat, pickup?.lng, dropoff?.lat, dropoff?.lng, driverPos?.lat, driverPos?.lng, isOnTrip]);

  return null;
}

// Click anywhere on map to drop pickup or dropoff pin
function MapClickHandler({ mapPickMode, onLocationPicked }) {
  useMapEvents({
    async click(e) {
      if (!mapPickMode) return;
      const { lat, lng } = e.latlng;
      const geo = await reverseGeocode(lat, lng);
      onLocationPicked(mapPickMode, geo);
    }
  });
  return null;
}

// --- Main RiderView Component ---

export default function RiderView({
  showHeader = false,
  token = '',
  riderId = null,
  activeRider: propActiveRider = null,
  isAuthenticated: propIsAuthenticated = false,
  onRiderChange = null,
  rideState = null,
  onRideCreated = null,
  onRideCompleted = null,
  onRideReset = null,
  driverLocation = null,
  onTripStateChange = null,
  initialPickupName = null,
  initialDropoffName = null
}) {
  const navigate = useNavigate();
  const isUserLoggedIn = Boolean(propActiveRider || propIsAuthenticated);

  // Active Rider profile state
  const [selectedRider, setSelectedRider] = useState(() => {
    if (propActiveRider) return propActiveRider;
    return null;
  });
  const [riderDropdownOpen, setRiderDropdownOpen] = useState(false);

  // Sync propActiveRider if parent updates it
  useEffect(() => {
    setSelectedRider(propActiveRider || null);
  }, [propActiveRider]);

  const handleSelectRiderProfile = (rider) => {
    setSelectedRider(rider);
    setRiderDropdownOpen(false);
    onRiderChange?.(rider);
  };

  // Canonical active rider derived from selected profile or prop
  const activeRider = selectedRider || propActiveRider;

  // Helper to reliably resolve a location by name (from query params, presets, or local registry)
  const resolveLocationByName = (name) => {
    if (!name || typeof name !== 'string') return null;
    const trimmed = name.trim();
    if (!trimmed) return null;
    const inLoc = LOCATIONS.find(
      (l) => l.name.toLowerCase().includes(trimmed.toLowerCase()) || trimmed.toLowerCase().includes(l.name.toLowerCase())
    );
    if (inLoc) return inLoc;
    const inPop = POPULAR_DESTINATIONS.find(
      (p) => p.name.toLowerCase().includes(trimmed.toLowerCase()) || trimmed.toLowerCase().includes(p.name.toLowerCase())
    );
    if (inPop) return inPop;
    const inLocal = searchLocalLocations(trimmed);
    if (inLocal && inLocal.length > 0) return inLocal[0];
    return {
      id: `custom_${Date.now()}`,
      name: trimmed,
      address: `${trimmed}, Greater Noida / NCR`,
      lat: 28.5355,
      lng: 77.3910
    };
  };

  // Safe location normalizer preventing any NaN/undefined coordinates from breaking Leaflet
  const normalizeLocation = (loc) => {
    if (!loc) return null;
    if (typeof loc === 'string') return resolveLocationByName(loc) || LOCATIONS[0];
    if (typeof loc.lat === 'number' && typeof loc.lng === 'number') return loc;
    if (loc.name) return resolveLocationByName(loc.name) || LOCATIONS[0];
    return LOCATIONS[0];
  };

  // Active ride state initialized from props or persisted activeTrip
  const initialTrip = rideState || getActiveTrip();

  // Pickup & Dropoff State with query param resolution
  const [pickup, setPickup] = useState(() => {
    if (initialPickupName) {
      const p = resolveLocationByName(initialPickupName);
      if (p) return p;
    }
    const candidate = initialTrip?.pickup || initialTrip?.source;
    if (candidate) return normalizeLocation(candidate);
    return LOCATIONS[0];
  });

  const [dropoff, setDropoff] = useState(() => {
    if (initialDropoffName) {
      const d = resolveLocationByName(initialDropoffName);
      if (d) return d;
    }
    const candidate = initialTrip?.dropoff || initialTrip?.destination;
    if (candidate) return normalizeLocation(candidate);
    return null;
  });

  const [pickupText, setPickupText] = useState(() => (pickup ? pickup.name : LOCATIONS[0].name));
  const [dropoffText, setDropoffText] = useState(() => (dropoff ? dropoff.name : ''));

  // Seamless Auth Redirect Helper preserving pickup and dropoff
  const handleRequireLogin = () => {
    const params = new URLSearchParams();
    if (pickup?.name) params.set('pickup', pickup.name);
    if (dropoff?.name) params.set('dropoff', dropoff.name);
    const qs = params.toString();
    const returnPath = `/ride${qs ? `?${qs}` : ''}`;
    navigate(`/login?redirect=${encodeURIComponent(returnPath)}`);
  };

  // Sync if initial props change
  useEffect(() => {
    if (initialPickupName) {
      const p = resolveLocationByName(initialPickupName);
      if (p) {
        setPickup(p);
        setPickupText(p.name);
      }
    }
    if (initialDropoffName) {
      const d = resolveLocationByName(initialDropoffName);
      if (d) {
        setDropoff(d);
        setDropoffText(d.name);
      }
    }
  }, [initialPickupName, initialDropoffName]);
  const [pickupSuggestions, setPickupSuggestions] = useState([]);
  const [dropoffSuggestions, setDropoffSuggestions] = useState([]);
  const [isSearchingPickup, setIsSearchingPickup] = useState(false);
  const [isSearchingDropoff, setIsSearchingDropoff] = useState(false);
  const [mapPickMode, setMapPickMode] = useState(null); // null | 'pickup' | 'dropoff'

  // Pickup Selection Modal state (Change source location from header pill)
  const [showPickupModal, setShowPickupModal] = useState(false);
  const [pickupSearchQuery, setPickupSearchQuery] = useState('');
  const [pickupModalSuggestions, setPickupModalSuggestions] = useState([]);
  const [isSearchingPickupModal, setIsSearchingPickupModal] = useState(false);
  const pickupModalInputRef = useRef(null);

  useEffect(() => {
    if (showPickupModal) {
      setTimeout(() => {
        pickupModalInputRef.current?.focus();
      }, 80);
    }
  }, [showPickupModal]);

  const handlePickupModalSearch = (val) => {
    setPickupSearchQuery(val);
    if (!val || val.trim().length < 2) {
      setPickupModalSuggestions([]);
      setIsSearchingPickupModal(false);
      return;
    }
    setIsSearchingPickupModal(true);
    const instant = searchLocalLocations(val, dropoff);
    if (instant.length > 0) {
      setPickupModalSuggestions(instant);
    }
    if (pickupSearchTimeoutRef.current) {
      clearTimeout(pickupSearchTimeoutRef.current);
    }
    pickupSearchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(val, dropoff);
        if (results && results.length > 0) {
          setPickupModalSuggestions(results);
        }
      } catch (err) {
        console.warn('[Modal Pickup Search Error]:', err);
      } finally {
        setIsSearchingPickupModal(false);
      }
    }, 200);
  };

  const handleChoosePickupLocation = (loc) => {
    if (!loc) return;
    handleSelectPickup(loc);
    try {
      localStorage.setItem('uber_current_pickup', loc.name);
    } catch (_) {}
    setShowPickupModal(false);
    setPickupSearchQuery('');
    setPickupModalSuggestions([]);
  };

  const handleUseGpsLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const lat = position.coords.latitude;
          const lng = position.coords.longitude;
          try {
            const geo = await reverseGeocode(lat, lng);
            if (geo && geo.name) {
              handleChoosePickupLocation(geo);
              return;
            }
          } catch (_) {}
          handleChoosePickupLocation({
            id: 'current_gps',
            name: 'Current Location',
            address: `${lat.toFixed(4)}, ${lng.toFixed(4)} (GPS Location)`,
            lat,
            lng
          });
        },
        () => {
          handleChoosePickupLocation(LOCATIONS[0]);
        },
        { timeout: 5000 }
      );
    } else {
      handleChoosePickupLocation(LOCATIONS[0]);
    }
  };

  // Service tab on Welcome screen: 'uber' | 'parcel' | 'outstation'
  const [serviceTab, setServiceTab] = useState('uber');

  // Bottom navigation tab: 'home' | 'services' | 'activity' | 'account'
  const [navTab, setNavTab] = useState('home');

  // Selected vehicle tier (default 'uber_go' for cars matching Uber standard)
  const [selectedTierId, setSelectedTierId] = useState('uber_go');

  // Fare estimation state
  const [fareData, setFareData] = useState(null);
  const [estimatingFare, setEstimatingFare] = useState(false);
  const [fareError, setFareError] = useState(null);

  // Active ride state: null | 'requested' | 'accepted' | 'in_progress' | 'completed' | 'no-driver-found'
  const [currentRide, setCurrentRide] = useState(() => initialTrip);
  const [requestingRide, setRequestingRide] = useState(false);

  // Driver details & trip simulation state
  const [driverInfo, setDriverInfo] = useState(() => {
    if (initialTrip?.driver) return initialTrip.driver;
    if (initialTrip?.driverId) return getDriverById(initialTrip.driverId);
    return null;
  });
  const [ridePin, setRidePin] = useState(() => initialTrip?.pin || initialTrip?.otp || '4821');
  const [tripSubStatus, setTripSubStatus] = useState(() => {
    if (initialTrip?.status === 'in_progress') return 'on_trip';
    if (initialTrip?.status === 'arrived') return 'arrived';
    return 'arriving';
  });
  const [carPosition, setCarPosition] = useState(() => initialTrip?.carPosition || null);
  const [carBearing, setCarBearing] = useState(() => initialTrip?.carBearing || 0);

  // Live in-trip telemetry initialized directly from continuous stored progress
  const [routeCoordinates, setRouteCoordinates] = useState(() => initialTrip?.routeCoordinates || []);
  const [routeIndex, setRouteIndex] = useState(() => initialTrip?.routeIndex || 0);
  const [routeProgress, setRouteProgress] = useState(() => initialTrip?.routeProgress || 0); // 0% -> 100%
  const [liveSpeedKmh, setLiveSpeedKmh] = useState(() => initialTrip?.liveSpeedKmh || 45);
  const [remainingMinutes, setRemainingMinutes] = useState(() => initialTrip?.remainingMinutes || 18);
  const [remainingDistanceKm, setRemainingDistanceKm] = useState(() => initialTrip?.remainingDistanceKm || 9.5);

  // WebSocket state
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef(null);

  // Animation interval refs
  const arrivalIntervalRef = useRef(null);
  const tripIntervalRef = useRef(null);
  const isFastForwardingRef = useRef(false);

  // Search debounce refs
  const dropoffSearchTimeoutRef = useRef(null);
  const abortControllerRef = useRef(null);
  const pickupSearchTimeoutRef = useRef(null);

  // UI state
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [showRideStartedModal, setShowRideStartedModal] = useState(false);
  const hasTriggeredRideStartedRef = useRef(false);
  const [showCompletedModal, setShowCompletedModal] = useState(false);
  const [hasPaid, setHasPaid] = useState(false);
  const [rating, setRating] = useState(5);
  const [selectedTip, setSelectedTip] = useState(0);
  const [feedbackTags, setFeedbackTags] = useState([]);
  const [callState, setCallState] = useState(() => getActiveCallState());
  const [showShareToast, setShowShareToast] = useState(false);
  const [showCallToast, setShowCallToast] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    const handleCallState = (e) => setCallState(e.detail);
    window.addEventListener('uber_call_state_changed', handleCallState);
    return () => window.removeEventListener('uber_call_state_changed', handleCallState);
  }, []);

  // Ride History Modal state (Strictly isolated by rider account ID)
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);

  const rideHistory = useMemo(() => {
    if (!activeRider?.id) return [];
    return getRideHistory(activeRider.id);
  }, [activeRider?.id, historyVersion]);

  useEffect(() => {
    const handleHistUpdate = () => setHistoryVersion((v) => v + 1);
    window.addEventListener('uber_history_updated', handleHistUpdate);
    return () => window.removeEventListener('uber_history_updated', handleHistUpdate);
  }, []);

  // Selected vehicle tier object
  const selectedTier = useMemo(
    () => VEHICLE_TIERS.find((t) => t.id === selectedTierId) || VEHICLE_TIERS[0],
    [selectedTierId]
  );

  // Dynamic Geocoding Search for Pickup with Debounce & Instant Local Search
  const handlePickupSearch = (val) => {
    setPickupText(val);

    if (pickupSearchTimeoutRef.current) {
      clearTimeout(pickupSearchTimeoutRef.current);
    }

    if (!val || val.trim().length < 2) {
      setPickupSuggestions([]);
      setIsSearchingPickup(false);
      return;
    }

    setIsSearchingPickup(true);

    // 1. Instant local search in 0ms
    const instant = searchLocalLocations(val, dropoff);
    if (instant.length > 0) {
      setPickupSuggestions(instant);
    }

    // 2. Debounced online search
    pickupSearchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(val, dropoff);
        if (results && results.length > 0) {
          setPickupSuggestions(results);
        }
      } catch (err) {
        console.warn('[Search Pickup Error]:', err);
      } finally {
        setIsSearchingPickup(false);
      }
    }, 250);
  };

  // Dynamic Geocoding Search for Dropoff with Instant Local (0ms) + Debounced Online Geocoding
  const handleDropoffSearch = (val) => {
    setDropoffText(val);

    if (dropoffSearchTimeoutRef.current) {
      clearTimeout(dropoffSearchTimeoutRef.current);
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    if (!val || val.trim().length < 2) {
      setDropoffSuggestions([]);
      setIsSearchingDropoff(false);
      return;
    }

    setIsSearchingDropoff(true);

    // 1. Instant local match in 0ms (societies like Antriksh, Gaur City, Jaypee, etc.)
    const instantLocal = searchLocalLocations(val, pickup);
    if (instantLocal.length > 0) {
      setDropoffSuggestions(instantLocal);
    }

    // 2. Debounced online geocoding (Photon + OSM fallback)
    const controller = new AbortController();
    abortControllerRef.current = controller;

    dropoffSearchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(val, pickup, controller.signal);
        if (results && results.length > 0) {
          setDropoffSuggestions(results);
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.warn('[Search Dropoff Error]:', err);
        }
      } finally {
        setIsSearchingDropoff(false);
      }
    }, 250);
  };

  const handleSelectPickup = (loc) => {
    setPickup(loc);
    setPickupText(loc.name);
    setPickupSuggestions([]);
    setIsSearchingPickup(false);
    setMapPickMode(null);
  };

  const handleSelectDropoff = (loc) => {
    setDropoff(loc);
    setDropoffText(loc.name);
    setDropoffSuggestions([]);
    setIsSearchingDropoff(false);
    setMapPickMode(null);
  };

  // On Enter press in search input
  const handleDropoffKeyDown = (e) => {
    if (e.key === 'Enter') {
      if (dropoffSuggestions.length > 0) {
        handleSelectDropoff(dropoffSuggestions[0]);
      } else if (dropoffText.trim().length >= 2) {
        const customLoc = {
          id: `custom_${Date.now()}`,
          name: dropoffText.trim(),
          address: `${dropoffText.trim()}, Greater Noida / NCR`,
          lat: 28.5355,
          lng: 77.3910
        };
        handleSelectDropoff(customLoc);
      }
    }
  };

  const handleClearDropoff = () => {
    if (dropoffSearchTimeoutRef.current) {
      clearTimeout(dropoffSearchTimeoutRef.current);
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setDropoff(null);
    setDropoffText('');
    setDropoffSuggestions([]);
    setIsSearchingDropoff(false);
    setFareData(null);
    setFareError(null);
    setRouteCoordinates([]);
    setMapPickMode(null);
  };

  const handleMapLocationPicked = (mode, geo) => {
    if (mode === 'pickup') {
      handleSelectPickup(geo);
    } else {
      handleSelectDropoff(geo);
    }
  };

  // Multiple roaming fleet drivers with realistic continuous traffic movement in proximity
  const [fleetTick, setFleetTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setFleetTick((t) => t + 1), 3000);
    return () => clearInterval(timer);
  }, []);

  const nearbyDrivers = useMemo(() => {
    if (!pickup?.lat || !pickup?.lng) return [];

    // Real Uber mixed fleet on map: Show Cars, Autos, and Bikes roaming in proximity
    const activeTierType = selectedTier?.id === 'uber_auto' ? 'auto' : (selectedTier?.id === 'bike_saver' ? 'moto' : 'car');

    return FLEET_DRIVERS.map((fd, idx) => {
      // Dynamic realistic road movement: angle and position drift smoothly over time
      const angle = fleetTick * 0.35 + idx * 0.95;
      const driftLat = Math.sin(angle) * 0.0016 + Math.cos(fleetTick * 0.15 + idx) * 0.0007;
      const driftLng = Math.cos(angle) * 0.0016 + Math.sin(fleetTick * 0.15 + idx) * 0.0007;
      return {
        ...fd,
        lat: pickup.lat + fd.dLat + driftLat,
        lng: pickup.lng + fd.dLng + driftLng,
        heading: Math.round(((angle * 180) / Math.PI) % 360),
        isSelectedTierMatch: fd.vehicleType === activeTierType
      };
    });
  }, [pickup, fleetTick, selectedTier?.id]);

  // Check if locations are identical (Requirement 2)
  const isIdenticalLocation = useMemo(() => {
    if (!pickup || !dropoff) return false;
    if (pickup.id && dropoff.id && pickup.id === dropoff.id) return true;
    if (
      pickup.name &&
      dropoff.name &&
      pickup.name.trim().toLowerCase() === dropoff.name.trim().toLowerCase()
    )
      return true;
    if (
      typeof pickup.lat === 'number' &&
      typeof dropoff.lat === 'number' &&
      Math.abs(pickup.lat - dropoff.lat) < 0.0001 &&
      Math.abs(pickup.lng - dropoff.lng) < 0.0001
    )
      return true;
    return false;
  }, [pickup, dropoff]);

  // Fetch or interpolate route path along real road network between pickup and dropoff
  useEffect(() => {
    if (!pickup?.lat || !pickup?.lng || !dropoff?.lat || !dropoff?.lng || isIdenticalLocation) {
      setRouteCoordinates([]);
      return;
    }

    let isMounted = true;
    const fetchRoute = async () => {
      const roadCoords = await fetchOsrmRoadRoute(pickup, dropoff);
      if (isMounted) {
        if (roadCoords && roadCoords.length > 2) {
          setRouteCoordinates(roadCoords);
        } else {
          setRouteCoordinates(generateRoadSnappedRoute(pickup, dropoff));
        }
      }
    };

    fetchRoute();
    return () => {
      isMounted = false;
    };
  }, [pickup?.lat, pickup?.lng, dropoff?.lat, dropoff?.lng, isIdenticalLocation]);

  // ==================== FARE ESTIMATION & VALIDATION LOGIC ====================
  const handleGetEstimate = useCallback(async () => {
    if (!pickup || !dropoff) {
      setFareData(null);
      setFareError(null);
      return;
    }

    // Requirement 2: Identical Pickup & Dropoff Validation
    if (isIdenticalLocation) {
      setFareError('Pickup and dropoff locations cannot be identical.');
      setFareData(null);
      setRouteCoordinates([]);
      return;
    }

    setEstimatingFare(true);
    setFareError(null);

    // Calculate baseline OSRM road distance
    const isBennettIndiaGate =
      (pickup.id === 'bennett_uni' && dropoff.id === 'india_gate') ||
      (pickup.id === 'india_gate' && dropoff.id === 'bennett_uni');

    const roadDistKm = isBennettIndiaGate
      ? 48.34
      : +(haversineDistanceKm(pickup, dropoff) * 1.3).toFixed(2);
    const estEtaMins = isBennettIndiaGate ? 48 : Math.max(2, Math.round((roadDistKm / 32) * 60));
    const formulaFare = calculateStandardFare(roadDistKm, estEtaMins);

    try {
      if (token) {
        const data = await getFareEstimate(
          { lat: pickup.lat, lng: pickup.lng },
          { lat: dropoff.lat, lng: dropoff.lng },
          token
        );
        if (data && data.fare) {
          setFareData({
            fareId: data.fareId || `fare_${Date.now()}`,
            fare: Math.round(Number(data.fare)),
            currency: data.currency || 'INR',
            eta: data.eta || estEtaMins,
            distanceKm: Number(data.distanceKm) || roadDistKm,
            pickupLocation: pickup,
            destination: dropoff
          });
          setRemainingMinutes(data.eta || estEtaMins);
          setRemainingDistanceKm(Number(data.distanceKm) || roadDistKm);
          return;
        }
      }
      setFareData({
        fareId: `sim_fare_${Date.now()}`,
        fare: formulaFare,
        currency: 'INR',
        eta: estEtaMins,
        distanceKm: roadDistKm,
        pickupLocation: pickup,
        destination: dropoff
      });
      setRemainingMinutes(estEtaMins);
      setRemainingDistanceKm(roadDistKm);
    } catch (err) {
      console.warn('[RiderView Fare Estimate Warning]', err.message);
      setFareData({
        fareId: `sim_fare_${Date.now()}`,
        fare: formulaFare,
        currency: 'INR',
        eta: estEtaMins,
        distanceKm: roadDistKm,
        pickupLocation: pickup,
        destination: dropoff
      });
      setRemainingMinutes(estEtaMins);
      setRemainingDistanceKm(roadDistKm);
    } finally {
      setEstimatingFare(false);
    }
  }, [pickup, dropoff, token, isIdenticalLocation]);

  // Immediately re-fetch fare whenever pickup, dropoff, OR token updates
  useEffect(() => {
    if (pickup?.lat && pickup?.lng && dropoff?.lat && dropoff?.lng) {
      handleGetEstimate();
    } else {
      setFareData(null);
      setFareError(null);
    }
  }, [pickup?.lat, pickup?.lng, dropoff?.lat, dropoff?.lng, token, handleGetEstimate]);

  // Swap pickup & dropoff
  const handleSwapLocations = () => {
    const tempLoc = pickup;
    const tempText = pickupText;
    setPickup(dropoff);
    setPickupText(dropoffText);
    setDropoff(tempLoc);
    setDropoffText(tempText);
  };

  // Realistic standard tier pricing (Base + distance + time) without promotional distortions
  const tierPricing = useMemo(() => {
    const distKm = Number(fareData?.distanceKm) || 12;
    // Standard transparent formula: ₹40 base + ₹14/km (for Uber Go)
    const baseFare = Number(fareData?.fare) || Math.round(40 + distKm * 14);

    const formatETA = (minutes) => {
      const now = new Date(Date.now() + minutes * 60000);
      const h = now.getHours() % 12 || 12;
      const m = now.getMinutes().toString().padStart(2, '0');
      const ampm = now.getHours() >= 12 ? 'pm' : 'am';
      return `${h}:${m}${ampm} • ${minutes} min`;
    };

    return {
      bike_saver: {
        price: Math.max(35, Math.round(baseFare * 0.38)),
        time: formatETA(fareData?.eta ? Math.max(3, fareData.eta - 5) : 5)
      },
      uber_auto: {
        price: Math.max(50, Math.round(baseFare * 0.62)),
        time: formatETA(fareData?.eta ? Math.max(5, fareData.eta - 2) : 7)
      },
      uber_go: {
        price: Math.max(90, Math.round(baseFare)),
        time: formatETA(fareData?.eta || 11)
      },
      uber_premier: {
        price: Math.max(140, Math.round(baseFare * 1.35)),
        time: formatETA((fareData?.eta || 11) + 4)
      }
    };
  }, [fareData]);

  const calculatedFare = useMemo(() => {
    const pricing = tierPricing[selectedTier.id];
    return pricing ? pricing.price : Math.round((fareData?.fare || 220) * selectedTier.multiplier);
  }, [selectedTier, tierPricing, fareData]);

  const baseFare = 30;
  const distanceCharge = Math.max(0, Math.round((fareData?.distanceKm || 12) * 12));
  const taxesAndFees = Math.max(0, calculatedFare - baseFare - distanceCharge);

  // Sync external rideState prop if provided (from App.jsx or DriverView)
  useEffect(() => {
    if (!rideState) {
      setCurrentRide(null);
      setDriverInfo(null);
      setCarPosition(null);
      setTripSubStatus('arriving');
      return;
    }

    if (rideState.status === 'completed') {
      setShowCompletedModal(true);
      return;
    }

    setCurrentRide((prev) => ({ ...(prev || {}), ...rideState }));

    if (rideState.routeCoordinates && Array.isArray(rideState.routeCoordinates) && rideState.routeCoordinates.length > 0) {
      setRouteCoordinates(rideState.routeCoordinates);
    }

    if (rideState.routeIndex !== undefined) {
      setRouteIndex(rideState.routeIndex);
    }
    if (rideState.routeProgress !== undefined) {
      setRouteProgress(rideState.routeProgress);
    }
    if (rideState.remainingMinutes !== undefined) {
      setRemainingMinutes(rideState.remainingMinutes);
    }
    if (rideState.remainingDistanceKm !== undefined) {
      setRemainingDistanceKm(rideState.remainingDistanceKm);
    }
    if (rideState.carPosition) {
      setCarPosition(rideState.carPosition);
    }
    if (rideState.carBearing !== undefined) {
      setCarBearing(rideState.carBearing);
    }

    if (rideState.destination || rideState.dropoff) {
      const dest = rideState.destination || rideState.dropoff;
      if (!dropoff || dropoff.name !== dest.name) {
        setDropoff(dest);
        setDropoffText(dest.name || '');
      }
    }

    if (rideState.source || rideState.pickup) {
      const src = rideState.source || rideState.pickup;
      if (!pickup || pickup.name !== src.name) {
        setPickup(src);
        setPickupText(src.name || '');
      }
    }

    if (rideState.otp || rideState.pin) {
      setRidePin(rideState.otp || rideState.pin);
    }

    if (rideState.driver) {
      setDriverInfo(rideState.driver);
    } else if (rideState.driverId) {
      const matched = getDriverById(rideState.driverId);
      setDriverInfo(matched);
    } else if (rideState.status && rideState.status !== 'searching' && rideState.status !== 'requested') {
      const matched = getDriverForTier(rideState.tier);
      setDriverInfo(matched);
    } else {
      setDriverInfo(null);
    }

    if (rideState.status === 'arrived') {
      setTripSubStatus('arrived');
    } else if (rideState.status === 'in_progress') {
      setTripSubStatus('on_trip');
      if (!hasTriggeredRideStartedRef.current) {
        hasTriggeredRideStartedRef.current = true;
        playRideStartedChime();
        setShowRideStartedModal(true);
      }
    } else if (rideState.status === 'accepted') {
      setTripSubStatus('arriving');
    } else if (rideState.status === 'searching' || rideState.status === 'requested') {
      hasTriggeredRideStartedRef.current = false;
    }
  }, [rideState]);

  // Keep active searching ride broadcasted to remote database across devices
  useEffect(() => {
    if (!currentRide || (currentRide.status !== 'searching' && currentRide.status !== 'requested')) {
      return;
    }
    syncRemoteActiveTrip(currentRide);
    const interval = setInterval(() => {
      syncRemoteActiveTrip(currentRide);
    }, 2500);
    return () => clearInterval(interval);
  }, [currentRide?.id, currentRide?.status]);

  // Real-time synchronization of cross-tab ride started event
  useEffect(() => {
    const handleUberRideStarted = (e) => {
      setTripSubStatus('on_trip');
      setCurrentRide((prev) => ({
        ...(prev || {}),
        ...(e.detail || {}),
        status: 'in_progress'
      }));
      onTripStateChange?.('in_progress');
      if (!hasTriggeredRideStartedRef.current) {
        hasTriggeredRideStartedRef.current = true;
        playRideStartedChime();
        setShowRideStartedModal(true);
      }
    };
    window.addEventListener('uber_ride_started', handleUberRideStarted);
    return () => window.removeEventListener('uber_ride_started', handleUberRideStarted);
  }, [onTripStateChange]);

  // Auto dismiss Ride Started popup after 6 seconds
  useEffect(() => {
    if (showRideStartedModal) {
      const timer = setTimeout(() => setShowRideStartedModal(false), 6000);
      return () => clearTimeout(timer);
    }
  }, [showRideStartedModal]);

  // Sync external driverLocation prop if provided
  useEffect(() => {
    if (driverLocation?.lat && driverLocation?.lng) {
      if (carPosition) {
        const brng = calculateBearing(carPosition.lat, carPosition.lng, driverLocation.lat, driverLocation.lng);
        setCarBearing(brng);
      }
      setCarPosition({ lat: driverLocation.lat, lng: driverLocation.lng });
    }
  }, [driverLocation]);

  // WebSocket Connection Lifecycle
  useEffect(() => {
    if (!token) return;

    let active = true;
    const ws = createRideWebSocket(
      token,
      (event) => {
        if (!active) return;
        console.log('[RiderView WS]', event);

        if (event.type === 'CONNECTED') {
          setWsConnected(true);
        }

        if (event.type === 'INCOMING_CALL' || event.type === 'CALL_INITIATE') {
          window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { ...event, status: 'ringing' } }));
        } else if (event.type === 'CALL_CONNECTED' || event.type === 'CALL_ACCEPT') {
          window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { ...event, status: 'connected' } }));
        } else if (event.type === 'CALL_ENDED' || event.type === 'CALL_END') {
          window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { status: 'ended' } }));
        } else if (event.type === 'CHAT_MESSAGE') {
          window.dispatchEvent(new CustomEvent('uber_chat_message', { detail: event }));
        }

        if (event.type === 'RIDE_ACCEPTED' || event.type === 'RIDE_OFFER_ACCEPTED') {
          const assignedDriverId = event.data?.driverId || event.driverId;
          const assignedDriver = assignedDriverId
            ? getDriverById(assignedDriverId)
            : getDriverForTier(selectedTierId);

          setCurrentRide((prev) => ({
            ...(prev || {}),
            id: event.data?.rideId || event.rideId || prev?.id,
            status: 'accepted',
            driverId: assignedDriver.id,
            driver: assignedDriver
          }));
          setDriverInfo(assignedDriver);
          setTripSubStatus('arriving');
          onTripStateChange?.('accepted');
        }

        if (event.type === 'TRIP_STARTED' || event.type === 'RIDE_IN_PROGRESS' || event.type === 'RIDE_STARTED') {
          setTripSubStatus('on_trip');
          setCurrentRide((prev) => ({
            ...(prev || {}),
            ...(event.data || {}),
            status: 'in_progress'
          }));
          onTripStateChange?.('in_progress');
          if (!hasTriggeredRideStartedRef.current) {
            hasTriggeredRideStartedRef.current = true;
            playRideStartedChime();
            setShowRideStartedModal(true);
          }
        }

        if (event.type === 'DRIVER_LOCATION' || event.type === 'LOCATION_UPDATE') {
          const { lat, lng } = event.data || event;
          if (lat && lng) {
            setCarPosition((prev) => {
              if (prev) {
                const b = calculateBearing(prev.lat, prev.lng, lat, lng);
                setCarBearing(b);
              }
              return { lat, lng };
            });
          }
        }

        if (event.type === 'RIDE_COMPLETED') {
          setCurrentRide((prev) => ({
            ...(prev || {}),
            status: 'completed',
            fare: event.data?.fare || prev?.fare
          }));
          setShowCompletedModal(true);
          onTripStateChange?.('completed');
          if (onRideCompleted) {
            onRideCompleted({
              rideId: event.data?.rideId || currentRide?.id,
              fare: event.data?.fare || currentRide?.fare
            });
          }
        }

        if (event.type === 'NO_DRIVER_FOUND' || event.title?.includes('No drivers')) {
          setCurrentRide((prev) => ({
            ...(prev || {}),
            status: 'no-driver-found'
          }));
        }
      },
      () => setWsConnected(false),
      () => setWsConnected(false)
    );

    wsRef.current = ws;
    registerCommsWebSocket(ws);
    setWsConnected(true);

    return () => {
      active = false;
      try {
        ws.close();
      } catch (_) {}
    };
  }, [token, onRideCompleted, currentRide?.id, onTripStateChange, selectedTierId]);

  // Request Ride Handler (Transitions from Choosing to Finding Driver)
  const handleRequestRide = async () => {
    // Strict Authentication Guard
    const currentRiderProfile = activeRider || selectedRider || propActiveRider;
    if (!isUserLoggedIn || !currentRiderProfile) {
      handleRequireLogin();
      return;
    }

    if (!pickup || !dropoff || isIdenticalLocation) {
      setFareError('Pickup and dropoff locations cannot be identical.');
      return;
    }

    setRequestingRide(true);
    setFareError(null);

    // 1. Generate synchronized 4-digit PIN OTP
    const generatedPin = Math.floor(1000 + Math.random() * 9000).toString();
    setRidePin(generatedPin);

    // 2. Compatible drivers for selected tier (broadcast to all)
    const compatibleDrivers = getDriversForTier(selectedTier.id);
    setDriverInfo(null);

    try {
      let createdRide;
      if (token && fareData?.fareId && !fareData.fareId.startsWith('sim_fare_') && !fareData.fareId.startsWith('sim_init')) {
        createdRide = await requestRide(fareData.fareId, token);
      } else {
        createdRide = {
          id: `ride_${Date.now()}`,
          status: 'searching',
          fare: calculatedFare,
          eta: (fareData?.eta || 10) + selectedTier.etaOffset,
          tier: selectedTier.id,
          source: pickup,
          destination: dropoff
        };
      }

      const activeRideObj = {
        ...createdRide,
        id: createdRide?.id || `ride_${Date.now()}`,
        tier: selectedTier.id,
        status: 'searching',
        fare: calculatedFare,
        eta: (fareData?.eta || 10) + selectedTier.etaOffset,
        source: pickup,
        destination: dropoff,
        otp: generatedPin,
        pin: generatedPin,
        routeCoordinates: (routeCoordinates && routeCoordinates.length > 0) ? routeCoordinates : generateRoadSnappedRoute(pickup, dropoff),
        driver: null,
        driverId: null,
        driverName: null,
        compatibleDriverIds: compatibleDrivers.map((d) => d.id),
        riderName: currentRiderProfile?.name || 'Rider',
        riderId: currentRiderProfile?.id || 'rider_user',
        riderPhone: currentRiderProfile?.phone || '',
        riderRating: currentRiderProfile?.rating || '5.00 ★'
      };

      setCurrentRide(activeRideObj);
      saveActiveTrip(activeRideObj, activeRideObj.riderId);
      if (onRideCreated) onRideCreated(activeRideObj);
    } catch (err) {
      console.warn('[RiderView requestRide Warning]', err);
      // Fallback local broadcast
      const fallbackRide = {
        id: `ride_${Date.now()}`,
        tier: selectedTier.id,
        status: 'searching',
        fare: calculatedFare,
        eta: (fareData?.eta || 10) + selectedTier.etaOffset,
        source: pickup,
        destination: dropoff,
        otp: generatedPin,
        pin: generatedPin,
        routeCoordinates: (routeCoordinates && routeCoordinates.length > 0) ? routeCoordinates : generateRoadSnappedRoute(pickup, dropoff),
        driver: null,
        driverId: null,
        driverName: null,
        compatibleDriverIds: compatibleDrivers.map((d) => d.id),
        riderName: selectedRider?.name || currentRiderProfile?.name || 'Rider',
        riderId: selectedRider?.id || currentRiderProfile?.id || 'rider_user',
        riderPhone: selectedRider?.phone || currentRiderProfile?.phone || '',
        riderRating: selectedRider?.rating || currentRiderProfile?.rating || '5.00 ★'
      };
      setCurrentRide(fallbackRide);
      saveActiveTrip(fallbackRide, fallbackRide.riderId);
      if (onRideCreated) onRideCreated(fallbackRide);
    } finally {
      setRequestingRide(false);
    }
  };

  // Cancel ride handler
  const handleCancelRide = () => {
    if (arrivalIntervalRef.current) clearInterval(arrivalIntervalRef.current);
    if (tripIntervalRef.current) clearInterval(tripIntervalRef.current);
    if (currentRide?.id) {
      deleteRemoteActiveTrip(currentRide.id);
      saveActiveTrip(null, currentRide.riderId);
    }
    setCurrentRide(null);
    setDriverInfo(null);
    setCarPosition(null);
    setTripSubStatus('arriving');
    setRouteProgress(0);
    setRouteIndex(0);
    onRideReset?.();
  };

  // Record completed trip into isolated rider history
  const recordTripInHistory = useCallback(
    (totalFare) => {
      if (!activeRider?.id) return;
      const targetDriverId = driverInfo?.id || currentRide?.driverId;
      addRideToHistory({
        id: `ride_${Date.now()}`,
        riderId: activeRider.id,
        source: pickup,
        destination: dropoff,
        fare: totalFare,
        tier: selectedTier.id,
        tierName: selectedTier.name,
        driver: driverInfo,
        driverId: targetDriverId,
        driverName: driverInfo?.name,
        vehicle: driverInfo?.vehicle,
        plate: driverInfo?.plate,
        status: 'Completed'
      });
      if (targetDriverId) {
        creditDriverTripEarnings(targetDriverId, totalFare).catch(() => {});
      }
      setHistoryVersion((v) => v + 1);
    },
    [pickup, dropoff, selectedTier, driverInfo, activeRider?.id, currentRide?.driverId]
  );

  // Synchronized cross-window and in-window ride completed listener
  useEffect(() => {
    const handleUberRideCompleted = (e) => {
      const comp = e.detail;
      if (comp) {
        setTripSubStatus('completed');
        setCurrentRide((prev) => ({ ...(prev || {}), ...comp, status: 'completed' }));
        if (comp.driver) setDriverInfo(comp.driver);
        else if (comp.driverId) setDriverInfo(getDriverById(comp.driverId));
        if (comp.fare) setCalculatedFare(Number(comp.fare));
        setHasPaid(false);
        setShowCompletedModal(true);
        onTripStateChange?.('completed');
        recordTripInHistory(Number(comp.fare || calculatedFare));
        if (onRideCompleted) {
          onRideCompleted(comp);
        }
      }
    };
    window.addEventListener('uber_ride_completed', handleUberRideCompleted);
    return () => window.removeEventListener('uber_ride_completed', handleUberRideCompleted);
  }, [onTripStateChange, recordTripInHistory, onRideCompleted, calculatedFare]);

  // Fast-Forward Trip (Simulate arrival or on-trip progress to 100%)
  const handleFastForwardTrip = useCallback(() => {
    isFastForwardingRef.current = true;

    if (tripSubStatus === 'arriving') {
      if (arrivalIntervalRef.current) clearInterval(arrivalIntervalRef.current);
      setTripSubStatus('arrived');
      setCurrentRide((prev) => ({ ...(prev || {}), status: 'arrived' }));
      onTripStateChange?.('arrived');
      setCarPosition({ lat: pickup.lat + 0.0003, lng: pickup.lng + 0.0003 });
      return;
    }

    if (tripSubStatus === 'arrived' || tripSubStatus === 'on_trip' || currentRide?.status === 'in_progress') {
      if (tripIntervalRef.current) clearInterval(tripIntervalRef.current);
      setTripSubStatus('on_trip');
      setCurrentRide((prev) => ({ ...(prev || {}), status: 'in_progress' }));
      onTripStateChange?.('in_progress');

      if (!routeCoordinates || routeCoordinates.length === 0) {
        setRouteCoordinates(generateRoadSnappedRoute(pickup, dropoff || LOCATIONS[2]));
      }

      let cur = routeIndex;
      const totalPoints = routeCoordinates.length || 45;
      const stepJump = Math.max(2, Math.floor(totalPoints / 8));

      const fastInterval = setInterval(() => {
        cur += stepJump;
        if (cur < totalPoints - 1 && routeCoordinates[cur]) {
          const [cLat, cLng] = routeCoordinates[cur];
          const [nLat, nLng] = routeCoordinates[cur + 1];
          const bearing = calculateBearing(cLat, cLng, nLat, nLng);

          setCarPosition({ lat: cLat, lng: cLng });
          setCarBearing(bearing);

          const prog = Math.min(100, Math.round((cur / (totalPoints - 1)) * 100));
          setRouteProgress(prog);
          setRouteIndex(cur);

          const distanceTotal = fareData?.distanceKm || 15;
          const etaTotal = fareData?.eta || 20;
          setRemainingDistanceKm(+((1 - cur / (totalPoints - 1)) * distanceTotal).toFixed(1));
          setRemainingMinutes(Math.max(1, Math.round((1 - cur / (totalPoints - 1)) * etaTotal)));
          setLiveSpeedKmh(75);
        } else {
          clearInterval(fastInterval);
          isFastForwardingRef.current = false;
          const lastPoint = routeCoordinates[totalPoints - 1] || [dropoff?.lat || 28.4735, dropoff?.lng || 77.5132];
          setCarPosition({ lat: lastPoint[0], lng: lastPoint[1] });
          setRouteProgress(100);
          setRemainingDistanceKm(0);
          setRemainingMinutes(0);
          setLiveSpeedKmh(0);

          setCurrentRide((prev) => ({ ...(prev || {}), status: 'completed' }));
          setShowCompletedModal(true);
          onTripStateChange?.('completed');
          recordTripInHistory(calculatedFare);
          if (onRideCompleted) {
            onRideCompleted({
              rideId: currentRide?.id,
              fare: calculatedFare
            });
          }
        }
      }, 70);
    }
  }, [
    tripSubStatus,
    currentRide?.status,
    pickup,
    dropoff,
    routeCoordinates,
    routeIndex,
    fareData,
    calculatedFare,
    onTripStateChange,
    onRideCompleted,
    recordTripInHistory
  ]);

  // Complete and reset flow: Return cleanly to Welcome screen
  const handleFinishAndReset = () => {
    if (arrivalIntervalRef.current) clearInterval(arrivalIntervalRef.current);
    if (tripIntervalRef.current) clearInterval(tripIntervalRef.current);

    setHasPaid(false);
    setShowCompletedModal(false);
    setCurrentRide(null);
    setDriverInfo(null);
    setTripSubStatus('arriving');
    setRouteProgress(0);
    setRouteIndex(0);
    setCarPosition(null);
    setRouteCoordinates([]);
    isFastForwardingRef.current = false;
    
    // Cleanly return to Welcome screen
    setDropoff(null);
    setDropoffText('');
    setFareData(null);
    setFareError(null);
    
    onRideReset?.();
  };

  const handleCallDriver = () => {
    initiateVoiceCall({
      rideId: currentRide?.id || 'live_ride',
      callerRole: 'rider',
      callerId: activeRider?.id || 'rider_raghav',
      callerName: activeRider?.name || 'Raghav Karnatak',
      callerPhone: activeRider?.phone || '+91 98100 11223',
      callerVehicle: '',
      targetId: activeDisplayDriver?.id || 'driver_103'
    });
    setShowCallToast(true);
    setTimeout(() => setShowCallToast(false), 3000);
  };

  // Open in-trip driver chat
  const handleOpenChat = () => {
    setChatOpen(true);
  };

  const handleShareTrip = () => {
    setShowShareToast(true);
    setTimeout(() => setShowShareToast(false), 3000);
  };

  // Screen flags
  const isFindingDriver = currentRide && (currentRide.status === 'requested' || currentRide.status === 'searching');
  const isDriverArriving =
    currentRide &&
    (currentRide.status === 'accepted' || currentRide.status === 'arriving') &&
    tripSubStatus === 'arriving';
  const isDriverArrived =
    currentRide &&
    (tripSubStatus === 'arrived' || currentRide.status === 'arrived');
  const isOnTrip =
    currentRide &&
    (currentRide.status === 'in_progress' || tripSubStatus === 'on_trip');
  const isNoDriver = currentRide && currentRide.status === 'no-driver-found';

  // Active driver object to display
  const activeDisplayDriver =
    driverInfo ||
    currentRide?.driver ||
    (currentRide?.driverId ? getDriverById(currentRide.driverId) : null) ||
    getDriverForTier(selectedTier?.id || currentRide?.tier) ||
    FLEET_DRIVERS[0];

  // Screen determination:
  // When dropoff is null -> Image 2: Welcome Screen
  // When dropoff is set and valid -> Image 3: Ride Choosing Screen
  const isWelcomeScreen = !dropoff && !currentRide;
  const isRideChoosingScreen = dropoff && !currentRide && !isIdenticalLocation;

  // 1. Vehicle approach animation during Screen 3: "Driver is arriving"
  useEffect(() => {
    if (!isDriverArriving || !pickup) {
      if (arrivalIntervalRef.current) {
        clearInterval(arrivalIntervalRef.current);
        arrivalIntervalRef.current = null;
      }
      return;
    }

    const startLat = pickup.lat + (activeDisplayDriver?.dLat || 0.004);
    const startLng = pickup.lng + (activeDisplayDriver?.dLng || 0.004);
    const approachPoints = generateWaypoints({ lat: startLat, lng: startLng }, pickup, 20);

    if (!carPosition) {
      setCarPosition({ lat: startLat, lng: startLng });
      setCarBearing(calculateBearing(startLat, startLng, pickup.lat, pickup.lng));
    }

    let arrIdx = 0;
    arrivalIntervalRef.current = setInterval(() => {
      arrIdx += 1;
      if (arrIdx < approachPoints.length) {
        const [cLat, cLng] = approachPoints[arrIdx];
        const [nLat, nLng] = approachPoints[arrIdx + 1] || [pickup.lat, pickup.lng];
        setCarPosition({ lat: cLat, lng: cLng });
        setCarBearing(calculateBearing(cLat, cLng, nLat, nLng));
      } else {
        clearInterval(arrivalIntervalRef.current);
        arrivalIntervalRef.current = null;
        setCarPosition({ lat: pickup.lat, lng: pickup.lng });
      }
    }, 1500);

    return () => {
      if (arrivalIntervalRef.current) {
        clearInterval(arrivalIntervalRef.current);
        arrivalIntervalRef.current = null;
      }
    };
  }, [isDriverArriving, pickup?.lat, pickup?.lng, activeDisplayDriver?.id]);

  // 2. Real-time vehicle travel & route progress animation during Screen 5: "Trip in Progress"
  useEffect(() => {
    if (!isOnTrip || showCompletedModal) {
      if (tripIntervalRef.current) {
        clearInterval(tripIntervalRef.current);
        tripIntervalRef.current = null;
      }
      return;
    }

    // Determine route waypoints along authentic road network
    let points = routeCoordinates;
    if (!points || points.length === 0) {
      const dest = dropoff || currentRide?.destination || currentRide?.dropoff || LOCATIONS[1];
      const start = pickup || currentRide?.source || currentRide?.pickup || LOCATIONS[0];
      if (start?.lat && dest?.lat) {
        points = generateRoadSnappedRoute(start, dest);
        setRouteCoordinates(points);
        fetchOsrmRoadRoute(start, dest).then((osrm) => {
          if (osrm && osrm.length > 5) {
            setRouteCoordinates(osrm);
          }
        });
      } else {
        return;
      }
    }

    const totalPoints = points.length;
    if (totalPoints < 2) return;

    // Immediately place car at current route point if position not yet initialized
    const initialIndex = Math.min(routeIndex, totalPoints - 1);
    const [cLat, cLng] = points[initialIndex];
    const [nLat, nLng] = points[initialIndex + 1] || points[initialIndex];
    setCarPosition({ lat: cLat, lng: cLng });
    setCarBearing(calculateBearing(cLat, cLng, nLat, nLng));

    const totalDist =
      fareData?.distanceKm ||
      (pickup && (dropoff || currentRide?.destination)
        ? haversineDistanceKm(pickup, dropoff || currentRide?.destination)
        : 12);
    const totalEta = fareData?.eta || 18;

    if (tripIntervalRef.current) {
      clearInterval(tripIntervalRef.current);
    }

    tripIntervalRef.current = setInterval(() => {
      if (isFastForwardingRef.current) return;

      setRouteIndex((prevIdx) => {
        const nextIdx = prevIdx + 1;

        if (nextIdx < totalPoints) {
          const [curL, curG] = points[nextIdx];
          const [fwdL, fwdG] = points[nextIdx + 1] || points[nextIdx];
          const bearing = calculateBearing(curL, curG, fwdL, fwdG);

          setCarPosition({ lat: curL, lng: curG });
          if (!isNaN(bearing)) {
            setCarBearing(bearing);
          }

          const progress = Math.min(99, Math.round((nextIdx / (totalPoints - 1)) * 100));
          setRouteProgress(progress);

          const fractionRemaining = Math.max(0, 1 - nextIdx / (totalPoints - 1));
          const remDist = +(fractionRemaining * totalDist).toFixed(2);
          const remMin = Math.max(1, Math.round(fractionRemaining * totalEta));
          setRemainingDistanceKm(remDist);
          setRemainingMinutes(remMin);

          // Realistic road speed variation (38-52 km/h)
          const speed = Math.floor(42 + Math.sin(nextIdx * 0.5) * 6 + Math.random() * 4);
          setLiveSpeedKmh(speed);

          // Continuously sync to activeTrip so leaving the page preserves the exact progress
          const currentSnap = getActiveTrip();
          if (currentSnap && currentSnap.status === 'in_progress') {
            saveActiveTrip({
              ...currentSnap,
              status: 'in_progress',
              routeIndex: nextIdx,
              routeProgress: progress,
              remainingDistanceKm: remDist,
              remainingMinutes: remMin,
              liveSpeedKmh: speed,
              carPosition: { lat: curL, lng: curG },
              carBearing: isNaN(bearing) ? 0 : bearing,
              lastUpdated: Date.now()
            });
          }

          return nextIdx;
        } else {
          // Reached destination
          if (tripIntervalRef.current) {
            clearInterval(tripIntervalRef.current);
            tripIntervalRef.current = null;
          }

          const lastPt = points[totalPoints - 1];
          setCarPosition({ lat: lastPt[0], lng: lastPt[1] });
          setRouteProgress(100);
          setRemainingDistanceKm(0);
          setRemainingMinutes(0);
          setLiveSpeedKmh(0);

          setCurrentRide((prev) => ({ ...(prev || {}), status: 'completed' }));
          setShowCompletedModal(true);
          onTripStateChange?.('completed');
          recordTripInHistory(calculatedFare);
          if (onRideCompleted) {
            onRideCompleted({
              rideId: currentRide?.id,
              fare: calculatedFare
            });
          }

          return nextIdx;
        }
      });
    }, 1200);

    return () => {
      if (tripIntervalRef.current) {
        clearInterval(tripIntervalRef.current);
        tripIntervalRef.current = null;
      }
    };
  }, [
    isOnTrip,
    showCompletedModal,
    routeCoordinates,
    pickup,
    dropoff,
    fareData,
    calculatedFare,
    onTripStateChange,
    onRideCompleted,
    recordTripInHistory
  ]);

  return (
    <div className="relative w-full h-full bg-black text-white flex flex-col overflow-hidden font-sans select-none">
      {/* ==================== GLOBAL TOP BAR ==================== */}
      {showHeader && (
        <header className="z-30 h-14 bg-black text-white px-4 sm:px-6 flex items-center justify-between border-b border-neutral-900 shadow-md flex-shrink-0">
        <div className="flex items-center space-x-3">
          <span className="text-2xl font-black tracking-tight text-white">Uber</span>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-neutral-900 text-neutral-300 border border-neutral-800">
            Rider
          </span>
        </div>

        <div className="flex items-center space-x-2.5">
          {/* WebSocket Status */}
          <div
            className={`hidden sm:flex items-center space-x-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border transition-all ${
              wsConnected
                ? 'bg-emerald-950/70 text-emerald-400 border-emerald-800/80'
                : 'bg-neutral-900 text-neutral-400 border-neutral-800'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-neutral-500'
              }`}
            />
            <span>{wsConnected ? 'Live' : 'Sync'}</span>
          </div>

          {/* Activity Button */}
          <button
            type="button"
            onClick={() => setShowHistoryModal(true)}
            className="flex items-center space-x-1 px-2.5 py-1 rounded-full bg-neutral-900 hover:bg-neutral-800 text-xs font-semibold text-neutral-300 border border-neutral-800 transition"
          >
            <History className="w-3.5 h-3.5 text-neutral-400" />
            <span className="hidden sm:inline">Activity</span>
          </button>

          {/* Rider Profile Switcher or Log In CTA */}
          {!isUserLoggedIn || !selectedRider ? (
            <button
              type="button"
              onClick={handleRequireLogin}
              className="flex items-center space-x-1.5 bg-white text-black hover:bg-neutral-200 transition px-3.5 py-1.5 rounded-full font-bold text-xs shadow-sm cursor-pointer"
            >
              <User className="w-3.5 h-3.5 text-black" />
              <span>Log in</span>
            </button>
          ) : (
            <div className="relative">
              <button
                type="button"
                onClick={() => setRiderDropdownOpen((prev) => !prev)}
                className="flex items-center space-x-2 bg-neutral-900 hover:bg-neutral-800 transition px-2.5 py-1 rounded-full border border-neutral-800 cursor-pointer"
              >
                <div className="w-6 h-6 rounded-full bg-neutral-800 text-white flex items-center justify-center font-bold text-xs ring-1 ring-white/20">
                  {selectedRider.avatar || selectedRider.name.charAt(0)}
                </div>
                <span className="text-xs font-semibold text-neutral-200 max-w-[90px] truncate hidden sm:inline">
                  {selectedRider.name}
                </span>
                <ChevronDown className="w-3 h-3 text-neutral-400" />
              </button>

              {riderDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3 py-2 text-[10px] uppercase font-bold tracking-wider text-neutral-400 border-b border-neutral-800">
                    Switch Rider Profile
                  </div>
                  <div className="space-y-1 mt-1">
                    {RIDERS.map((rider) => {
                      const isCurrent = rider.id === selectedRider?.id;
                      return (
                        <button
                          key={rider.id}
                          type="button"
                          onClick={() => handleSelectRiderProfile(rider)}
                          className={`w-full flex items-center justify-between p-2 rounded-xl text-left transition ${
                            isCurrent
                              ? 'bg-neutral-800 text-white border border-neutral-700'
                              : 'hover:bg-neutral-800/60 text-neutral-300'
                          }`}
                        >
                          <div className="flex items-center space-x-2.5 truncate">
                            <div className="w-7 h-7 rounded-full bg-neutral-800 text-white border border-neutral-700 flex items-center justify-center font-bold text-xs shrink-0">
                              {rider.avatar || rider.name.charAt(0)}
                            </div>
                            <div className="truncate">
                              <div className="text-xs font-bold truncate text-white">{rider.name}</div>
                              <div className="text-[10px] text-neutral-400">{rider.rating} • {rider.trips} trips</div>
                            </div>
                          </div>
                          {isCurrent && <Check className="w-4 h-4 text-emerald-400 shrink-0 ml-1" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
      )}

      {/* ==================== MAIN WORKSPACE ==================== */}
      <div className="relative flex-1 flex flex-col lg:flex-row w-full h-full min-h-0 overflow-hidden">
        {/* ==================== LEFT PANEL / CONTROLS ==================== */}
        <div className="w-full lg:w-[460px] xl:w-[490px] bg-black text-white h-full z-20 shadow-2xl flex flex-col border-r border-neutral-900 overflow-hidden flex-shrink-0">
          
          {/* ------------------------------------------------------------- */}
          {/* IMAGE 2: AUTHENTIC UBER WELCOME SCREEN (When !dropoff)        */}
          {/* ------------------------------------------------------------- */}
          {isWelcomeScreen && (
            <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-black">
              {/* Scrollable Welcome Content */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
                {/* 1. Top Location Pill & Inbox Header */}
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPickupSearchQuery('');
                      setPickupModalSuggestions([]);
                      setShowPickupModal(true);
                    }}
                    className="flex items-center space-x-2 bg-neutral-900/90 hover:bg-neutral-850 active:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 px-3.5 py-2 rounded-full shadow-sm max-w-[280px] transition cursor-pointer text-left group"
                    title="Click to change source / pickup location"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0 group-hover:scale-125 transition shadow-sm shadow-blue-500/50" />
                    <span className="text-xs font-semibold text-neutral-200 truncate group-hover:text-white">
                      {pickup.name} {pickup.id === LOCATIONS[0].id ? '(Current location)' : ''}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-neutral-400 group-hover:text-white shrink-0 transition" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowHistoryModal(true)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-neutral-900/80 hover:bg-neutral-800 border border-neutral-800 text-xs font-semibold text-neutral-200 transition"
                  >
                    <span>Inbox</span>
                  </button>
                </div>

                {/* 2. Top Promo Card: "1st Ride FREE" */}
                <div className="relative rounded-2xl bg-gradient-to-r from-emerald-950 via-teal-900 to-emerald-900 p-4 border border-emerald-800/50 shadow-lg overflow-hidden">
                  <div className="pr-16">
                    <span className="inline-block px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-400 text-black mb-1.5">
                      1st Ride FREE
                    </span>
                    <h3 className="text-base font-extrabold text-white leading-tight">
                      Your first ride's on us.
                    </h3>
                    <p className="text-xs text-emerald-200/90 mt-0.5">
                      Ready when you are.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isUserLoggedIn) {
                          handleRequireLogin();
                        } else {
                          handleSelectDropoff(POPULAR_DESTINATIONS[0]);
                        }
                      }}
                      className="mt-3 inline-flex items-center px-3.5 py-1.5 rounded-full bg-white text-black font-bold text-xs shadow hover:bg-neutral-100 transition cursor-pointer"
                    >
                      Book now
                    </button>
                  </div>
                  <div className="absolute right-3 bottom-2 opacity-80 pointer-events-none">
                    <Car className="w-16 h-16 text-emerald-300/40" />
                  </div>
                </div>

                {/* 3. Service Tabs: [ Uber ] [ Parcel ] [ Outstation ] */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setServiceTab('uber')}
                    className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition ${
                      serviceTab === 'uber'
                        ? 'bg-neutral-900 text-white border-neutral-700 shadow'
                        : 'bg-neutral-950 text-neutral-400 border-neutral-900 hover:bg-neutral-900'
                    }`}
                  >
                    <Car className="w-6 h-6 text-white mb-1" />
                    <span className="text-xs font-bold">Uber</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setServiceTab('parcel')}
                    className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition ${
                      serviceTab === 'parcel'
                        ? 'bg-neutral-900 text-white border-neutral-700 shadow'
                        : 'bg-neutral-950 text-neutral-400 border-neutral-900 hover:bg-neutral-900'
                    }`}
                  >
                    <Package className="w-6 h-6 text-amber-400 mb-1" />
                    <span className="text-xs font-bold">Parcel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setServiceTab('outstation')}
                    className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition ${
                      serviceTab === 'outstation'
                        ? 'bg-neutral-900 text-white border-neutral-700 shadow'
                        : 'bg-neutral-950 text-neutral-400 border-neutral-900 hover:bg-neutral-900'
                    }`}
                  >
                    <Briefcase className="w-6 h-6 text-blue-400 mb-1" />
                    <span className="text-xs font-bold">Outstation</span>
                  </button>
                </div>

                {/* 4. Big Search Bar: "Where to?" with Clear (X) & "Later" button */}
                <div className="relative">
                  <div className="flex items-center space-x-2 bg-neutral-900 border border-neutral-800 rounded-2xl p-2.5 shadow-md focus-within:border-emerald-500/80 transition">
                    <div className="flex items-center space-x-2.5 flex-1 pl-2">
                      {isSearchingDropoff ? (
                        <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
                      ) : (
                        <Search className="w-4 h-4 text-neutral-400 shrink-0" />
                      )}
                      <input
                        type="text"
                        value={dropoffText}
                        onChange={(e) => handleDropoffSearch(e.target.value)}
                        onKeyDown={handleDropoffKeyDown}
                        placeholder="Where to? (e.g. Antriksh Golf View, Sector 78...)"
                        className="w-full bg-transparent text-sm font-semibold text-white placeholder-neutral-400 outline-none"
                      />
                      {dropoffText && (
                        <button
                          type="button"
                          onClick={handleClearDropoff}
                          className="p-1 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-800 transition shrink-0"
                          title="Clear search"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {}}
                      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-neutral-800 text-neutral-200 hover:bg-neutral-700 text-xs font-bold transition shrink-0"
                    >
                      <Calendar className="w-3.5 h-3.5 text-neutral-300" />
                      <span>Later</span>
                    </button>
                  </div>
                </div>

                {/* 5. DYNAMIC DESTINATIONS: Live Search Suggestions (when typing) OR Recent & Popular */}
                {dropoffText.trim().length > 0 ? (
                  /* --- LIVE SEARCH RESULTS --- */
                  <div className="space-y-2 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                        Search Suggestions ({dropoffSuggestions.length})
                      </span>
                      {isSearchingDropoff && (
                        <span className="text-[10px] text-neutral-400 animate-pulse">
                          Searching across NCR...
                        </span>
                      )}
                    </div>

                    <div className="divide-y divide-neutral-900/80 bg-neutral-900/60 rounded-2xl border border-neutral-800/80 overflow-hidden">
                      {dropoffSuggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectDropoff(item)}
                          className="w-full text-left py-3 px-3.5 hover:bg-neutral-800/80 flex items-center justify-between group transition cursor-pointer"
                        >
                          <div className="flex items-start space-x-3 truncate mr-2">
                            <div className="w-8 h-8 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0 mt-0.5 group-hover:border-emerald-500/60 group-hover:bg-emerald-500/10 transition">
                              <MapPin className="w-4 h-4 text-emerald-400" />
                            </div>
                            <div className="truncate">
                              <div className="text-xs font-bold text-white truncate flex items-center space-x-2">
                                <span>{item.name}</span>
                                {item.category && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 uppercase font-semibold">
                                    {item.category}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                                {item.address}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center space-x-2 shrink-0">
                            {item.distanceKm && (
                              <span className="text-[10px] font-mono text-neutral-400 font-semibold">
                                {item.distanceKm} km
                              </span>
                            )}
                            <ChevronRight className="w-4 h-4 text-neutral-600 group-hover:text-white transition" />
                          </div>
                        </button>
                      ))}

                      {/* If no exact registered match, allow dropping pin or choosing typed location */}
                      {!isSearchingDropoff && dropoffSuggestions.length === 0 && (
                        <div className="p-4 text-center space-y-2">
                          <p className="text-xs text-neutral-400">
                            No registered match found for "{dropoffText}".
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const customLoc = {
                                id: `custom_${Date.now()}`,
                                name: dropoffText.trim(),
                                address: `${dropoffText.trim()}, Greater Noida / NCR`,
                                lat: 28.5355,
                                lng: 77.3910
                              };
                              handleSelectDropoff(customLoc);
                            }}
                            className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-emerald-500 text-black font-bold text-xs hover:bg-emerald-400 transition shadow cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Set destination as "{dropoffText}"</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* --- STATIC RECENT & POPULAR DESTINATIONS --- */
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider px-1">
                      Recent & Popular destinations
                    </div>

                    <div className="divide-y divide-neutral-900/80">
                      {POPULAR_DESTINATIONS.map((loc) => (
                        <button
                          key={loc.id}
                          type="button"
                          onClick={() => handleSelectDropoff(loc)}
                          className="w-full text-left py-3 px-2 rounded-xl hover:bg-neutral-900/70 flex items-center justify-between group transition cursor-pointer"
                        >
                          <div className="flex items-start space-x-3 truncate mr-2">
                            <div className="w-8 h-8 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-neutral-800">
                              <Clock className="w-4 h-4 text-neutral-400 group-hover:text-white" />
                            </div>
                            <div className="truncate">
                              <div className="text-xs font-bold text-white truncate">
                                {loc.name}
                              </div>
                              <div className="text-[11px] text-neutral-400 truncate">
                                {loc.address}
                              </div>
                              {loc.discount && (
                                <div className="flex items-center space-x-1 mt-0.5">
                                  <span className="inline-flex items-center text-[10px] font-semibold text-emerald-400 bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-900/70">
                                    🏷️ {loc.discount}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          <ChevronRight className="w-4 h-4 text-neutral-600 group-hover:text-neutral-300 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 6. Promo card: "Enjoy 100% off Go Sedan" */}
                <div className="relative rounded-2xl bg-neutral-900 p-4 border border-neutral-800 shadow-md flex items-center justify-between overflow-hidden">
                  <div className="pr-2">
                    <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                      Special Offer
                    </span>
                    <h4 className="text-sm font-extrabold text-white mt-0.5">
                      Enjoy 100% off Go Sedan
                    </h4>
                    <p className="text-[11px] text-neutral-400 mt-0.5">
                      Save big on top-rated sedans across NCR
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isUserLoggedIn) {
                          handleRequireLogin();
                        } else {
                          handleSelectDropoff(POPULAR_DESTINATIONS[0]);
                        }
                      }}
                      className="mt-2 px-3.5 py-1 bg-white text-black text-xs font-bold rounded-full hover:bg-neutral-100 transition shadow cursor-pointer"
                    >
                      Book now
                    </button>
                  </div>
                  <div className="w-20 h-16 shrink-0 flex items-center justify-center">
                    <img
                      src="https://d1a3f4spazzrp4.cloudfront.net/car-types/haloView/UberGo.png"
                      alt="Uber Go Sedan"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  </div>
                </div>

                {/* 7. "For you" horizontal category chips */}
                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider px-1">
                    For you
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {FOR_YOU_CATEGORIES.map((cat) => {
                      const Icon = cat.icon;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setSelectedTierId(cat.id);
                            handleSelectDropoff(POPULAR_DESTINATIONS[0]);
                          }}
                          className="bg-neutral-900 hover:bg-neutral-800/90 border border-neutral-800 rounded-2xl p-3 flex flex-col items-center text-center transition group"
                        >
                          <div className="w-10 h-10 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center mb-1.5 group-hover:scale-105 transition">
                            <Icon className="w-5 h-5 text-white" />
                          </div>
                          <div className="text-xs font-bold text-white truncate w-full">
                            {cat.name}
                          </div>
                          <div className="text-[10px] text-emerald-400 font-semibold truncate">
                            {cat.tag}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 8. Bottom Navigation Bar */}
              <div className="h-14 bg-neutral-950 border-t border-neutral-900 px-6 flex items-center justify-around shrink-0">
                <button
                  type="button"
                  onClick={() => setNavTab('home')}
                  className={`flex flex-col items-center space-y-0.5 text-xs font-bold transition ${
                    navTab === 'home' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <Home className="w-4 h-4" />
                  <span>Home</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNavTab('services')}
                  className={`flex flex-col items-center space-y-0.5 text-xs font-bold transition ${
                    navTab === 'services' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <Grid className="w-4 h-4" />
                  <span>Services</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowHistoryModal(true)}
                  className={`flex flex-col items-center space-y-0.5 text-xs font-bold transition ${
                    navTab === 'activity' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>Activity</span>
                </button>

                <button
                  type="button"
                  onClick={() => setRiderDropdownOpen(true)}
                  className={`flex flex-col items-center space-y-0.5 text-xs font-bold transition ${
                    navTab === 'account' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <User className="w-4 h-4" />
                  <span>Account</span>
                </button>
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* IMAGE 3: AUTHENTIC RIDE CHOOSING SCREEN (When dropoff is set) */}
          {/* ------------------------------------------------------------- */}
          {isRideChoosingScreen && (
            <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-neutral-950 text-white">
              {/* Top Floating Pill: [ ← ] [ 🔵 Bennett University ➔ {dropoff.name} ] */}
              <div className="p-3 bg-neutral-950 border-b border-neutral-900 shrink-0">
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={handleClearDropoff}
                    className="w-9 h-9 rounded-full bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 flex items-center justify-center text-white transition shrink-0"
                    title="Change destination"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <div className="flex-1 flex items-center space-x-2 bg-neutral-900 border border-neutral-800 px-3.5 py-2 rounded-full overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setPickupSearchQuery('');
                        setPickupModalSuggestions([]);
                        setShowPickupModal(true);
                      }}
                      className="flex items-center space-x-1.5 hover:opacity-85 transition cursor-pointer truncate max-w-[130px] text-left group"
                      title="Click to change pickup location"
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0 group-hover:scale-125 transition" />
                      <span className="text-xs font-bold text-white truncate underline decoration-dotted decoration-neutral-500 underline-offset-2 group-hover:text-blue-400">
                        {pickup.name}
                      </span>
                    </button>
                    <ArrowRight className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 shrink-0" />
                    <span className="text-xs font-bold text-white truncate max-w-[140px]">
                      {dropoff.name}
                    </span>
                  </div>
                </div>

                {/* Identical check message */}
                {fareError && (
                  <div className="mt-2 flex items-center space-x-2 p-2 bg-red-950/80 border border-red-800 rounded-xl text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
                    <span>{fareError}</span>
                  </div>
                )}
              </div>

              {/* Ride Choosing Drawer Content */}
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
                {/* Drag handle pill */}
                <div className="w-10 h-1 bg-neutral-700 rounded-full mx-auto" />

                {/* Available Vehicle Tiers matching Uber UI */}
                <div className="space-y-2">
                  {VEHICLE_TIERS.map((tier) => {
                    const isSelected = selectedTierId === tier.id;
                    const tierInfo = tierPricing[tier.id];
                    const price = tierInfo?.price ?? Math.round((fareData?.fare || 180) * tier.multiplier);
                    const timeText = tierInfo?.time || tier.etaText || '10 min';

                    return (
                      <div
                        key={tier.id}
                        onClick={() => setSelectedTierId(tier.id)}
                        className={`p-3.5 rounded-2xl cursor-pointer transition-all border-2 flex items-center justify-between ${
                          isSelected
                            ? 'bg-neutral-900 border-white shadow-xl scale-[1.01]'
                            : 'bg-neutral-900/60 hover:bg-neutral-900 border-transparent text-neutral-300'
                        }`}
                      >
                        {/* Left: Vehicle Image + Details */}
                        <div className="flex items-center space-x-3 truncate mr-2">
                          <div className="w-14 h-12 rounded-xl bg-neutral-800 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                            <img
                              src={tier.image}
                              alt={tier.name}
                              className="w-full h-full object-contain"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                e.currentTarget.nextElementSibling.style.display = 'flex';
                              }}
                            />
                            <div style={{ display: 'none' }} className="w-full h-full items-center justify-center">
                              <Car className="w-6 h-6 text-neutral-400" />
                            </div>
                          </div>

                          <div className="truncate">
                            <div className="flex items-center space-x-2">
                              <span className="text-base font-extrabold text-white">
                                {tier.name}
                              </span>
                              <div className="flex items-center text-xs text-neutral-400 space-x-0.5">
                                <User className="w-3 h-3" />
                                <span>{tier.capacity}</span>
                              </div>
                            </div>

                            {/* Badge: e.g. ⚡ Faster | Affordable | AC | Top Rated */}
                            <div className="flex items-center flex-wrap gap-1 mt-1">
                              {tier.badge && (
                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  tier.badge === 'Faster' ? 'bg-blue-600 text-white' :
                                  tier.badge === 'Affordable' ? 'bg-emerald-700 text-white' :
                                  tier.badge === 'Top Rated' ? 'bg-amber-600 text-white' :
                                  'bg-neutral-700 text-neutral-200'
                                }`}>
                                  {tier.badge === 'Faster' ? '⚡ Faster' : tier.badge}
                                </span>
                              )}
                            </div>

                            {/* Dropoff ETA */}
                            <div className="text-[11px] text-neutral-400 mt-1">
                              {timeText}
                            </div>
                          </div>
                        </div>

                        {/* Right: Transparent locked pricing */}
                        <div className="text-right shrink-0">
                          <div className="text-lg font-black text-white">
                            ₹{price}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Payment & Choose Button Area */}
              <div className="p-4 bg-neutral-950 border-t border-neutral-900 space-y-3 shrink-0">
                {/* Payment Selector: Cash with > */}
                <div
                  onClick={() =>
                    setPaymentMethod((prev) => (prev === 'Cash' ? 'Uber Cash' : 'Cash'))
                  }
                  className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 hover:bg-neutral-850 cursor-pointer transition"
                >
                  <div className="flex items-center space-x-2.5">
                    <span className="text-base">💵</span>
                    <span className="text-xs font-bold text-white">{paymentMethod}</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400" />
                </div>

                {/* Auth Notice Card if user is not logged in */}
                {!isUserLoggedIn && (
                  <div className="flex items-center justify-between p-3 rounded-2xl bg-neutral-900 border border-amber-500/40 text-xs text-neutral-300 shadow-sm animate-in fade-in duration-200">
                    <div className="flex items-center space-x-2.5">
                      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                      <div>
                        <div className="font-bold text-white">Sign in required</div>
                        <div className="text-[11px] text-neutral-400">Log in or create an account to book your ride</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequireLogin}
                      className="px-3.5 py-1.5 rounded-full bg-white text-black font-bold text-xs hover:bg-neutral-200 transition shrink-0 ml-2 shadow cursor-pointer"
                    >
                      Log in
                    </button>
                  </div>
                )}

                {/* High-contrast White CTA: "Choose {selectedTier.name}" or "Log in to book {selectedTier.name}" */}
                <button
                  type="button"
                  disabled={requestingRide || isIdenticalLocation || !pickup || !dropoff}
                  onClick={!isUserLoggedIn ? handleRequireLogin : handleRequestRide}
                  className="w-full py-4 rounded-2xl bg-white hover:bg-neutral-200 active:scale-[0.99] disabled:bg-neutral-700 disabled:text-neutral-400 text-black font-extrabold text-base shadow-2xl transition-all flex items-center justify-center space-x-2 cursor-pointer"
                >
                  {requestingRide ? (
                    <>
                      <span className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                      <span>Contacting Uber dispatch...</span>
                    </>
                  ) : !isUserLoggedIn ? (
                    <>
                      <User className="w-4 h-4 text-black" />
                      <span>Log in to book {selectedTier?.name || 'Ride'}</span>
                    </>
                  ) : (
                    <span>Choose {selectedTier.name}</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SCREEN 2: FINDING YOUR DRIVER (RADAR SONAR)                   */}
          {/* ------------------------------------------------------------- */}
          {isFindingDriver && (
            <div className="flex-1 overflow-y-auto min-h-0 p-6 flex flex-col items-center text-center space-y-6 bg-black">
              <div className="relative w-44 h-44 flex items-center justify-center my-4">
                <div className="absolute w-40 h-40 rounded-full border-2 border-emerald-500/30 animate-radar" />
                <div
                  className="absolute w-32 h-32 rounded-full border-2 border-emerald-500/50 animate-radar"
                  style={{ animationDelay: '0.6s' }}
                />
                <div
                  className="absolute w-24 h-24 rounded-full border-2 border-emerald-500/70 animate-radar"
                  style={{ animationDelay: '1.2s' }}
                />
                <div className="relative z-10 w-20 h-20 bg-neutral-900 rounded-full flex items-center justify-center text-white shadow-2xl ring-4 ring-emerald-500/20">
                  <Car className="w-9 h-9 text-emerald-400 animate-pulse" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center space-x-2 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 rounded-full">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                    Broadcasting Request
                  </span>
                </div>
                <h2 className="text-xl font-extrabold text-white">
                  Finding your driver...
                </h2>
                <p className="text-xs text-neutral-400 max-w-xs mx-auto">
                  Alerting all {getDriversForTier(selectedTier.id).length} compatible {selectedTier.name} drivers nearby. The first driver to accept will be dispatched to you.
                </p>
              </div>

              <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                <div className="bg-emerald-500 h-full animate-timer-bar" />
              </div>

              {/* Secure Ride PIN Display for Rider */}
              <div className="w-full bg-neutral-900 border border-neutral-800 rounded-2xl p-4 text-center space-y-1 shadow-lg">
                <div className="text-[11px] text-neutral-400 uppercase tracking-wider font-bold">
                  Your Secure Ride PIN
                </div>
                <div className="text-3xl font-black tracking-widest text-emerald-400 font-mono">
                  {ridePin}
                </div>
                <div className="text-[11px] text-neutral-400 flex items-center justify-center space-x-1.5 pt-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Share verbally with driver upon arrival to start trip</span>
                </div>
              </div>

              <div className="w-full bg-neutral-900 rounded-2xl p-4 border border-neutral-800 text-left space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-neutral-400">Selected Tier:</span>
                  <span className="font-bold text-white">{selectedTier.name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-400">Fleet Broadcast:</span>
                  <span className="font-bold text-emerald-400">
                    {getDriversForTier(selectedTier.id).length} drivers notified (First to accept wins)
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-400">Pickup:</span>
                  <span className="font-medium text-white truncate max-w-[200px]">
                    {pickup.name}
                  </span>
                </div>
                {dropoff && (
                  <div className="flex justify-between items-center">
                    <span className="text-neutral-400">Dropoff:</span>
                    <span className="font-medium text-white truncate max-w-[200px]">
                      {dropoff.name}
                    </span>
                  </div>
                )}
              </div>

              <div className="w-full">
                <button
                  type="button"
                  onClick={handleCancelRide}
                  className="w-full py-3 rounded-xl bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-neutral-300 hover:text-white font-bold text-xs transition cursor-pointer shadow-sm"
                >
                  Cancel Request
                </button>
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SCREEN 3: DRIVER ARRIVING                                     */}
          {/* ------------------------------------------------------------- */}
          {isDriverArriving && activeDisplayDriver && (
            <div className="flex-1 overflow-y-auto min-h-0 p-5 space-y-5 bg-black animate-in fade-in duration-300">
              <div className="bg-emerald-950/70 border border-emerald-800/80 rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                      Driver is arriving
                    </span>
                  </div>
                  <h2 className="text-lg font-extrabold text-white mt-0.5">
                    Arriving in ~3 mins
                  </h2>
                  <p className="text-xs text-neutral-400">
                    {activeDisplayDriver.vehicle} • {activeDisplayDriver.plate}
                  </p>
                </div>

                <div className="bg-neutral-900 border border-neutral-800 text-white px-3.5 py-2 rounded-xl text-center shadow-md">
                  <div className="text-[9px] uppercase font-bold text-neutral-400">
                    Ride PIN
                  </div>
                  <div className="text-lg font-black tracking-widest text-emerald-400 font-mono">
                    {ridePin}
                  </div>
                </div>
              </div>

              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3.5">
                    <div className="relative">
                      <div className="w-12 h-12 rounded-full bg-neutral-800 text-white flex items-center justify-center font-bold text-lg ring-2 ring-emerald-500">
                        {activeDisplayDriver.name.split(' ').map(n => n[0]).join('')}
                      </div>
                      <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-white p-0.5 rounded-full">
                        <ShieldCheck className="w-3.5 h-3.5" />
                      </div>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-white">
                        {activeDisplayDriver.name}
                      </h3>
                      <div className="flex items-center space-x-1.5 text-xs text-neutral-400">
                        <span className="flex items-center font-bold text-white">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 mr-0.5" />
                          {activeDisplayDriver.rating}
                        </span>
                        <span>•</span>
                        <span>{activeDisplayDriver.trips || '1,420'} trips</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs font-bold text-white">
                      {activeDisplayDriver.vehicle}
                    </div>
                    <div className="inline-block mt-0.5 px-2 py-0.5 bg-neutral-800 border border-neutral-700 rounded font-mono text-[11px] font-bold text-neutral-200">
                      {activeDisplayDriver.plate}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-neutral-800">
                  <button
                    type="button"
                    onClick={handleCallDriver}
                    className="flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold transition cursor-pointer"
                  >
                    <Phone className="w-4 h-4 text-emerald-400" />
                    <span>Call Driver</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setChatOpen(true)}
                    className="flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold transition cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 text-blue-400" />
                    <span>Chat Driver</span>
                  </button>
                </div>
              </div>

              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-start space-x-2.5">
                  <MapPin className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">
                      Meet at {pickup.name}
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      {pickup.address}
                    </div>
                  </div>
                </div>
              </div>

            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SCREEN 4: DRIVER ARRIVED                                      */}
          {/* ------------------------------------------------------------- */}
          {isDriverArrived && activeDisplayDriver && (
            <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-black animate-in fade-in duration-300">
              <div className="bg-emerald-600 text-white rounded-2xl p-4 shadow-lg flex items-center justify-between">
                <div>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      title="Back to Home (Minimize to floating bubble)"
                      className="p-1 -ml-1 text-emerald-100 hover:text-white hover:bg-emerald-700/50 rounded-full transition cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-100">
                      Driver Has Arrived!
                    </span>
                  </div>
                  <h2 className="text-lg font-black mt-0.5">
                    Meet {activeDisplayDriver.name} at Pickup Spot
                  </h2>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    {activeDisplayDriver.vehicle} • {activeDisplayDriver.plate}
                  </p>
                </div>

                <div className="bg-white text-black px-3.5 py-2 rounded-xl text-center shadow">
                  <div className="text-[9px] uppercase font-bold text-neutral-500">
                    RIDE PIN
                  </div>
                  <div className="text-xl font-black tracking-widest text-emerald-600 font-mono">
                    {ridePin}
                  </div>
                </div>
              </div>

              <div className="bg-neutral-900 text-white rounded-2xl p-5 text-center space-y-1.5 shadow-md border border-neutral-800">
                <div className="text-xs text-neutral-400 uppercase tracking-wider font-semibold">
                  Share this PIN with driver to start ride
                </div>
                <div className="text-4xl font-black tracking-[0.3em] text-emerald-400 font-mono py-1">
                  {ridePin}
                </div>
                <div className="text-[11px] text-neutral-400">
                  Driver will verify PIN on their device to begin trip navigation
                </div>
              </div>

              {/* Waiting for Driver to Enter PIN Status */}
              <div className="p-4 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center space-x-3.5 text-xs text-neutral-300 shadow-md">
                <div className="w-9 h-9 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                </div>
                <div>
                  <div className="font-bold text-white text-sm">Waiting for Driver to Start Trip</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    Give this 4-digit PIN verbally to {activeDisplayDriver.name}. Your trip starts automatically once verified.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SCREEN 5: ON TRIP / TRIP IN PROGRESS                          */}
          {/* ------------------------------------------------------------- */}
          {isOnTrip && activeDisplayDriver && (
            <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-black animate-in fade-in duration-300">
              <div className="bg-neutral-900 text-white rounded-3xl p-5 shadow-2xl relative overflow-hidden border border-neutral-800">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      title="Back to Home (Minimize to floating bubble)"
                      className="p-1.5 -ml-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-full transition cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="inline-flex items-center space-x-2 bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 rounded-full">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                      <span className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                        Trip in Progress
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs text-neutral-400 font-medium">Estimated Arrival</div>
                    <div className="text-base font-black text-white font-mono">
                      {remainingMinutes} mins
                    </div>
                  </div>
                </div>

                <h1 className="text-xl font-black text-white tracking-tight">
                  Heading to {dropoff?.name || currentRide?.destination?.name || currentRide?.dropoff?.name || 'Destination'}
                </h1>
                <p className="text-xs text-neutral-400 truncate mt-0.5">
                  {dropoff?.address || currentRide?.destination?.address || currentRide?.dropoff?.address || ''}
                </p>

                <div className="mt-5 space-y-1.5">
                  <div className="flex justify-between items-center text-[11px] font-semibold text-neutral-400">
                    <div className="flex items-center space-x-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Pickup</span>
                    </div>
                    <span className="text-emerald-400 font-bold">{routeProgress}% completed</span>
                    <div className="flex items-center space-x-1">
                      <Flag className="w-3 h-3 text-white" />
                      <span>Destination</span>
                    </div>
                  </div>

                  <div className="w-full bg-neutral-800 h-2.5 rounded-full overflow-hidden p-0.5">
                    <div
                      className="bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-300 h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(4, routeProgress)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Telemetry */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3 text-center">
                  <div className="flex items-center justify-center space-x-1 text-neutral-400 mb-1">
                    <Gauge className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="text-[10px] font-bold uppercase">Speed</span>
                  </div>
                  <div className="text-base font-black text-white font-mono">
                    {liveSpeedKmh} <span className="text-[10px] font-normal text-neutral-400">km/h</span>
                  </div>
                </div>

                <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3 text-center">
                  <div className="flex items-center justify-center space-x-1 text-neutral-400 mb-1">
                    <Clock className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="text-[10px] font-bold uppercase">ETA</span>
                  </div>
                  <div className="text-base font-black text-white font-mono">
                    {remainingMinutes} <span className="text-[10px] font-normal text-neutral-400">mins</span>
                  </div>
                </div>

                <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3 text-center">
                  <div className="flex items-center justify-center space-x-1 text-neutral-400 mb-1">
                    <Navigation className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="text-[10px] font-bold uppercase">Distance</span>
                  </div>
                  <div className="text-base font-black text-white font-mono">
                    {remainingDistanceKm} <span className="text-[10px] font-normal text-neutral-400">km</span>
                  </div>
                </div>
              </div>

              {/* Driver info */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3.5">
                    <div className="w-11 h-11 rounded-full bg-neutral-800 text-white flex items-center justify-center font-bold text-sm ring-2 ring-emerald-500">
                      {activeDisplayDriver.name.split(' ').map(n => n[0]).join('')}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        {activeDisplayDriver.name}
                      </h3>
                      <div className="text-xs text-neutral-400">
                        {activeDisplayDriver.vehicle} • {activeDisplayDriver.plate}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleShareTrip}
                    className="flex items-center space-x-1 px-3 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-neutral-800">
                  <button
                    type="button"
                    onClick={handleCallDriver}
                    className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold transition cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Call Driver</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setChatOpen(true)}
                    className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold transition cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
                    <span>Chat Driver</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleFastForwardTrip}
                  className="w-full py-3.5 px-4 rounded-xl bg-white hover:bg-neutral-200 text-black font-extrabold text-xs flex items-center justify-center space-x-2 shadow-lg transition"
                >
                  <FastForward className="w-4 h-4 text-black" />
                  <span>Fast-Forward Trip (Complete in 3s)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCurrentRide((prev) => ({ ...(prev || {}), status: 'completed' }));
                    setShowCompletedModal(true);
                    onTripStateChange?.('completed');
                    recordTripInHistory(calculatedFare);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl border border-neutral-800 hover:bg-neutral-900 text-neutral-400 font-semibold text-xs transition"
                >
                  End Ride Early
                </button>
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SCREEN D: NO DRIVER FOUND                                     */}
          {/* ------------------------------------------------------------- */}
          {isNoDriver && (
            <div className="flex-1 overflow-y-auto p-6 text-center space-y-4 bg-black">
              <div className="w-16 h-16 bg-red-950/80 text-red-400 rounded-full flex items-center justify-center mx-auto border border-red-800">
                <AlertCircle className="w-8 h-8" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">
                  No drivers available
                </h2>
                <p className="text-xs text-neutral-400 max-w-xs mx-auto mt-1">
                  All nearby drivers are currently occupied. Please try again or choose a different tier.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelRide}
                className="w-full py-3 rounded-xl bg-white text-black font-bold text-sm"
              >
                Retry Search
              </button>
            </div>
          )}
        </div>

        {/* ==================== RIGHT LIVE MAP VIEWPORT ==================== */}
        <div className="relative flex-1 h-full w-full bg-neutral-900">
          {/* Map Click Mode Banner for Pickup or Dropoff */}
          {mapPickMode === 'pickup' && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] bg-black/90 border border-blue-500/80 px-4 py-2.5 rounded-full shadow-2xl flex items-center space-x-3 text-white backdrop-blur-md animate-in slide-in-from-top-4">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping shrink-0" />
              <span className="text-xs font-bold whitespace-nowrap">Click anywhere on the map to set pickup location</span>
              <button
                type="button"
                onClick={() => setMapPickMode(null)}
                className="p-1 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-white cursor-pointer ml-1"
                title="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <MapContainer
            center={[pickup?.lat || 28.4506, pickup?.lng || 77.5842]}
            zoom={13}
            zoomControl={false}
            scrollWheelZoom={true}
            className="w-full h-full"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            <MapBoundsController
              pickup={pickup}
              dropoff={dropoff}
              driverPos={carPosition}
              isOnTrip={isOnTrip}
            />

            <MapClickHandler
              mapPickMode={mapPickMode}
              onLocationPicked={handleMapLocationPicked}
            />

            {/* Roaming mixed fleet vehicles (Cars, Autos, Bikes) with ETA badge */}
            {!isOnTrip &&
              nearbyDrivers.map((nd, idx) => {
                const firstMatchingIdx = nearbyDrivers.findIndex((d) => d.isSelectedTierMatch);
                const isPrimaryEta = idx === (firstMatchingIdx >= 0 ? firstMatchingIdx : 0);
                return (
                  <Marker
                    key={nd.id}
                    position={[nd.lat, nd.lng]}
                    icon={createNearbyCarIcon(
                      nd.vehicleType,
                      isPrimaryEta ? (selectedTier?.eta || '5 min') : null,
                      nd.isSelectedTierMatch
                    )}
                  />
                );
              })}

            {/* Pickup Marker */}
            {pickup?.lat && pickup?.lng && (
              <Marker
                position={[pickup.lat, pickup.lng]}
                icon={createPickupIcon()}
              />
            )}

            {/* Dropoff Marker */}
            {dropoff?.lat && dropoff?.lng && (
              <Marker
                position={[dropoff.lat, dropoff.lng]}
                icon={createDropoffIcon()}
              />
            )}

            {/* Route Polyline */}
            {routeCoordinates.length > 0 && (
              <>
                <Polyline
                  positions={routeCoordinates}
                  pathOptions={{
                    color: '#000000',
                    weight: 8,
                    opacity: 0.25,
                    lineCap: 'round',
                    lineJoin: 'round'
                  }}
                />
                <Polyline
                  positions={routeCoordinates}
                  pathOptions={{
                    color: '#000000',
                    weight: 5,
                    opacity: 0.95,
                    lineCap: 'round',
                    lineJoin: 'round'
                  }}
                />
              </>
            )}

            {/* Active Moving Vehicle Marker */}
            {carPosition && (
              <Marker
                position={[carPosition.lat, carPosition.lng]}
                icon={createCarIcon(carBearing, true, activeDisplayDriver?.vehicleType || 'car')}
              />
            )}
          </MapContainer>

          {/* Floating Map Overlay Badge */}
          <div className="absolute top-4 right-4 z-20 bg-black/90 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-lg border border-neutral-800 flex items-center space-x-2 text-xs font-semibold text-white">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Bennett University • Delhi NCR Fleet</span>
          </div>

          {/* In-Trip Floating Quick Badge on Map */}
          {isOnTrip && (
            <div className="absolute bottom-6 left-6 z-20 bg-black/90 backdrop-blur-md text-white px-4 py-2 rounded-2xl shadow-xl border border-neutral-700 flex items-center space-x-3 text-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <div>
                <span className="font-bold text-white">Live Speed:</span>{' '}
                <span className="font-mono text-emerald-400 font-extrabold">{liveSpeedKmh} km/h</span>
              </div>
              <span className="text-neutral-500">|</span>
              <div>
                <span className="font-bold text-white">Remaining:</span>{' '}
                <span className="font-mono text-white font-extrabold">{remainingDistanceKm} km</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ==================== REAL-TIME RIDE STARTED POPUP MODAL (SOCKETS + SOUND) ==================== */}
      {showRideStartedModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-neutral-950 text-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-neutral-800 text-center space-y-5 animate-in zoom-in-95 duration-200 relative overflow-hidden">
            {/* Top ambient glow */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-20 bg-emerald-500/20 rounded-full blur-2xl pointer-events-none" />

            {/* Close button */}
            <button
              type="button"
              onClick={() => setShowRideStartedModal(false)}
              className="absolute top-4 right-4 p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-800 transition"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Icon beacon */}
            <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-emerald-500/30 animate-ping opacity-75" />
              <div className="relative w-14 h-14 rounded-full bg-emerald-500 text-black flex items-center justify-center shadow-lg shadow-emerald-500/40">
                <ShieldCheck className="w-8 h-8 stroke-[2.5]" />
              </div>
            </div>

            {/* Status pill & title */}
            <div className="space-y-1.5">
              <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-800 text-[11px] font-extrabold text-emerald-300 uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>PIN Verified • Socket Event</span>
              </div>
              <h2 className="text-2xl font-black text-white tracking-tight">
                Ride Started!
              </h2>
              <p className="text-xs text-neutral-300 leading-relaxed max-w-xs mx-auto">
                Your 4-digit PIN was verified. You are on your way with{' '}
                <strong className="text-white">{activeDisplayDriver.name}</strong>.
              </p>
            </div>

            {/* Trip details card */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 text-left space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-full bg-neutral-800 border border-emerald-500/40 flex items-center justify-center text-xs font-black text-white">
                    {activeDisplayDriver.name.split(' ').map((n) => n[0]).join('')}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">
                      {activeDisplayDriver.name}
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      ★ {activeDisplayDriver.rating} • {activeDisplayDriver.vehicle}
                    </div>
                  </div>
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-neutral-950 border border-neutral-700 font-mono text-[11px] font-bold text-neutral-200">
                  {activeDisplayDriver.plate}
                </div>
              </div>

              <div className="flex items-start space-x-2 text-xs">
                <MapPin className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div className="truncate">
                  <span className="text-[10px] uppercase font-bold text-neutral-400 block">
                    Heading to:
                  </span>
                  <span className="font-bold text-white truncate block">
                    {dropoff?.name || currentRide?.destination?.name || 'Destination'}
                  </span>
                </div>
              </div>
            </div>

            {/* Seatbelt Safety Advice */}
            <div className="text-[11px] text-neutral-400 flex items-center justify-center space-x-2 bg-neutral-900/50 py-2 px-3 rounded-xl border border-neutral-800/60">
              <span className="text-emerald-400 font-bold">✓</span>
              <span>Seatbelts are mandatory for all passengers.</span>
            </div>

            {/* Got It Button */}
            <button
              type="button"
              onClick={() => setShowRideStartedModal(false)}
              className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs transition shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
            >
              <span>View Live Trip</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== SCREEN 6: RIDE COMPLETED RECEIPT MODAL ==================== */}
      {showCompletedModal && createPortal(
        <div className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-neutral-950 text-white rounded-3xl max-w-md w-full shadow-2xl border border-neutral-800 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-black p-6 text-center space-y-2 border-b border-neutral-800">
              <div className="w-14 h-14 bg-emerald-500 text-black rounded-full flex items-center justify-center mx-auto shadow-lg">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-black tracking-tight text-white">You've Arrived!</h2>
              <p className="text-xs text-neutral-400">
                Hope you had a comfortable trip to {dropoff?.name || 'your destination'}
              </p>
            </div>

            <div className="p-6 space-y-5">
              <div className="text-center">
                <div className="text-3xl font-black text-white">
                  ₹{calculatedFare + selectedTip}
                </div>
                <div className="text-xs text-neutral-400 mt-0.5">
                  {hasPaid ? `Paid via ${paymentMethod}` : `Total Due via ${paymentMethod}`}
                </div>
              </div>

              {/* Mock Payment Button (Requirement: Pay amount button click) */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-neutral-300">Payment</div>
                {!hasPaid ? (
                  <button
                    type="button"
                    onClick={() => setHasPaid(true)}
                    className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-sm shadow-xl transition flex items-center justify-center space-x-2 active:scale-98 cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4 text-black" />
                    <span>Pay ₹{calculatedFare + selectedTip} Now ({paymentMethod})</span>
                  </button>
                ) : (
                  <div className="w-full py-3 px-4 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-400 font-bold text-xs flex items-center justify-center space-x-2 shadow-sm animate-in fade-in">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>✓ ₹{calculatedFare + selectedTip} Paid Successfully ({paymentMethod})</span>
                  </div>
                )}
              </div>

              <div className="bg-neutral-900 rounded-2xl p-4 border border-neutral-800 text-xs space-y-2.5">
                <div className="flex justify-between text-neutral-400">
                  <span>Driver</span>
                  <span className="font-semibold text-white">{activeDisplayDriver.name} ({activeDisplayDriver.vehicle})</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>Base Fare</span>
                  <span className="font-semibold text-white">₹{baseFare}.00</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>Distance Charge</span>
                  <span className="font-semibold text-white">₹{distanceCharge}.00</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>Taxes, Tolls & Fees</span>
                  <span className="font-semibold text-white">₹{taxesAndFees}.00</span>
                </div>
                {selectedTip > 0 && (
                  <div className="flex justify-between text-emerald-400 font-medium">
                    <span>Driver Tip</span>
                    <span className="font-bold">₹{selectedTip}.00</span>
                  </div>
                )}
                <div className="pt-2 border-t border-neutral-800 flex justify-between font-bold text-sm text-white">
                  <span>Total Fare</span>
                  <span>₹{calculatedFare + selectedTip}.00</span>
                </div>
              </div>

              {/* Tip Selection */}
              <div>
                <label className="block text-xs font-bold text-neutral-300 mb-2">
                  Add a tip for {activeDisplayDriver.name}?
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[0, 20, 50, 100].map((tipAmount) => (
                    <button
                      key={tipAmount}
                      type="button"
                      onClick={() => setSelectedTip(tipAmount)}
                      className={`py-2 rounded-xl text-xs font-bold border transition ${
                        selectedTip === tipAmount
                          ? 'bg-white text-black border-white'
                          : 'bg-neutral-900 text-neutral-300 border-neutral-800 hover:bg-neutral-800'
                      }`}
                    >
                      {tipAmount === 0 ? 'No tip' : `₹${tipAmount}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Rating */}
              <div className="text-center space-y-2">
                <div className="text-xs font-bold text-neutral-300">
                  Rate your trip with {activeDisplayDriver.name}
                </div>
                <div className="flex justify-center space-x-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className="p-1 hover:scale-110 transition"
                    >
                      <Star
                        className={`w-7 h-7 ${
                          star <= rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-neutral-700'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-neutral-400 font-medium">
                  {rating === 5 ? '5.0 ★ Excellent Driver' : `${rating}.0 ★ Driver rated`}
                </div>
              </div>

              <button
                type="button"
                onClick={handleFinishAndReset}
                className="w-full py-4 rounded-xl bg-white hover:bg-neutral-200 text-black font-extrabold text-sm shadow-xl transition"
              >
                Done / Book another ride
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ==================== RIDE HISTORY / PAST TRIPS MODAL ==================== */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-950 text-white rounded-3xl max-w-lg w-full max-h-[85vh] shadow-2xl border border-neutral-800 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-black px-6 py-5 flex items-center justify-between shrink-0 border-b border-neutral-800">
              <div className="flex items-center space-x-2.5">
                <History className="w-5 h-5 text-emerald-400" />
                <h2 className="text-lg font-black tracking-tight text-white">Your Activity / Past Trips</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="text-neutral-400 hover:text-white transition p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 divide-y divide-neutral-900">
              {rideHistory.length === 0 ? (
                <div className="text-center py-12 text-neutral-400 text-sm">
                  No previous trips found.
                </div>
              ) : (
                rideHistory.map((hist, idx) => (
                  <div key={hist.id || idx} className="pt-3.5 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-semibold text-neutral-400">{hist.date}</span>
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800">
                          {hist.status || 'Completed'}
                        </span>
                      </div>
                      <div className="text-base font-extrabold text-white">
                        ₹{hist.fare}
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center space-x-2 text-neutral-300">
                        <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        <span className="font-semibold truncate">{hist.pickup}</span>
                      </div>
                      <div className="flex items-center space-x-2 text-neutral-300">
                        <div className="w-2 h-2 rounded-sm bg-white shrink-0" />
                        <span className="font-semibold truncate">{hist.dropoff}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-neutral-400 pt-1">
                      <span>{hist.tier} • {hist.driverName}</span>
                      <span className="font-mono bg-neutral-900 px-1.5 py-0.5 rounded text-neutral-300 border border-neutral-800">
                        {hist.plate}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 bg-black border-t border-neutral-900 shrink-0">
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="w-full py-3 rounded-xl bg-white hover:bg-neutral-200 text-black font-bold text-xs shadow transition"
              >
                Close Activity
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CHANGE PICKUP / SOURCE LOCATION MODAL ==================== */}
      {showPickupModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-950 text-white rounded-3xl max-w-lg w-full max-h-[85vh] shadow-2xl border border-neutral-800 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="bg-black px-6 py-5 flex items-center justify-between shrink-0 border-b border-neutral-800">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 rounded-full bg-blue-500/10 border border-blue-500/40 flex items-center justify-center text-blue-400">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-black tracking-tight text-white">Change Pickup Location</h2>
                  <p className="text-[11px] text-neutral-400">Where should your driver partner meet you?</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPickupModal(false)}
                className="text-neutral-400 hover:text-white transition p-1.5 rounded-full hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input Bar */}
            <div className="p-4 border-b border-neutral-900 bg-neutral-900/40 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={pickupModalInputRef}
                  type="text"
                  value={pickupSearchQuery}
                  onChange={(e) => handlePickupModalSearch(e.target.value)}
                  placeholder="Search pickup address, metro, landmark, society..."
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-2xl pl-10 pr-10 py-3 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-blue-500 transition shadow-inner"
                />
                {pickupSearchQuery && (
                  <button
                    type="button"
                    onClick={() => handlePickupModalSearch('')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white p-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Quick Actions Row */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleUseGpsLocation}
                  className="p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-850 active:bg-neutral-800 border border-neutral-800 flex items-center space-x-2.5 transition cursor-pointer group text-left"
                >
                  <div className="w-7 h-7 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0 group-hover:bg-blue-500/20">
                    <LocateFixed className="w-3.5 h-3.5" />
                  </div>
                  <div className="truncate">
                    <div className="text-[11px] font-bold text-white group-hover:text-blue-400 transition truncate">
                      Current GPS
                    </div>
                    <div className="text-[10px] text-neutral-400 truncate">
                      Detect live location
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowPickupModal(false);
                    setMapPickMode('pickup');
                  }}
                  className="p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-850 active:bg-neutral-800 border border-neutral-800 flex items-center space-x-2.5 transition cursor-pointer group text-left"
                >
                  <div className="w-7 h-7 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 group-hover:bg-emerald-500/20">
                    <Crosshair className="w-3.5 h-3.5" />
                  </div>
                  <div className="truncate">
                    <div className="text-[11px] font-bold text-white group-hover:text-emerald-400 transition truncate">
                      Choose on Map
                    </div>
                    <div className="text-[10px] text-neutral-400 truncate">
                      Drop pin on map
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Suggestions & Search Results List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-1.5 min-h-[220px]">
              {pickupSearchQuery.trim().length >= 2 ? (
                /* Dynamic Geocoding Search Results */
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold text-blue-400 uppercase tracking-wider px-1 pb-1">
                    <span>Search Results ({pickupModalSuggestions.length})</span>
                    {isSearchingPickupModal && (
                      <span className="text-neutral-400 animate-pulse lowercase font-normal">
                        searching...
                      </span>
                    )}
                  </div>
                  {pickupModalSuggestions.length === 0 && !isSearchingPickupModal && (
                    <div className="text-center py-8 text-neutral-500 text-xs">
                      No matching pickup locations found. Try a different landmark or metro.
                    </div>
                  )}
                  {pickupModalSuggestions.map((item) => {
                    const isSelected = pickup?.name?.toLowerCase() === item.name?.toLowerCase();
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleChoosePickupLocation(item)}
                        className={`w-full text-left p-3 rounded-2xl flex items-center justify-between transition cursor-pointer group ${
                          isSelected
                            ? 'bg-blue-950/40 border border-blue-500/50 text-white'
                            : 'hover:bg-neutral-900 border border-transparent'
                        }`}
                      >
                        <div className="flex items-start space-x-3 truncate mr-2">
                          <div className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected
                              ? 'bg-blue-500 border-blue-400 text-white'
                              : 'bg-neutral-900 border-neutral-800 text-neutral-400 group-hover:text-blue-400 group-hover:border-blue-500/50'
                          }`}>
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div className="truncate">
                            <div className="text-xs font-bold text-white truncate flex items-center space-x-2">
                              <span>{item.name}</span>
                              {item.category && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-400 uppercase font-semibold">
                                  {item.category}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                              {item.address}
                            </div>
                          </div>
                        </div>
                        {isSelected ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/40 shrink-0">
                            Current Pickup
                          </span>
                        ) : (
                          <ChevronRight className="w-4 h-4 text-neutral-600 group-hover:text-neutral-300 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                /* Curated Popular Pickup Points */
                <div className="space-y-1">
                  <div className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider px-1 pb-1">
                    Popular Pickup Locations
                  </div>
                  {LOCATIONS.map((loc) => {
                    const isSelected = pickup?.name?.toLowerCase() === loc.name?.toLowerCase();
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => handleChoosePickupLocation(loc)}
                        className={`w-full text-left p-3 rounded-2xl flex items-center justify-between transition cursor-pointer group ${
                          isSelected
                            ? 'bg-blue-950/40 border border-blue-500/50 text-white'
                            : 'hover:bg-neutral-900 border border-transparent'
                        }`}
                      >
                        <div className="flex items-start space-x-3 truncate mr-2">
                          <div className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected
                              ? 'bg-blue-500 border-blue-400 text-white'
                              : 'bg-neutral-900 border-neutral-800 text-neutral-400 group-hover:text-blue-400 group-hover:border-blue-500/50'
                          }`}>
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div className="truncate">
                            <div className="text-xs font-bold text-white truncate flex items-center space-x-2">
                              <span>{loc.name}</span>
                              {loc.id === LOCATIONS[0].id && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-neutral-800 text-emerald-400 font-semibold">
                                  Default Campus
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                              {loc.address}
                            </div>
                          </div>
                        </div>
                        {isSelected ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/40 shrink-0">
                            Current Pickup
                          </span>
                        ) : (
                          <ChevronRight className="w-4 h-4 text-neutral-600 group-hover:text-neutral-300 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 bg-black border-t border-neutral-900 shrink-0">
              <button
                type="button"
                onClick={() => setShowPickupModal(false)}
                className="w-full py-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white font-bold text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TOAST NOTIFICATIONS ==================== */}
      {showCallToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-neutral-900 text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center space-x-3 border border-neutral-800 animate-in slide-in-from-bottom-5">
          <Phone className="w-5 h-5 text-emerald-400 animate-bounce" />
          <div>
            <div className="text-xs font-bold">Calling {activeDisplayDriver.name}...</div>
            <div className="text-[10px] text-neutral-400">
              Connecting via Uber Secure Masked Line ({activeDisplayDriver.phone || '+91 98765 43210'})
            </div>
          </div>
        </div>
      )}

      {showShareToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-blue-600 text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center space-x-3 border border-blue-500 animate-in slide-in-from-bottom-5">
          <Share2 className="w-5 h-5 text-white animate-pulse" />
          <div>
            <div className="text-xs font-bold">Live Tracking Link Copied!</div>
            <div className="text-[10px] text-blue-100">
              Your family can track your live location until dropoff
            </div>
          </div>
        </div>
      )}

      {/* Real-Time VoIP Audio Call Modal */}
      {callState && callState.status !== 'ended' && (
        <ActiveCallModal
          callState={callState}
          currentRole="rider"
          onClose={() => setCallState(null)}
        />
      )}

      {/* Real-Time In-Trip Driver Chat Modal */}
      {chatOpen && (
        <ActiveChatModal
          rideId={currentRide?.id || 'live_ride'}
          currentRole="rider"
          currentUserId={activeRider?.id || 'rider_raghav'}
          currentUserName={activeRider?.name || 'Raghav Karnatak'}
          targetId={activeDisplayDriver?.id || 'driver_103'}
          targetName={activeDisplayDriver?.name || 'Driver Partner'}
          onClose={() => setChatOpen(false)}
        />
      )}
    </div>
  );
}

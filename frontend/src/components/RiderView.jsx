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
  fetchRemoteActiveTrips,
  syncRemoteActiveTrip,
  updateRemoteActiveTrip,
  deleteRemoteActiveTrip
} from '../services/api';
import { playRideStartedChime, playOfferAlertChime } from '../services/sound';
import ActiveCallModal from './ActiveCallModal';
import ActiveChatModal from './ActiveChatModal';
import {
  registerCommsWebSocket,
  initiateVoiceCall,
  getActiveCallState,
  isCallForEntity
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

// Map bounds controller to keep ride elements smoothly framed & responsive on mobile resize
function MapBoundsController({ pickup, dropoff, driverPos, isOnTrip }) {
  const map = useMap();
  const [sizeVersion, setSizeVersion] = useState(0);

  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();
    if (!container || typeof ResizeObserver === 'undefined') return;

    let lastWidth = container.clientWidth;
    let lastHeight = container.clientHeight;
    let rafId = null;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0 && (Math.abs(width - lastWidth) > 12 || Math.abs(height - lastHeight) > 12 || lastWidth === 0 || lastHeight === 0)) {
          lastWidth = width;
          lastHeight = height;
          if (rafId) cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(() => {
            map.invalidateSize({ animate: false });
            setSizeVersion((v) => v + 1);
          });
        }
      }
    });

    observer.observe(container);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();
    if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;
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

      const isCompact = container.clientHeight < 340 || (typeof window !== 'undefined' && window.innerWidth < 640);
      const pad = isCompact ? [36, 36] : [75, 75];

      if (markers.length > 1) {
        const bounds = L.latLngBounds(markers);
        map.fitBounds(bounds, {
          padding: pad,
          maxZoom: 15,
          animate: true,
          duration: 0.8
        });
      } else if (markers.length === 1) {
        map.setView(markers[0], 14, { animate: true });
      }
    } catch (err) {
      console.warn('[MapBounds] fitBounds error:', err);
    }
  }, [map, pickup?.lat, pickup?.lng, dropoff?.lat, dropoff?.lng, driverPos?.lat, driverPos?.lng, isOnTrip, sizeVersion]);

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
  const currentRiderProfile = activeRider;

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
  const TRIP_STATUS_RANK = {
    searching: 1,
    requested: 1,
    accepted: 2,
    arrived: 3,
    in_progress: 4,
    completed: 5,
    cancelled: 5,
    'no-driver-found': 5
  };

  const resolveDriverInfo = (trip, fallbackTierId = null) => {
    if (!trip) return null;
    if (trip.driver && trip.driver.name) {
      const fleetMatch = trip.driver.id
        ? FLEET_DRIVERS.find((d) => d.id === trip.driver.id)
        : null;
      return {
        ...(fleetMatch || {}),
        ...trip.driver,
        id: trip.driver.id || trip.driverId || fleetMatch?.id || 'driver_assigned',
        name: trip.driver.name || fleetMatch?.name || 'Driver Partner',
        vehicle: trip.driver.vehicle || fleetMatch?.vehicle || 'Uber Vehicle',
        plate: trip.driver.plate || fleetMatch?.plate || 'DL 01 UP 0000',
        phone: trip.driver.phone || fleetMatch?.phone || '+91 98765 43210',
        rating: trip.driver.rating || fleetMatch?.rating || '4.9',
        trips: trip.driver.trips || trip.driverTrips || fleetMatch?.trips || 1200,
        vehicleType:
          trip.driver.vehicleType ||
          trip.vehicleType ||
          fleetMatch?.vehicleType ||
          (trip.tier === 'uber_auto' ? 'auto' : trip.tier === 'bike_saver' ? 'moto' : 'car'),
        dLat: trip.driver.dLat || fleetMatch?.dLat || 0.004,
        dLng: trip.driver.dLng || fleetMatch?.dLng || 0.004
      };
    }
    const byId = trip.driverId ? FLEET_DRIVERS.find((d) => d.id === trip.driverId) : null;
    if (byId || trip.driverId || trip.driverName) {
      return {
        ...(byId || {}),
        id: trip.driverId || byId?.id || 'driver_assigned',
        name: trip.driverName || byId?.name || 'Driver Partner',
        vehicle: trip.vehicle || byId?.vehicle || 'Uber Vehicle',
        plate: trip.plate || byId?.plate || 'DL 01 UP 0000',
        phone: trip.phone || byId?.phone || '+91 98765 43210',
        rating: trip.rating || byId?.rating || '4.9',
        trips: trip.driverTrips || byId?.trips || 1200,
        vehicleType:
          trip.vehicleType ||
          byId?.vehicleType ||
          (trip.tier === 'uber_auto' ? 'auto' : trip.tier === 'bike_saver' ? 'moto' : 'car'),
        dLat: byId?.dLat || 0.004,
        dLng: byId?.dLng || 0.004
      };
    }
    if (fallbackTierId) {
      return getDriverForTier(fallbackTierId);
    }
    return null;
  };

  const resolvedInitialRiderId = propActiveRider?.id || riderId;
  const initialTrip = rideState || (resolvedInitialRiderId ? getActiveTrip(resolvedInitialRiderId) : null);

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
  const [driverInfo, setDriverInfo] = useState(() => resolveDriverInfo(initialTrip));
  const [ridePin, setRidePin] = useState(() => initialTrip?.pin || initialTrip?.otp || '4821');
  const [tripSubStatus, setTripSubStatus] = useState(() => {
    if (initialTrip?.status === 'completed') return 'completed';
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
  const choosingDropoffInputRef = useRef(null);
  const choosingRouteRef = useRef(null);
  const [showChoosingSuggestions, setShowChoosingSuggestions] = useState(false);

  // UI state
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [showRideStartedModal, setShowRideStartedModal] = useState(false);
  const hasTriggeredRideStartedRef = useRef(
    initialTrip?.status === 'in_progress' || initialTrip?.status === 'completed'
  );
  const hasCompletedTriggeredRef = useRef(initialTrip?.status === 'completed');
  const completedTripIdRef = useRef(initialTrip?.status === 'completed' ? (initialTrip.id || 'completed') : null);
  const seenRemoteTripIdRef = useRef(null);
  const lastAcceptedChimeIdRef = useRef(null);
  const lastArrivedChimeIdRef = useRef(null);
  const currentRideRef = useRef(currentRide);
  const activeRiderRef = useRef(activeRider);
  const calculatedFareRef = useRef(0);
  const driverInfoRef = useRef(driverInfo);
  const pickupRef = useRef(pickup);
  const dropoffRef = useRef(dropoff);
  const selectedTierRef = useRef(null);
  const onTripStateChangeRef = useRef(onTripStateChange);
  const onRideCompletedRef = useRef(onRideCompleted);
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
    const handleCallState = (e) => {
      const call = e.detail;
      if (!call || call.status === 'ended') {
        setCallState(null);
        return;
      }
      const myRiderId = activeRider?.id || currentRiderProfile?.id;
      const myRideId = currentRideRef.current?.id;
      if (isCallForEntity(call, { myId: myRiderId, myRole: 'rider', currentRideId: myRideId })) {
        setCallState(call);
      } else {
        setCallState(null);
      }
    };
    window.addEventListener('uber_call_state_changed', handleCallState);
    return () => window.removeEventListener('uber_call_state_changed', handleCallState);
  }, [activeRider?.id, currentRide?.id]);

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
    setShowChoosingSuggestions(false);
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
    setShowChoosingSuggestions(false);
    setFareData(null);
    setFareError(null);
    setRouteCoordinates([]);
    setMapPickMode(null);
  };

  useEffect(() => {
    if (!showChoosingSuggestions) return;
    const handleOutsideClick = (e) => {
      if (choosingRouteRef.current && !choosingRouteRef.current.contains(e.target)) {
        setShowChoosingSuggestions(false);
        setDropoffText((prev) => (prev.trim() ? prev : dropoff?.name || ''));
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [showChoosingSuggestions, dropoff?.name]);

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

  const receiptFare = Number(currentRide?.fare) > 0 ? Number(currentRide.fare) : calculatedFare;
  const baseFare = 30;
  const distanceCharge = Math.max(0, Math.round((fareData?.distanceKm || 12) * 12));
  const taxesAndFees = Math.max(0, receiptFare - baseFare - distanceCharge);

  // Keep refs fresh on every render for async pollers, intervals, and callbacks
  currentRideRef.current = currentRide;
  activeRiderRef.current = activeRider;
  calculatedFareRef.current = receiptFare;
  driverInfoRef.current = driverInfo;
  pickupRef.current = pickup;
  dropoffRef.current = dropoff;
  selectedTierRef.current = selectedTier;
  onTripStateChangeRef.current = onTripStateChange;
  onRideCompletedRef.current = onRideCompleted;

  // Record completed trip into isolated rider history
  const recordTripInHistory = useCallback(
    (totalFare, tripOverride = null) => {
      const riderObj = activeRiderRef.current || activeRider;
      const targetRiderId = riderObj?.id || tripOverride?.riderId || currentRideRef.current?.riderId;
      if (!targetRiderId) return;
      const resolvedDriver =
        resolveDriverInfo(tripOverride || currentRideRef.current) || driverInfoRef.current;
      const targetDriverId =
        resolvedDriver?.id || tripOverride?.driverId || currentRideRef.current?.driverId;
      const tripId =
        tripOverride?.id ||
        tripOverride?.rideId ||
        currentRideRef.current?.id ||
        `ride_${Date.now()}`;
      addRideToHistory({
        id: tripId,
        riderId: targetRiderId,
        source: tripOverride?.source || currentRideRef.current?.source || pickupRef.current || pickup,
        destination:
          tripOverride?.destination ||
          currentRideRef.current?.destination ||
          dropoffRef.current ||
          dropoff,
        fare: totalFare,
        tier:
          tripOverride?.tier ||
          currentRideRef.current?.tier ||
          selectedTierRef.current?.id ||
          selectedTier.id,
        tierName: selectedTierRef.current?.name || selectedTier.name,
        driver: resolvedDriver,
        driverId: targetDriverId,
        driverName: resolvedDriver?.name,
        vehicle: resolvedDriver?.vehicle,
        plate: resolvedDriver?.plate,
        status: 'Completed'
      });
      setHistoryVersion((v) => v + 1);
    },
    [pickup, dropoff, selectedTier, activeRider]
  );

  // Unified idempotent completion handler (cross-device polling, WebSocket, tab event, fast-forward)
  const triggerTripCompletedUI = useCallback(
    (compData = {}, { notifyRemote = false, creditBackendDriver = false } = {}) => {
      const prevRide = currentRideRef.current;
      const myRiderId = activeRiderRef.current?.id || currentRiderProfile?.id;
      const myRideId = prevRide?.id;

      // Strict Recipient Guard: Never show completion modal if this completed ride does not belong to this rider!
      if (compData?.riderId && myRiderId && compData.riderId !== myRiderId) {
        return;
      }
      if (compData?.id && myRideId && compData.id !== myRideId) {
        return;
      }
      if (!prevRide && !compData?.id) {
        return;
      }

      const tripId = compData?.id || compData?.rideId || prevRide?.id;

      // Strict Idempotency: Prevent responding multiple times when the trip is over
      if (tripId && completedTripIdRef.current === tripId && hasCompletedTriggeredRef.current) {
        return;
      }
      if (tripId) {
        completedTripIdRef.current = tripId;
      }

      const resolvedDriver =
        resolveDriverInfo(compData) || resolveDriverInfo(prevRide) || driverInfoRef.current;
      const finalFare =
        Number(compData?.fare) || Number(prevRide?.fare) || calculatedFareRef.current || 150;
      const mergedCompleted = {
        ...(prevRide || {}),
        ...(compData || {}),
        ...(tripId ? { id: tripId } : {}),
        ...(resolvedDriver
          ? {
              driver: resolvedDriver,
              driverId: resolvedDriver.id,
              driverName: resolvedDriver.name,
              vehicle: resolvedDriver.vehicle,
              plate: resolvedDriver.plate,
              phone: resolvedDriver.phone,
              rating: resolvedDriver.rating
            }
          : {}),
        fare: finalFare,
        status: 'completed'
      };

      if (arrivalIntervalRef.current) {
        clearInterval(arrivalIntervalRef.current);
        arrivalIntervalRef.current = null;
      }
      if (tripIntervalRef.current) {
        clearInterval(tripIntervalRef.current);
        tripIntervalRef.current = null;
      }

      if (resolvedDriver) setDriverInfo(resolvedDriver);
      setTripSubStatus('completed');
      setCurrentRide(mergedCompleted);
      setShowRideStartedModal(false);
      setShowCompletedModal(true);

      if (!hasCompletedTriggeredRef.current) {
        hasCompletedTriggeredRef.current = true;
        setHasPaid(false);
        playOfferAlertChime();
        onTripStateChangeRef.current?.('completed');
        recordTripInHistory(finalFare, mergedCompleted);
        if (creditBackendDriver && resolvedDriver?.id) {
          creditDriverTripEarnings(resolvedDriver.id, finalFare).catch(() => {});
        }
        if (notifyRemote && mergedCompleted.id) {
          updateRemoteActiveTrip(mergedCompleted.id, {
            status: 'completed',
            fare: finalFare,
            ...(resolvedDriver?.id
              ? { driverId: resolvedDriver.id, driverName: resolvedDriver.name }
              : {})
          }).catch(() => {});
        }
        if (onRideCompletedRef.current) {
          onRideCompletedRef.current({
            ...mergedCompleted,
            rideId: mergedCompleted.id
          });
        }
      }
    },
    [recordTripInHistory]
  );

  // Sync external rideState prop if provided (from App.jsx or DriverView)
  useEffect(() => {
    if (!rideState) {
      hasTriggeredRideStartedRef.current = false;
      hasCompletedTriggeredRef.current = false;
      seenRemoteTripIdRef.current = null;
      lastAcceptedChimeIdRef.current = null;
      lastArrivedChimeIdRef.current = null;
      setShowCompletedModal(false);
      setShowRideStartedModal(false);
      setCurrentRide(null);
      setDriverInfo(null);
      setCarPosition(null);
      setTripSubStatus('arriving');
      return;
    }

    if (rideState.status === 'completed') {
      const myRiderId = activeRiderRef.current?.id || currentRiderProfile?.id;
      if (rideState.riderId && myRiderId && rideState.riderId !== myRiderId) {
        return;
      }
      triggerTripCompletedUI(rideState);
      return;
    }

    const prev = currentRideRef.current;
    if (
      prev &&
      rideState.id &&
      prev.id === rideState.id &&
      (TRIP_STATUS_RANK[prev.status] || 0) > (TRIP_STATUS_RANK[rideState.status] || 0)
    ) {
      return;
    }

    const isNewRide = !prev || (rideState.id && prev.id !== rideState.id);
    if (isNewRide) {
      hasTriggeredRideStartedRef.current = false;
      hasCompletedTriggeredRef.current = false;
    }

    setCurrentRide((curr) => ({ ...(curr || {}), ...rideState }));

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

    const resolvedDriver = resolveDriverInfo(
      rideState,
      rideState.status && rideState.status !== 'searching' && rideState.status !== 'requested'
        ? rideState.tier
        : null
    );
    if (resolvedDriver) {
      setDriverInfo(resolvedDriver);
    } else if (rideState.status === 'searching' || rideState.status === 'requested') {
      setDriverInfo(null);
    }

    if (rideState.status === 'arrived') {
      setTripSubStatus('arrived');
      if (rideState.id && lastArrivedChimeIdRef.current !== rideState.id) {
        lastArrivedChimeIdRef.current = rideState.id;
        playOfferAlertChime();
      }
    } else if (rideState.status === 'in_progress') {
      setTripSubStatus('on_trip');
      if (!hasTriggeredRideStartedRef.current) {
        hasTriggeredRideStartedRef.current = true;
        playRideStartedChime();
        setShowRideStartedModal(true);
      }
    } else if (rideState.status === 'accepted') {
      setTripSubStatus('arriving');
      if (rideState.id && lastAcceptedChimeIdRef.current !== rideState.id) {
        lastAcceptedChimeIdRef.current = rideState.id;
        playOfferAlertChime();
      }
    } else if (rideState.status === 'searching' || rideState.status === 'requested') {
      setTripSubStatus('arriving');
    }
  }, [rideState, triggerTripCompletedUI]);

  // Active 1000ms cross-device real-time sync loop whenever currentRide or showCompletedModal exists
  useEffect(() => {
    if (
      (!currentRide && !showCompletedModal) ||
      ['cancelled', 'no-driver-found'].includes(currentRide?.status)
    ) {
      return;
    }

    let active = true;

    const pollRemoteTrip = async () => {
      const activeRide = currentRideRef.current;
      if (
        (!activeRide && !showCompletedModal) ||
        ['cancelled', 'no-driver-found'].includes(activeRide?.status)
      ) {
        return;
      }

      try {
        const remoteTrips = await fetchRemoteActiveTrips();
        if (!active || !Array.isArray(remoteTrips) || fetchRemoteActiveTrips.lastOk === false) {
          return;
        }

        const latestLocal = currentRideRef.current;
        const activeRider = activeRiderRef.current;
        const targetRiderId = activeRider?.id || latestLocal?.riderId;
        const currentTripId = latestLocal?.id || completedTripIdRef.current;

        // Helper: check if a remote trip belongs to the current rider, even if riderId strings
        // differ across devices (e.g. rider_user vs rider_raghav). Match by email or phone as fallback.
        const cleanPhone = (p) => (p || '').replace(/\D/g, '').slice(-10);
        const matchesRider = (rt) => {
          if (!rt) return false;
          if (targetRiderId && rt.riderId === targetRiderId) return true;
          if (activeRider?.email && rt.riderEmail && rt.riderEmail.toLowerCase() === activeRider.email.toLowerCase()) return true;
          if (activeRider?.phone && rt.riderPhone && cleanPhone(rt.riderPhone) && cleanPhone(rt.riderPhone) === cleanPhone(activeRider.phone)) return true;
          return false;
        };

        const remoteTrip =
          (currentTripId ? remoteTrips.find((rt) => rt?.id === currentTripId) : null) ||
          (targetRiderId || activeRider
            ? remoteTrips.find(
                (rt) =>
                  matchesRider(rt) &&
                  !['cancelled', 'no-driver-found'].includes(rt.status)
              )
            : null);

        if (!remoteTrip) {
          if (
            latestLocal &&
            (latestLocal.status === 'searching' || latestLocal.status === 'requested') &&
            seenRemoteTripIdRef.current !== latestLocal.id &&
            Date.now() - (latestLocal.localSavedAt || 0) > 1500
          ) {
            const res = await syncRemoteActiveTrip(latestLocal);
            if (res?.trip?.id) seenRemoteTripIdRef.current = res.trip.id;
          } else if (
            !showCompletedModal &&
            (latestLocal && ['accepted', 'arrived', 'in_progress', 'completed'].includes(latestLocal.status))
          ) {
            // The trip was finished or cleared on another device: cleanly return to Welcome screen!
            // (Do NOT reset if the receipt modal is open — user must dismiss it manually.)
            handleFinishAndReset();
          }
          return;
        }

        seenRemoteTripIdRef.current = remoteTrip.id;

        if (remoteTrip.status === 'completed') {
          saveActiveTrip(null, latestLocal.riderId || targetRiderId, false);
          triggerTripCompletedUI(remoteTrip);
          return;
        }

        if (remoteTrip.status === 'no-driver-found') {
          saveActiveTrip(null, latestLocal.riderId || targetRiderId, false);
          setCurrentRide((prev) => ({ ...(prev || {}), ...remoteTrip, status: 'no-driver-found' }));
          onTripStateChangeRef.current?.('no-driver-found');
          return;
        }

        if (remoteTrip.status === 'cancelled') {
          saveActiveTrip(null, latestLocal.riderId || targetRiderId, false);
          if (arrivalIntervalRef.current) {
            clearInterval(arrivalIntervalRef.current);
            arrivalIntervalRef.current = null;
          }
          if (tripIntervalRef.current) {
            clearInterval(tripIntervalRef.current);
            tripIntervalRef.current = null;
          }
          setCurrentRide(null);
          setDriverInfo(null);
          setCarPosition(null);
          setTripSubStatus('arriving');
          return;
        }

        // Cross-Device Voice Call Synchronization for Rider
        if (remoteTrip?.callState) {
          const myRiderId = activeRiderRef.current?.id || latestLocal.riderId;
          if (isCallForEntity(remoteTrip.callState, { myId: myRiderId, myRole: 'rider', currentRideId: latestLocal.id })) {
            const rawCall = localStorage.getItem('uber_active_call_state');
            const localCall = rawCall ? JSON.parse(rawCall) : null;
            if (!localCall || localCall.status !== remoteTrip.callState.status || localCall.startedAt !== remoteTrip.callState.startedAt) {
              localStorage.setItem('uber_active_call_state', JSON.stringify(remoteTrip.callState));
              window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: remoteTrip.callState }));
            }
          }
        } else {
          const rawCall = localStorage.getItem('uber_active_call_state');
          const localCall = rawCall ? JSON.parse(rawCall) : null;
          if (localCall && (localCall.status === 'ringing' || localCall.status === 'connected') && localCall.rideId === latestLocal.id) {
            localStorage.removeItem('uber_active_call_state');
            window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { status: 'ended', rideId: latestLocal.id } }));
          }
        }

        const remoteRank = TRIP_STATUS_RANK[remoteTrip.status] || 0;
        const localRank = TRIP_STATUS_RANK[latestLocal.status] || 0;
        if (remoteRank < localRank) {
          return;
        }

        if (
          remoteTrip.status === 'accepted' ||
          remoteTrip.status === 'arrived' ||
          remoteTrip.status === 'in_progress'
        ) {
          const nextDriver = resolveDriverInfo(
            remoteTrip,
            remoteTrip.tier || latestLocal.tier || selectedTierRef.current?.id
          );
          const needsStateUpdate =
            latestLocal.status !== remoteTrip.status ||
            latestLocal.driverId !== nextDriver?.id ||
            latestLocal.driverName !== nextDriver?.name ||
            !driverInfoRef.current ||
            driverInfoRef.current.id !== nextDriver?.id;

          if (!needsStateUpdate) return;

          const updatedRide = {
            ...latestLocal,
            ...remoteTrip,
            pin: remoteTrip.pin || remoteTrip.otp || latestLocal.pin || latestLocal.otp,
            otp: remoteTrip.otp || remoteTrip.pin || latestLocal.otp || latestLocal.pin,
            routeCoordinates:
              (Array.isArray(remoteTrip.routeCoordinates) && remoteTrip.routeCoordinates.length > 0
                ? remoteTrip.routeCoordinates
                : latestLocal.routeCoordinates) || null,
            ...(nextDriver
              ? {
                  driver: nextDriver,
                  driverId: nextDriver.id,
                  driverName: nextDriver.name,
                  vehicle: nextDriver.vehicle,
                  plate: nextDriver.plate,
                  phone: nextDriver.phone,
                  rating: nextDriver.rating
                }
              : {})
          };

          if (nextDriver) setDriverInfo(nextDriver);
          if (updatedRide.otp || updatedRide.pin) {
            setRidePin(updatedRide.otp || updatedRide.pin);
          }
          setCurrentRide(updatedRide);
          saveActiveTrip(updatedRide, updatedRide.riderId || targetRiderId, false);

          if (remoteTrip.status === 'accepted') {
            setTripSubStatus('arriving');
            onTripStateChangeRef.current?.('accepted');
            if (lastAcceptedChimeIdRef.current !== remoteTrip.id) {
              lastAcceptedChimeIdRef.current = remoteTrip.id;
              playOfferAlertChime();
            }
          } else if (remoteTrip.status === 'arrived') {
            if (arrivalIntervalRef.current) {
              clearInterval(arrivalIntervalRef.current);
              arrivalIntervalRef.current = null;
            }
            setTripSubStatus('arrived');
            if (pickupRef.current?.lat && pickupRef.current?.lng) {
              setCarPosition({
                lat: pickupRef.current.lat + 0.0002,
                lng: pickupRef.current.lng + 0.0002
              });
            }
            onTripStateChangeRef.current?.('arrived');
            if (lastArrivedChimeIdRef.current !== remoteTrip.id) {
              lastArrivedChimeIdRef.current = remoteTrip.id;
              playOfferAlertChime();
            }
          } else if (remoteTrip.status === 'in_progress') {
            if (arrivalIntervalRef.current) {
              clearInterval(arrivalIntervalRef.current);
              arrivalIntervalRef.current = null;
            }
            setTripSubStatus('on_trip');
            onTripStateChangeRef.current?.('in_progress');
            if (!hasTriggeredRideStartedRef.current) {
              hasTriggeredRideStartedRef.current = true;
              playRideStartedChime();
              setShowRideStartedModal(true);
            }
          }
        }
      } catch (_) {}
    };

    pollRemoteTrip();
    const interval = setInterval(pollRemoteTrip, 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [currentRide?.id, currentRide?.status, triggerTripCompletedUI]);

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
          const assignedDriver = resolveDriverInfo(
            {
              ...(event.data || {}),
              driverId: assignedDriverId,
              tier: selectedTierId
            },
            selectedTierId
          );

          setCurrentRide((prev) => ({
            ...(prev || {}),
            id: event.data?.rideId || event.rideId || prev?.id,
            status: 'accepted',
            driverId: assignedDriver.id,
            driverName: assignedDriver.name,
            driver: assignedDriver
          }));
          setDriverInfo(assignedDriver);
          setTripSubStatus('arriving');
          if (lastAcceptedChimeIdRef.current !== (event.data?.rideId || event.rideId || currentRideRef.current?.id)) {
            lastAcceptedChimeIdRef.current = event.data?.rideId || event.rideId || currentRideRef.current?.id;
            playOfferAlertChime();
          }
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
          triggerTripCompletedUI({
            ...(event.data || {}),
            rideId: event.data?.rideId || currentRideRef.current?.id,
            fare: event.data?.fare || currentRideRef.current?.fare
          });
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
  }, [token, currentRide?.id, onTripStateChange, selectedTierId, triggerTripCompletedUI]);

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

    // Reset per-ride notification & completion guards
    hasTriggeredRideStartedRef.current = false;
    hasCompletedTriggeredRef.current = false;
    seenRemoteTripIdRef.current = null;
    lastAcceptedChimeIdRef.current = null;
    lastArrivedChimeIdRef.current = null;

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
        riderEmail: currentRiderProfile?.email || '',
        riderPhone: currentRiderProfile?.phone || '',
        riderRating: currentRiderProfile?.rating || '5.00 ★',
        localSavedAt: Date.now()
      };

      setCurrentRide(activeRideObj);
      saveActiveTrip(activeRideObj, activeRideObj.riderId, false);
      if (onRideCreated) onRideCreated(activeRideObj);
      syncRemoteActiveTrip(activeRideObj)
        .then((res) => {
          if (res?.trip?.id) seenRemoteTripIdRef.current = res.trip.id;
        })
        .catch(() => {});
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
        riderEmail: selectedRider?.email || currentRiderProfile?.email || '',
        riderPhone: selectedRider?.phone || currentRiderProfile?.phone || '',
        riderRating: selectedRider?.rating || currentRiderProfile?.rating || '5.00 ★',
        localSavedAt: Date.now()
      };
      setCurrentRide(fallbackRide);
      saveActiveTrip(fallbackRide, fallbackRide.riderId, false);
      if (onRideCreated) onRideCreated(fallbackRide);
      syncRemoteActiveTrip(fallbackRide)
        .then((res) => {
          if (res?.trip?.id) seenRemoteTripIdRef.current = res.trip.id;
        })
        .catch(() => {});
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
      saveActiveTrip(null, currentRide.riderId, false);
    }
    hasTriggeredRideStartedRef.current = false;
    hasCompletedTriggeredRef.current = false;
    seenRemoteTripIdRef.current = null;
    lastAcceptedChimeIdRef.current = null;
    lastArrivedChimeIdRef.current = null;
    setCurrentRide(null);
    setDriverInfo(null);
    setCarPosition(null);
    setTripSubStatus('arriving');
    setRouteProgress(0);
    setRouteIndex(0);
    onRideReset?.();
  };

  // Synchronized cross-window and in-window ride completed listener
  useEffect(() => {
    const handleUberRideCompleted = (e) => {
      const comp = e.detail;
      if (!comp) return;

      const myRiderId = activeRiderRef.current?.id || currentRiderProfile?.id;
      const myRide = currentRideRef.current;
      if (!myRide) return;

      // Strict Recipient Verification: Completed trip MUST match this rider's active ride
      const isMyCompletedTrip =
        (comp.id && myRide.id && comp.id === myRide.id) ||
        (comp.riderId && myRiderId && comp.riderId === myRiderId && (!comp.id || comp.id === myRide.id));

      if (isMyCompletedTrip) {
        triggerTripCompletedUI(comp);
      }
    };
    window.addEventListener('uber_ride_completed', handleUberRideCompleted);
    return () => window.removeEventListener('uber_ride_completed', handleUberRideCompleted);
  }, [triggerTripCompletedUI, activeRider?.id]);

  // Synchronized cross-device trip finished / reset listener
  useEffect(() => {
    const handleUberRideReset = () => {
      // Do NOT close the receipt modal on cross-device reset — user must dismiss it manually.
      if (showCompletedModal) return;
      handleFinishAndReset();
    };
    window.addEventListener('uber_ride_reset', handleUberRideReset);
    return () => window.removeEventListener('uber_ride_reset', handleUberRideReset);
  }, [showCompletedModal]);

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

          triggerTripCompletedUI(
            { id: currentRideRef.current?.id, fare: receiptFare },
            { notifyRemote: true, creditBackendDriver: true }
          );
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
    receiptFare,
    triggerTripCompletedUI
  ]);

  // Complete and reset flow: Return cleanly to Welcome screen
  const handleFinishAndReset = () => {
    if (arrivalIntervalRef.current) clearInterval(arrivalIntervalRef.current);
    if (tripIntervalRef.current) clearInterval(tripIntervalRef.current);

    const tripIdToClear = currentRide?.id || completedTripIdRef.current;
    if (tripIdToClear) {
      deleteRemoteActiveTrip(tripIdToClear).catch(() => {});
    }

    saveActiveTrip(null, currentRide?.riderId || activeRider?.id, false);
    hasTriggeredRideStartedRef.current = false;
    hasCompletedTriggeredRef.current = false;
    completedTripIdRef.current = null;
    seenRemoteTripIdRef.current = null;
    lastAcceptedChimeIdRef.current = null;
    lastArrivedChimeIdRef.current = null;

    setHasPaid(false);
    setShowCompletedModal(false);
    setShowRideStartedModal(false);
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
    if (!currentRide?.id) return;
    const targetDriverId = currentRide.driverId || currentRide.driver?.id || activeDisplayDriver?.id;
    initiateVoiceCall({
      rideId: currentRide.id,
      callerRole: 'rider',
      callerId: activeRider?.id || currentRiderProfile?.id || 'rider_user',
      callerName: activeRider?.name || currentRiderProfile?.name || 'Rider',
      callerPhone: activeRider?.phone || currentRiderProfile?.phone || '',
      callerVehicle: '',
      targetRole: 'driver',
      targetId: targetDriverId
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
    resolveDriverInfo(currentRide, selectedTier?.id || currentRide?.tier) ||
    getDriverForTier(selectedTier?.id || currentRide?.tier) ||
    FLEET_DRIVERS[0];

  // Screen determination:
  // When dropoff is null -> Image 2: Welcome Screen
  // When dropoff is set -> Image 3: Ride Choosing Screen (also displays fareError if identical)
  const isWelcomeScreen = !dropoff && !currentRide;
  const isRideChoosingScreen = Boolean(dropoff && !currentRide);

  // Responsive mobile layout mode flags (< lg)
  const isChoosingLayout = !mapPickMode && isRideChoosingScreen;
  const isSheetOverlayMode = !mapPickMode && (isDriverArriving || isDriverArrived || isOnTrip);
  const isFullMobilePanel = !mapPickMode && !isChoosingLayout && !isSheetOverlayMode;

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

          // Continuously sync to activeTrip locally so leaving the page preserves progress without flooding remote API
          const targetRiderId = activeRiderRef.current?.id || currentRideRef.current?.riderId;
          const currentSnap = targetRiderId ? getActiveTrip(targetRiderId) : null;
          if (currentSnap && currentSnap.status === 'in_progress') {
            saveActiveTrip(
              {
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
              },
              currentSnap.riderId || targetRiderId,
              false
            );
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

          setTimeout(() => {
            triggerTripCompletedUI(
              { id: currentRideRef.current?.id, fare: receiptFare },
              { notifyRemote: true, creditBackendDriver: true }
            );
          }, 0);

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
    receiptFare,
    triggerTripCompletedUI
  ]);

  return (
    <div className="relative w-full h-full bg-black text-white flex flex-col overflow-hidden font-sans select-none">
      {/* ==================== GLOBAL TOP BAR ==================== */}
      {showHeader && (
        <header className="z-30 h-12 sm:h-14 bg-black text-white px-3.5 sm:px-6 flex items-center justify-between gap-2 border-b border-neutral-900 shadow-md flex-shrink-0">
        <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
          <span className="text-xl sm:text-2xl font-black tracking-tight text-white shrink-0">Uber</span>
          <span className="text-[11px] sm:text-xs font-semibold px-2 py-0.5 rounded-full bg-neutral-900 text-neutral-300 border border-neutral-800 whitespace-nowrap shrink-0">
            Rider
          </span>
        </div>

        <div className="flex items-center space-x-2 sm:space-x-2.5 shrink-0">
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
            className="flex items-center space-x-1 px-2.5 py-1.5 rounded-full bg-neutral-900 hover:bg-neutral-800 text-xs font-semibold text-neutral-300 border border-neutral-800 transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
            <span className="hidden sm:inline">Activity</span>
          </button>

          {/* Rider Profile Switcher or Log In CTA */}
          {!isUserLoggedIn || !selectedRider ? (
            <button
              type="button"
              onClick={handleRequireLogin}
              className="flex items-center space-x-1.5 bg-white text-black hover:bg-neutral-200 transition px-3 sm:px-3.5 py-1.5 rounded-full font-bold text-xs shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <User className="w-3.5 h-3.5 text-black shrink-0" />
              <span>Log in</span>
            </button>
          ) : (
            <div className="relative">
              <button
                type="button"
                onClick={() => setRiderDropdownOpen((prev) => !prev)}
                className="flex items-center space-x-1.5 sm:space-x-2 bg-neutral-900 hover:bg-neutral-800 transition pl-1.5 pr-2 sm:px-2.5 py-1 rounded-full border border-neutral-800 cursor-pointer whitespace-nowrap shrink-0 max-w-[140px] sm:max-w-[180px]"
              >
                <div className="w-6 h-6 rounded-full bg-neutral-800 text-white flex items-center justify-center font-bold text-xs ring-1 ring-white/20 shrink-0">
                  {selectedRider.avatar || selectedRider.name.charAt(0)}
                </div>
                <span className="text-xs font-semibold text-neutral-200 truncate whitespace-nowrap sm:hidden">
                  {selectedRider.name?.split(' ')[0]}
                </span>
                <span className="text-xs font-semibold text-neutral-200 max-w-[95px] truncate whitespace-nowrap hidden sm:inline">
                  {selectedRider.name}
                </span>
                <ChevronDown className="w-3 h-3 text-neutral-400 shrink-0" />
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
        <div
          className={
            mapPickMode
              ? 'hidden lg:flex lg:flex-col lg:w-[460px] xl:w-[490px] bg-black text-white lg:h-full lg:order-1 z-20 shadow-2xl lg:border-r lg:border-neutral-900 overflow-hidden flex-shrink-0'
              : isChoosingLayout
              ? 'contents lg:flex lg:flex-col lg:w-[460px] xl:w-[490px] bg-black text-white lg:h-full lg:order-1 lg:z-20 lg:shadow-2xl lg:border-r lg:border-neutral-900 lg:overflow-hidden lg:flex-shrink-0'
              : isSheetOverlayMode
              ? 'order-2 lg:order-1 w-full lg:w-[460px] xl:w-[490px] max-h-[58dvh] lg:max-h-none lg:h-full bg-neutral-950 lg:bg-black text-white z-20 rounded-t-3xl lg:rounded-none -mt-5 lg:mt-0 shadow-[0_-12px_40px_rgba(0,0,0,0.8)] lg:shadow-2xl border-t border-neutral-800/90 lg:border-t-0 lg:border-r lg:border-neutral-900 flex flex-col overflow-hidden shrink-0'
              : 'w-full lg:w-[460px] xl:w-[490px] bg-black text-white h-full lg:order-1 z-20 shadow-2xl flex flex-col lg:border-r lg:border-neutral-900 overflow-hidden flex-shrink-0'
          }
        >
          
          {/* ------------------------------------------------------------- */}
          {/* IMAGE 2: AUTHENTIC UBER WELCOME SCREEN (When !dropoff)        */}
          {/* ------------------------------------------------------------- */}
          {isWelcomeScreen && (
            <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-black">
              {/* Scrollable Welcome Content */}
              <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 sm:px-4 py-3 sm:py-4 space-y-3.5 sm:space-y-4 min-h-0">
                {/* 1. Top Location Pill & Inbox Header */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPickupSearchQuery('');
                      setPickupModalSuggestions([]);
                      setShowPickupModal(true);
                    }}
                    className="flex-1 min-w-0 max-w-[calc(100%-84px)] sm:max-w-[290px] min-h-[40px] flex items-center space-x-2 bg-neutral-900/90 hover:bg-neutral-800 active:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 px-3.5 py-2 rounded-full shadow-sm transition cursor-pointer text-left group"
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
                    className="min-h-[40px] flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-neutral-900/80 hover:bg-neutral-800 border border-neutral-800 text-xs font-semibold text-neutral-200 transition shrink-0 cursor-pointer"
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
                    className={`flex flex-col items-center justify-center p-2.5 sm:p-3 min-h-[68px] rounded-2xl border transition cursor-pointer ${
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
                    className={`flex flex-col items-center justify-center p-2.5 sm:p-3 min-h-[68px] rounded-2xl border transition cursor-pointer ${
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
                    className={`flex flex-col items-center justify-center p-2.5 sm:p-3 min-h-[68px] rounded-2xl border transition cursor-pointer ${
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
                  <div className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 rounded-2xl p-2 sm:p-2.5 shadow-md focus-within:border-emerald-500/80 transition min-h-[52px]">
                    <div className="flex items-center gap-2.5 flex-1 min-w-0 pl-2">
                      {isSearchingDropoff ? (
                        <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 animate-spin shrink-0" />
                      ) : (
                        <Search className="w-4 h-4 sm:w-5 sm:h-5 text-neutral-400 shrink-0" />
                      )}
                      <input
                        type="text"
                        value={dropoffText}
                        onChange={(e) => handleDropoffSearch(e.target.value)}
                        onKeyDown={handleDropoffKeyDown}
                        placeholder="Where to?"
                        aria-label="Where to"
                        className="w-full min-w-0 bg-transparent text-base sm:text-sm font-semibold text-white placeholder-neutral-400 outline-none py-1.5"
                      />
                      {dropoffText && (
                        <button
                          type="button"
                          onClick={handleClearDropoff}
                          className="w-9 h-9 flex items-center justify-center rounded-full bg-neutral-800/90 text-neutral-300 hover:text-white hover:bg-neutral-700 active:scale-95 transition shrink-0 cursor-pointer"
                          title="Clear search"
                          aria-label="Clear search"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {}}
                      className="flex items-center space-x-1.5 px-3 py-2 rounded-full bg-neutral-800 text-neutral-200 hover:bg-neutral-700 text-xs font-bold transition shrink-0 min-h-[36px] cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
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

                    <div className="max-h-56 sm:max-h-64 overflow-y-auto overscroll-contain divide-y divide-neutral-900/80 bg-neutral-900/80 rounded-2xl border border-neutral-800/80 shadow-xl">
                      {dropoffSuggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectDropoff(item)}
                          className="w-full text-left py-3 px-3.5 min-h-[56px] hover:bg-neutral-800/80 active:bg-neutral-800 flex items-center justify-between group transition cursor-pointer"
                        >
                          <div className="flex items-start space-x-3 min-w-0 flex-1 mr-2">
                            <div className="w-8 h-8 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0 mt-0.5 group-hover:border-emerald-500/60 group-hover:bg-emerald-500/10 transition">
                              <MapPin className="w-4 h-4 text-emerald-400" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate flex items-center space-x-2">
                                <span className="truncate">{item.name}</span>
                                {item.category && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 uppercase font-semibold shrink-0">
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
                            className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-black font-bold text-xs hover:bg-emerald-400 transition shadow cursor-pointer"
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
                          className="w-full text-left py-3 px-2 min-h-[56px] rounded-xl hover:bg-neutral-900/70 active:bg-neutral-900 flex items-center justify-between group transition cursor-pointer"
                        >
                          <div className="flex items-start space-x-3 min-w-0 flex-1 mr-2">
                            <div className="w-8 h-8 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-neutral-800">
                              <Clock className="w-4 h-4 text-neutral-400 group-hover:text-white" />
                            </div>
                            <div className="min-w-0 flex-1">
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
                      className="mt-2 px-3.5 py-1.5 bg-white text-black text-xs font-bold rounded-full hover:bg-neutral-100 transition shadow cursor-pointer"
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
                          className="bg-neutral-900 hover:bg-neutral-800/90 border border-neutral-800 rounded-2xl p-3 flex flex-col items-center text-center transition group cursor-pointer"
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
              <div className="min-h-[56px] pt-1.5 pb-safe sm:pb-1.5 bg-neutral-950 border-t border-neutral-900 px-4 sm:px-6 flex items-center justify-around shrink-0">
                <button
                  type="button"
                  onClick={() => setNavTab('home')}
                  className={`flex flex-col items-center justify-center min-h-[44px] min-w-[56px] space-y-0.5 text-xs font-bold transition cursor-pointer ${
                    navTab === 'home' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <Home className="w-4 h-4" />
                  <span>Home</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNavTab('services')}
                  className={`flex flex-col items-center justify-center min-h-[44px] min-w-[56px] space-y-0.5 text-xs font-bold transition cursor-pointer ${
                    navTab === 'services' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <Grid className="w-4 h-4" />
                  <span>Services</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowHistoryModal(true)}
                  className={`flex flex-col items-center justify-center min-h-[44px] min-w-[56px] space-y-0.5 text-xs font-bold transition cursor-pointer ${
                    navTab === 'activity' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>Activity</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNavTab('account');
                    if (showHeader) {
                      setRiderDropdownOpen(true);
                    } else {
                      navigate(isUserLoggedIn ? '/account' : `/login?redirect=${encodeURIComponent('/account')}`);
                    }
                  }}
                  className={`flex flex-col items-center justify-center min-h-[44px] min-w-[56px] space-y-0.5 text-xs font-bold transition cursor-pointer ${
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
            <>
              {/* Top Route Selector Card: [ ← ] [ 🔵 Pickup / 🟩 Dropoff ] [ ⇄ ] */}
              <div
                ref={choosingRouteRef}
                className="order-1 lg:order-none relative z-30 p-2.5 sm:p-3 bg-neutral-950 border-b border-neutral-900 shrink-0"
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearDropoff}
                    className="w-10 h-10 rounded-full bg-neutral-900 hover:bg-neutral-800 active:scale-95 border border-neutral-800 flex items-center justify-center text-white transition shrink-0 cursor-pointer"
                    title="Change destination"
                    aria-label="Back to search"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <div className="flex-1 min-w-0 bg-neutral-900/90 border border-neutral-800 rounded-2xl p-1 sm:p-1.5">
                    {/* Pickup Touch Row -> Opens Change Pickup Modal */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowChoosingSuggestions(false);
                        setPickupSearchQuery('');
                        setPickupModalSuggestions([]);
                        setShowPickupModal(true);
                      }}
                      className="w-full min-h-[36px] px-2.5 py-1 rounded-xl hover:bg-neutral-800/80 active:bg-neutral-800 flex items-center justify-between gap-2 transition cursor-pointer text-left group"
                      title="Click to change pickup location"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-2 ring-blue-500/25 shrink-0 group-hover:scale-110 transition" />
                        <span className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-blue-400 transition">
                          {pickup?.name || 'Set pickup'}
                        </span>
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 text-neutral-400 group-hover:text-white shrink-0" />
                    </button>

                    <div className="h-px bg-neutral-800/80 mx-2.5 my-0.5" />

                    {/* Dropoff Editable Input + Clear X */}
                    <div className="w-full min-h-[36px] px-2.5 py-0.5 rounded-xl focus-within:bg-neutral-800/70 flex items-center gap-2 transition">
                      {isSearchingDropoff ? (
                        <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin shrink-0" />
                      ) : (
                        <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 ring-2 ring-emerald-400/25 shrink-0" />
                      )}
                      <input
                        ref={choosingDropoffInputRef}
                        type="text"
                        value={dropoffText}
                        onFocus={() => setShowChoosingSuggestions(true)}
                        onChange={(e) => {
                          setShowChoosingSuggestions(true);
                          handleDropoffSearch(e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setShowChoosingSuggestions(false);
                            setDropoffText(dropoff?.name || '');
                            e.currentTarget.blur();
                            return;
                          }
                          if (e.key === 'Enter') {
                            setShowChoosingSuggestions(false);
                          }
                          handleDropoffKeyDown(e);
                        }}
                        placeholder="Where to?"
                        aria-label="Dropoff location"
                        className="flex-1 min-w-0 bg-transparent text-base sm:text-sm font-bold text-white placeholder-neutral-500 outline-none py-0.5"
                      />
                      {dropoffText && (
                        <button
                          type="button"
                          onClick={() => {
                            setDropoffText('');
                            setDropoffSuggestions([]);
                            setIsSearchingDropoff(false);
                            setShowChoosingSuggestions(true);
                            choosingDropoffInputRef.current?.focus();
                          }}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white flex items-center justify-center shrink-0 transition cursor-pointer"
                          title="Clear destination"
                          aria-label="Clear destination"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Swap Pickup & Dropoff */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowChoosingSuggestions(false);
                      handleSwapLocations();
                    }}
                    className="w-10 h-10 rounded-full bg-neutral-900 hover:bg-neutral-800 active:scale-95 border border-neutral-800 flex items-center justify-center text-neutral-300 hover:text-white transition shrink-0 cursor-pointer"
                    title="Swap pickup and dropoff"
                    aria-label="Swap pickup and dropoff"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Floating Suggestions Dropdown (Sits cleanly below inputs, never pushes buttons offscreen) */}
                {showChoosingSuggestions && (
                  <div className="absolute left-2.5 right-2.5 sm:left-3 sm:right-3 top-full mt-1.5 z-50 bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in duration-150">
                    <div className="flex items-center justify-between px-3.5 py-2 border-b border-neutral-900 bg-neutral-900/70">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                        {dropoffText.trim().length >= 2
                          ? `Suggestions (${dropoffSuggestions.length})`
                          : 'Popular Destinations'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowChoosingSuggestions(false);
                          if (!dropoffText.trim() && dropoff?.name) {
                            setDropoffText(dropoff.name);
                          }
                        }}
                        className="text-[11px] font-bold text-neutral-300 hover:text-white px-2 py-0.5 rounded-full hover:bg-neutral-800 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>

                    <div className="max-h-56 sm:max-h-64 overflow-y-auto overscroll-contain divide-y divide-neutral-900">
                      {(dropoffText.trim().length >= 2 ? dropoffSuggestions : POPULAR_DESTINATIONS).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectDropoff(item)}
                          className="w-full text-left py-3 px-3.5 min-h-[54px] hover:bg-neutral-900 active:bg-neutral-800 flex items-center justify-between gap-2 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-8 h-8 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center shrink-0">
                              <MapPin className="w-4 h-4 text-emerald-400" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{item.name}</div>
                              <div className="text-[11px] text-neutral-400 truncate">{item.address}</div>
                            </div>
                          </div>
                          {item.distanceKm ? (
                            <span className="text-[10px] font-mono text-neutral-400 shrink-0">
                              {item.distanceKm} km
                            </span>
                          ) : (
                            <ChevronRight className="w-4 h-4 text-neutral-600 shrink-0" />
                          )}
                        </button>
                      ))}

                      {dropoffText.trim().length >= 2 && !isSearchingDropoff && dropoffSuggestions.length === 0 && (
                        <div className="p-3.5 text-center space-y-2">
                          <p className="text-xs text-neutral-400">
                            No registered match found for "{dropoffText}".
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectDropoff({
                                id: `custom_${Date.now()}`,
                                name: dropoffText.trim(),
                                address: `${dropoffText.trim()}, Greater Noida / NCR`,
                                lat: 28.5355,
                                lng: 77.3910
                              });
                            }}
                            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 text-black font-bold text-xs hover:bg-emerald-400 transition cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Use "{dropoffText.trim()}"</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Identical check message */}
                {fareError && (
                  <div className="mt-2 flex items-center space-x-2 p-2 bg-red-950/80 border border-red-800 rounded-xl text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
                    <span>{fareError}</span>
                  </div>
                )}
              </div>

              {/* Native Bottom-Sheet Vehicle Tier Selection Drawer */}
              <div className="order-3 lg:order-none flex-1 min-h-0 flex flex-col bg-neutral-950 text-white rounded-t-3xl lg:rounded-none -mt-4 lg:mt-0 relative z-20 shadow-[0_-12px_36px_rgba(0,0,0,0.75)] lg:shadow-none border-t border-neutral-800/80 lg:border-t-0 overflow-hidden">
                {/* Drawer Grab Handle & Header */}
                <div className="px-4 pt-2.5 pb-2 border-b border-neutral-900/70 shrink-0">
                  <div className="w-10 h-1 bg-neutral-700 rounded-full mx-auto mb-2 lg:hidden" />
                  <div className="flex items-center justify-between">
                    <span className="text-xs sm:text-sm font-extrabold text-white tracking-tight">
                      Choose a ride
                    </span>
                    <div className="flex items-center space-x-2 text-[11px] font-semibold text-neutral-400">
                      {estimatingFare && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />}
                      {fareData?.distanceKm && (
                        <span className="px-2 py-0.5 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-300 font-mono">
                          {fareData.distanceKm} km
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Smooth Scrollable Vehicle Tiers List */}
                <div className="flex-1 overflow-y-auto overscroll-contain px-3 sm:px-4 py-2.5 sm:py-3 space-y-2 min-h-0">
                  {VEHICLE_TIERS.map((tier) => {
                    const isSelected = selectedTierId === tier.id;
                    const tierInfo = tierPricing[tier.id];
                    const price = tierInfo?.price ?? Math.round((fareData?.fare || 180) * tier.multiplier);
                    const timeText = tierInfo?.time || tier.etaText || '10 min';

                    return (
                      <div
                        key={tier.id}
                        onClick={() => setSelectedTierId(tier.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedTierId(tier.id);
                          }
                        }}
                        className={`p-3 sm:p-3.5 min-h-[72px] rounded-2xl cursor-pointer transition-all border-2 flex items-center justify-between gap-2 active:scale-[0.99] ${
                          isSelected
                            ? 'bg-neutral-900 border-white shadow-xl'
                            : 'bg-neutral-900/60 hover:bg-neutral-900 border-transparent text-neutral-300'
                        }`}
                      >
                        {/* Left: Vehicle Image + Details */}
                        <div className="flex items-center space-x-3 min-w-0 flex-1">
                          <div className="w-14 h-11 sm:w-16 sm:h-12 rounded-xl bg-neutral-800 flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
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

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center space-x-2">
                              <span className="text-sm sm:text-base font-extrabold text-white truncate">
                                {tier.name}
                              </span>
                              <div className="flex items-center text-[11px] sm:text-xs text-neutral-400 space-x-0.5 shrink-0">
                                <User className="w-3 h-3" />
                                <span>{tier.capacity}</span>
                              </div>
                            </div>

                            {/* Badges & Arrival Time */}
                            <div className="flex items-center flex-wrap gap-1.5 mt-1">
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
                              {tier.promoBadge && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                  {tier.promoBadge}
                                </span>
                              )}
                            </div>

                            {/* Dropoff ETA */}
                            <div className="text-[11px] text-neutral-400 mt-1 truncate">
                              {timeText}
                            </div>
                          </div>
                        </div>

                        {/* Right: Clear Price Badge */}
                        <div className="text-right shrink-0 pl-2">
                          <div className={`text-base sm:text-lg font-black tabular-nums ${
                            isSelected ? 'text-white' : 'text-neutral-100'
                          }`}>
                            ₹{price}
                          </div>
                          {isSelected && (
                            <div className="text-[10px] font-semibold text-emerald-400">
                              Selected
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Sticky Bottom Payment & Primary CTA Area */}
                <div className="px-3.5 pt-2.5 pb-safe sm:p-4 bg-neutral-950/95 backdrop-blur-md border-t border-neutral-800/80 space-y-2 sm:space-y-3 shrink-0 z-30">
                  {/* Payment Selector: Cash with > */}
                  <div
                    onClick={() =>
                      setPaymentMethod((prev) => (prev === 'Cash' ? 'Uber Cash' : 'Cash'))
                    }
                    className="flex items-center justify-between px-3 py-2 sm:p-2.5 min-h-[40px] rounded-xl bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 cursor-pointer transition"
                  >
                    <div className="flex items-center space-x-2.5">
                      <span className="text-base">💵</span>
                      <span className="text-xs font-bold text-white">{paymentMethod}</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-400" />
                  </div>

                  {/* Auth Notice Card if user is not logged in */}
                  {!isUserLoggedIn && (
                    <div className="flex items-center justify-between p-2.5 sm:p-3 rounded-2xl bg-neutral-900 border border-amber-500/40 text-xs text-neutral-300 shadow-sm animate-in fade-in duration-200">
                      <div className="flex items-center space-x-2 min-w-0">
                        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-bold text-white text-xs truncate">Sign in required</div>
                          <div className="text-[10px] sm:text-[11px] text-neutral-400 truncate">Log in to confirm pickup</div>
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

                  {/* High-contrast White Sticky CTA */}
                  <button
                    type="button"
                    disabled={requestingRide || isIdenticalLocation || !pickup || !dropoff}
                    onClick={!isUserLoggedIn ? handleRequireLogin : handleRequestRide}
                    className="w-full min-h-[48px] py-3.5 sm:py-4 rounded-2xl bg-white hover:bg-neutral-200 active:scale-[0.99] disabled:bg-neutral-700 disabled:text-neutral-400 text-black font-extrabold text-sm sm:text-base shadow-2xl transition-all flex items-center justify-center space-x-2 cursor-pointer"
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
            </>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SCREEN 2: FINDING YOUR DRIVER (RADAR SONAR)                   */}
          {/* ------------------------------------------------------------- */}
          {isFindingDriver && (
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 px-4 py-3 sm:p-6 flex flex-col items-center bg-black">
              <div className="w-full max-w-md mx-auto flex-1 flex flex-col items-center justify-between sm:justify-center gap-2.5 sm:gap-5 text-center">
                {/* Centered Radar + Title + PIN + Summary Group */}
                <div className="w-full flex flex-col items-center gap-2.5 sm:gap-4 my-auto">
                  {/* Proportioned Radar Sonar (cleanly bounded so rings stay crisp on 360px-430px screens) */}
                  <div className="relative w-32 h-28 sm:w-44 sm:h-40 flex items-center justify-center shrink-0">
                    <div className="absolute w-24 h-24 sm:w-32 sm:h-32 rounded-full border-2 border-emerald-500/30 animate-radar" />
                    <div
                      className="absolute w-20 h-20 sm:w-28 sm:h-28 rounded-full border-2 border-emerald-500/50 animate-radar"
                      style={{ animationDelay: '0.6s' }}
                    />
                    <div
                      className="absolute w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-emerald-500/70 animate-radar"
                      style={{ animationDelay: '1.2s' }}
                    />
                    <div className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 bg-neutral-900 rounded-full flex items-center justify-center text-white shadow-2xl ring-4 ring-emerald-500/20">
                      <Car className="w-7 h-7 sm:w-9 sm:h-9 text-emerald-400 animate-pulse" />
                    </div>
                  </div>

                  <div className="space-y-1 sm:space-y-1.5 px-1">
                    <div className="inline-flex items-center space-x-2 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                      <span className="text-[10px] sm:text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                        Broadcasting Request
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-extrabold text-white leading-tight">
                      Finding your driver...
                    </h2>
                    <p className="text-[11px] sm:text-xs text-neutral-400 max-w-xs mx-auto leading-snug">
                      Alerting {getDriversForTier(selectedTier.id).length} compatible {selectedTier.name} drivers nearby. First driver to accept is dispatched to you.
                    </p>
                  </div>

                  <div className="w-full bg-neutral-800 h-1 sm:h-1.5 rounded-full overflow-hidden shrink-0">
                    <div className="bg-emerald-500 h-full animate-timer-bar" />
                  </div>

                  {/* Secure Ride PIN Display for Rider */}
                  <div className="w-full bg-neutral-900 border border-neutral-800 rounded-2xl p-3 sm:p-4 text-center space-y-0.5 sm:space-y-1 shadow-lg">
                    <div className="text-[10px] sm:text-[11px] text-neutral-400 uppercase tracking-wider font-bold">
                      Your Secure Ride PIN
                    </div>
                    <div className="text-2xl sm:text-3xl font-black tracking-[0.25em] text-emerald-400 font-mono leading-tight">
                      {ridePin}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-neutral-400 flex items-center justify-center space-x-1.5 pt-0.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Share verbally with driver upon arrival to start trip</span>
                    </div>
                  </div>

                  {/* Tier & Route Summary */}
                  <div className="w-full bg-neutral-900 rounded-2xl p-3 sm:p-4 border border-neutral-800 text-left space-y-1.5 sm:space-y-2 text-[11px] sm:text-xs">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-neutral-400 shrink-0">Selected Tier</span>
                      <span className="font-bold text-white truncate">{selectedTier.name}</span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-neutral-400 shrink-0">Fleet Broadcast</span>
                      <span className="font-bold text-emerald-400 text-right truncate">
                        {getDriversForTier(selectedTier.id).length} drivers notified
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-neutral-400 shrink-0">Pickup</span>
                      <span className="font-medium text-white truncate max-w-[190px] sm:max-w-[220px]">
                        {pickup.name}
                      </span>
                    </div>
                    {dropoff && (
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-neutral-400 shrink-0">Dropoff</span>
                        <span className="font-medium text-white truncate max-w-[190px] sm:max-w-[220px]">
                          {dropoff.name}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="w-full pt-1 pb-safe sm:pb-0 shrink-0">
                  <button
                    type="button"
                    onClick={handleCancelRide}
                    className="w-full min-h-[44px] py-3 rounded-xl bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 active:scale-[0.99] text-neutral-200 hover:text-white font-bold text-xs sm:text-sm transition cursor-pointer shadow-sm"
                  >
                    Cancel Request
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SCREEN 3: DRIVER ARRIVING                                     */}
          {/* ------------------------------------------------------------- */}
          {isDriverArriving && activeDisplayDriver && (
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 px-3.5 pt-2.5 pb-safe sm:p-5 space-y-3 sm:space-y-4 bg-neutral-950 lg:bg-black animate-in fade-in duration-300">
              {/* Mobile Floating Sheet Handle */}
              <div className="w-10 h-1 bg-neutral-700 rounded-full mx-auto lg:hidden shrink-0" />

              {/* ETA + Ride PIN Header */}
              <div className="bg-emerald-950/70 border border-emerald-800/80 rounded-2xl p-3 sm:p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center space-x-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                    <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-300 truncate">
                      Driver is arriving
                    </span>
                  </div>
                  <h2 className="text-base sm:text-lg font-extrabold text-white mt-0.5 leading-tight">
                    Arriving in ~3 mins
                  </h2>
                  <p className="text-[11px] sm:text-xs text-neutral-300 truncate mt-0.5">
                    {activeDisplayDriver.vehicle}
                  </p>
                </div>

                <div className="bg-neutral-900 border border-neutral-700 text-white px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-center shadow-md shrink-0">
                  <div className="text-[9px] uppercase font-bold text-neutral-400 tracking-wider">
                    Ride PIN
                  </div>
                  <div className="text-base sm:text-lg font-black tracking-widest text-emerald-400 font-mono">
                    {ridePin}
                  </div>
                </div>
              </div>

              {/* Official Uber Driver Info Card */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="relative shrink-0">
                      <div className="w-12 h-12 rounded-full bg-neutral-800 text-white flex items-center justify-center font-extrabold text-base ring-2 ring-emerald-500">
                        {activeDisplayDriver.name.split(' ').map(n => n[0]).join('')}
                      </div>
                      <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-black p-0.5 rounded-full ring-2 ring-neutral-900">
                        <ShieldCheck className="w-3 h-3" />
                      </div>
                    </div>

                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                        {activeDisplayDriver.name}
                      </h3>
                      <div className="flex items-center space-x-1.5 text-xs text-neutral-400 mt-0.5">
                        <span className="inline-flex items-center font-bold text-white bg-neutral-800 px-1.5 py-0.5 rounded-md">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400 mr-1" />
                          {activeDisplayDriver.rating}
                        </span>
                        <span>•</span>
                        <span className="truncate">{activeDisplayDriver.trips || '1,420'} trips</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="inline-block px-2.5 py-1 bg-neutral-100 text-black border border-white rounded-lg font-mono text-xs sm:text-sm font-black tracking-wider shadow-sm">
                      {activeDisplayDriver.plate}
                    </div>
                    <div className="text-[11px] font-semibold text-neutral-300 mt-1 max-w-[130px] truncate">
                      {activeDisplayDriver.vehicle}
                    </div>
                  </div>
                </div>

                {/* Accessible Touch Targets for Call & Message */}
                <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-neutral-800">
                  <button
                    type="button"
                    onClick={handleCallDriver}
                    aria-label="Call Driver"
                    className="flex items-center justify-center space-x-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:scale-[0.98] border border-neutral-700/60 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
                  >
                    <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Call<span className="hidden sm:inline"> Driver</span></span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setChatOpen(true)}
                    aria-label="Message Driver"
                    className="flex items-center justify-center space-x-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:scale-[0.98] border border-neutral-700/60 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>Message<span className="hidden sm:inline"> Driver</span></span>
                  </button>
                </div>
              </div>

              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3 sm:p-4">
                <div className="flex items-start space-x-2.5">
                  <MapPin className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      Meet at {pickup.name}
                    </div>
                    <div className="text-[11px] text-neutral-400 truncate">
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
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 px-3.5 pt-2.5 pb-safe sm:p-5 space-y-3 sm:space-y-4 bg-neutral-950 lg:bg-black animate-in fade-in duration-300">
              {/* Mobile Floating Sheet Handle */}
              <div className="w-10 h-1 bg-neutral-700 rounded-full mx-auto lg:hidden shrink-0" />

              <div className="bg-emerald-600 text-white rounded-2xl p-3.5 sm:p-4 shadow-lg flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      title="Back to Home (Minimize to floating bubble)"
                      className="p-1.5 -ml-1 text-emerald-100 hover:text-white hover:bg-emerald-700/50 rounded-full transition cursor-pointer shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
                    <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-100 truncate">
                      Driver Has Arrived!
                    </span>
                  </div>
                  <h2 className="text-base sm:text-lg font-black mt-0.5 truncate">
                    Meet {activeDisplayDriver.name} at Pickup
                  </h2>
                  <div className="flex items-center space-x-2 mt-1">
                    <span className="px-2 py-0.5 bg-white text-black rounded font-mono text-[11px] font-black tracking-wider">
                      {activeDisplayDriver.plate}
                    </span>
                    <span className="text-[11px] text-emerald-100 truncate">
                      {activeDisplayDriver.vehicle}
                    </span>
                  </div>
                </div>

                <div className="bg-white text-black px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-center shadow shrink-0">
                  <div className="text-[9px] uppercase font-bold text-neutral-500">
                    RIDE PIN
                  </div>
                  <div className="text-lg sm:text-xl font-black tracking-widest text-emerald-600 font-mono">
                    {ridePin}
                  </div>
                </div>
              </div>

              <div className="bg-neutral-900 text-white rounded-2xl p-3.5 sm:p-5 text-center space-y-1 shadow-md border border-neutral-800">
                <div className="text-[11px] text-neutral-400 uppercase tracking-wider font-semibold">
                  Share this PIN with driver to start ride
                </div>
                <div className="text-3xl sm:text-4xl font-black tracking-[0.28em] text-emerald-400 font-mono py-0.5">
                  {ridePin}
                </div>
                <div className="text-[11px] text-neutral-400">
                  Driver will verify PIN on their device to begin trip navigation
                </div>
              </div>

              {/* Driver Comms & Waiting Status */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCallDriver}
                  aria-label="Call Driver"
                  className="flex items-center justify-center space-x-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
                >
                  <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Call<span className="hidden sm:inline"> Driver</span></span>
                </button>
                <button
                  type="button"
                  onClick={() => setChatOpen(true)}
                  aria-label="Message Driver"
                  className="flex items-center justify-center space-x-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Message<span className="hidden sm:inline"> Driver</span></span>
                </button>
              </div>

              <div className="p-3 sm:p-4 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center space-x-3 text-xs text-neutral-300 shadow-md">
                <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-white text-xs sm:text-sm">Waiting for Driver to Start Trip</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    Give this 4-digit PIN verbally to {activeDisplayDriver.name}.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SCREEN 5: ON TRIP / TRIP IN PROGRESS                          */}
          {/* ------------------------------------------------------------- */}
          {isOnTrip && activeDisplayDriver && (
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 px-3.5 pt-2.5 pb-safe sm:p-5 space-y-3 sm:space-y-4 bg-neutral-950 lg:bg-black animate-in fade-in duration-300">
              {/* Mobile Floating Sheet Handle */}
              <div className="w-10 h-1 bg-neutral-700 rounded-full mx-auto lg:hidden shrink-0" />

              <div className="bg-neutral-900 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-2xl relative overflow-hidden border border-neutral-800">
                <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
                  <div className="flex items-center space-x-1.5 sm:space-x-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      title="Back to Home (Minimize to floating bubble)"
                      className="p-1.5 -ml-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-full transition cursor-pointer shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="inline-flex items-center space-x-1.5 bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                      <span className="text-[10px] sm:text-[11px] font-bold text-emerald-300 uppercase tracking-wider whitespace-nowrap">
                        Trip in Progress
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[10px] sm:text-xs text-neutral-400 font-medium">Est. Arrival</div>
                    <div className="text-sm sm:text-base font-black text-white font-mono">
                      {remainingMinutes} mins
                    </div>
                  </div>
                </div>

                <h1 className="text-base sm:text-xl font-black text-white tracking-tight truncate">
                  Heading to {dropoff?.name || currentRide?.destination?.name || currentRide?.dropoff?.name || 'Destination'}
                </h1>
                <p className="text-[11px] sm:text-xs text-neutral-400 truncate mt-0.5">
                  {dropoff?.address || currentRide?.destination?.address || currentRide?.dropoff?.address || ''}
                </p>

                <div className="mt-3.5 sm:mt-5 space-y-1.5">
                  <div className="flex justify-between items-center text-[10px] sm:text-[11px] font-semibold text-neutral-400">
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

                  <div className="w-full bg-neutral-800 h-2 rounded-full overflow-hidden p-0.5">
                    <div
                      className="bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-300 h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(4, routeProgress)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Telemetry */}
              <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-2.5 sm:p-3 text-center">
                  <div className="flex items-center justify-center space-x-1 text-neutral-400 mb-0.5 sm:mb-1">
                    <Gauge className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-neutral-400" />
                    <span className="text-[9px] sm:text-[10px] font-bold uppercase">Speed</span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-white font-mono">
                    {liveSpeedKmh} <span className="text-[9px] sm:text-[10px] font-normal text-neutral-400">km/h</span>
                  </div>
                </div>

                <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-2.5 sm:p-3 text-center">
                  <div className="flex items-center justify-center space-x-1 text-neutral-400 mb-0.5 sm:mb-1">
                    <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-neutral-400" />
                    <span className="text-[9px] sm:text-[10px] font-bold uppercase">ETA</span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-white font-mono">
                    {remainingMinutes} <span className="text-[9px] sm:text-[10px] font-normal text-neutral-400">mins</span>
                  </div>
                </div>

                <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-2.5 sm:p-3 text-center">
                  <div className="flex items-center justify-center space-x-1 text-neutral-400 mb-0.5 sm:mb-1">
                    <Navigation className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-neutral-400" />
                    <span className="text-[9px] sm:text-[10px] font-bold uppercase">Distance</span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-white font-mono">
                    {remainingDistanceKm} <span className="text-[9px] sm:text-[10px] font-normal text-neutral-400">km</span>
                  </div>
                </div>
              </div>

              {/* Official Uber Driver Info Card */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="relative shrink-0">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-neutral-800 text-white flex items-center justify-center font-extrabold text-sm sm:text-base ring-2 ring-emerald-500">
                        {activeDisplayDriver.name.split(' ').map(n => n[0]).join('')}
                      </div>
                      <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-black p-0.5 rounded-full ring-2 ring-neutral-900">
                        <ShieldCheck className="w-3 h-3" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                        {activeDisplayDriver.name}
                      </h3>
                      <div className="flex items-center space-x-1.5 text-[11px] sm:text-xs text-neutral-400 mt-0.5">
                        <span className="inline-flex items-center font-bold text-white bg-neutral-800 px-1.5 py-0.5 rounded-md shrink-0">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400 mr-1" />
                          {activeDisplayDriver.rating}
                        </span>
                        <span className="truncate">{activeDisplayDriver.vehicle}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="px-2.5 py-1 bg-neutral-100 text-black border border-white rounded-lg font-mono text-xs font-black tracking-wider shadow-sm">
                      {activeDisplayDriver.plate}
                    </div>
                    <button
                      type="button"
                      onClick={handleShareTrip}
                      className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] transition cursor-pointer"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Share</span>
                    </button>
                  </div>
                </div>

                {/* Accessible Touch Targets for Call & Message */}
                <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-neutral-800">
                  <button
                    type="button"
                    onClick={handleCallDriver}
                    aria-label="Call Driver"
                    className="flex items-center justify-center space-x-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:scale-[0.98] border border-neutral-700/60 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
                  >
                    <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Call<span className="hidden sm:inline"> Driver</span></span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setChatOpen(true)}
                    aria-label="Message Driver"
                    className="flex items-center justify-center space-x-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:scale-[0.98] border border-neutral-700/60 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>Message<span className="hidden sm:inline"> Driver</span></span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleFastForwardTrip}
                  className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-white hover:bg-neutral-200 active:scale-[0.99] text-black font-extrabold text-xs sm:text-sm flex items-center justify-center space-x-2 shadow-lg transition cursor-pointer"
                >
                  <FastForward className="w-4 h-4 text-black shrink-0" />
                  <span>Fast-Forward Trip (Complete in 3s)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerTripCompletedUI(
                      { id: currentRideRef.current?.id, fare: receiptFare },
                      { notifyRemote: true, creditBackendDriver: true }
                    );
                  }}
                  className="w-full min-h-[40px] py-2.5 px-4 rounded-xl border border-neutral-800 hover:bg-neutral-900 text-neutral-400 font-semibold text-xs transition cursor-pointer"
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
            <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center space-y-4 bg-black pb-safe">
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
                className="w-full max-w-xs min-h-[44px] py-3 rounded-xl bg-white text-black font-bold text-sm cursor-pointer"
              >
                Retry Search
              </button>
            </div>
          )}
        </div>

        {/* ==================== RIGHT LIVE MAP VIEWPORT ==================== */}
        <div
          className={
            mapPickMode
              ? 'relative flex-1 h-full w-full bg-neutral-900 z-10 lg:z-auto lg:order-2'
              : isChoosingLayout
              ? 'order-2 lg:order-2 relative h-[32dvh] min-h-[180px] max-h-[250px] shrink-0 lg:shrink lg:h-full lg:max-h-none lg:flex-1 w-full bg-neutral-900 z-10 lg:z-auto'
              : isSheetOverlayMode
              ? 'order-1 lg:order-2 relative flex-1 min-h-[210px] lg:h-full w-full bg-neutral-900 z-10 lg:z-auto'
              : 'hidden lg:block lg:order-2 relative flex-1 h-full w-full bg-neutral-900'
          }
        >
          {/* Map Click Mode Banner for Pickup or Dropoff */}
          {mapPickMode === 'pickup' && (
            <div className="absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-[1000] max-w-[calc(100vw-1.5rem)] bg-black/90 border border-blue-500/80 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full shadow-2xl flex items-center space-x-2.5 text-white backdrop-blur-md animate-in slide-in-from-top-4">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping shrink-0" />
              <span className="text-[11px] sm:text-xs font-bold leading-tight truncate">
                Tap map to set pickup location
              </span>
              <button
                type="button"
                onClick={() => setMapPickMode(null)}
                className="w-7 h-7 rounded-full hover:bg-neutral-800 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                title="Cancel"
                aria-label="Cancel map selection"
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
          {mapPickMode !== 'pickup' && (
            <div className="absolute top-2.5 right-2.5 sm:top-4 sm:right-4 z-20 bg-black/90 backdrop-blur-md px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full shadow-lg border border-neutral-800 flex items-center space-x-1.5 sm:space-x-2 text-[10px] sm:text-xs font-semibold text-white max-w-[calc(100%-1.5rem)]">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="truncate">Bennett University • Delhi NCR Fleet</span>
            </div>
          )}

          {/* In-Trip Floating Quick Badge on Map */}
          {isOnTrip && (
            <div className="absolute top-2.5 left-2.5 lg:top-auto lg:bottom-6 lg:left-6 z-20 bg-black/90 backdrop-blur-md text-white px-3 py-1.5 sm:px-4 sm:py-2 rounded-2xl shadow-xl border border-neutral-700 flex items-center space-x-2 sm:space-x-3 text-[10px] sm:text-xs">
              <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
              <div>
                <span className="font-bold text-white hidden sm:inline">Live Speed: </span>
                <span className="font-mono text-emerald-400 font-extrabold">{liveSpeedKmh} km/h</span>
              </div>
              <span className="text-neutral-500">|</span>
              <div>
                <span className="font-bold text-white hidden sm:inline">Remaining: </span>
                <span className="font-mono text-white font-extrabold">{remainingDistanceKm} km</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ==================== REAL-TIME RIDE STARTED POPUP MODAL (SOCKETS + SOUND) ==================== */}
      {showRideStartedModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-neutral-950 text-white rounded-3xl max-w-sm w-full max-h-[90dvh] overflow-y-auto overscroll-contain p-5 sm:p-6 shadow-2xl border border-neutral-800 text-center space-y-4 sm:space-y-5 animate-in zoom-in-95 duration-200 relative">
            {/* Top ambient glow */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-20 bg-emerald-500/20 rounded-full blur-2xl pointer-events-none" />

            {/* Close button */}
            <button
              type="button"
              onClick={() => setShowRideStartedModal(false)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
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
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Ride Started!
              </h2>
              <p className="text-xs text-neutral-300 leading-relaxed max-w-xs mx-auto">
                Your 4-digit PIN was verified. You are on your way with{' '}
                <strong className="text-white">{activeDisplayDriver.name}</strong>.
              </p>
            </div>

            {/* Trip details card */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 text-left space-y-3">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-800">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-neutral-800 border border-emerald-500/40 flex items-center justify-center text-xs font-black text-white shrink-0">
                    {activeDisplayDriver.name.split(' ').map((n) => n[0]).join('')}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {activeDisplayDriver.name}
                    </div>
                    <div className="text-[11px] text-neutral-400 truncate">
                      ★ {activeDisplayDriver.rating} • {activeDisplayDriver.vehicle}
                    </div>
                  </div>
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-neutral-100 text-black border border-white font-mono text-[11px] font-black tracking-wider shrink-0">
                  {activeDisplayDriver.plate}
                </div>
              </div>

              <div className="flex items-start space-x-2 text-xs">
                <MapPin className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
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
              className="w-full min-h-[44px] py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs sm:text-sm transition shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
            >
              <span>View Live Trip</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== SCREEN 6: RIDE COMPLETED RECEIPT MODAL ==================== */}
      {showCompletedModal && createPortal(
        <div className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-neutral-950 text-white rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[92dvh] shadow-2xl border border-neutral-800 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-black px-5 py-4 sm:p-6 text-center space-y-1.5 sm:space-y-2 border-b border-neutral-800 shrink-0">
              <div className="w-10 h-1 bg-neutral-700 rounded-full mx-auto mb-2 sm:hidden" />
              <div className="w-12 h-12 sm:w-14 sm:h-14 bg-emerald-500 text-black rounded-full flex items-center justify-center mx-auto shadow-lg">
                <CheckCircle2 className="w-7 h-7 sm:w-8 sm:h-8" />
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">You've Arrived!</h2>
              <p className="text-xs text-neutral-400 truncate">
                Hope you had a comfortable trip to {dropoff?.name || 'your destination'}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-4 sm:space-y-5">
              <div className="text-center">
                <div className="text-3xl font-black text-white">
                  ₹{receiptFare + selectedTip}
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
                    className="w-full min-h-[46px] py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-sm shadow-xl transition flex items-center justify-center space-x-2 active:scale-[0.98] cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4 text-black" />
                    <span>Pay ₹{receiptFare + selectedTip} Now ({paymentMethod})</span>
                  </button>
                ) : (
                  <div className="w-full py-3 px-4 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-400 font-bold text-xs flex items-center justify-center space-x-2 shadow-sm animate-in fade-in">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>✓ ₹{receiptFare + selectedTip} Paid Successfully ({paymentMethod})</span>
                  </div>
                )}
              </div>

              <div className="bg-neutral-900 rounded-2xl p-4 border border-neutral-800 text-xs space-y-2.5">
                <div className="flex justify-between gap-2 text-neutral-400">
                  <span className="shrink-0">Driver</span>
                  <span className="font-semibold text-white text-right truncate">{activeDisplayDriver.name} ({activeDisplayDriver.vehicle})</span>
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
                  <span>₹{receiptFare + selectedTip}.00</span>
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
                      className={`min-h-[40px] py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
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
                      className="p-1.5 hover:scale-110 transition cursor-pointer"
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
            </div>

            <div className="px-5 pt-3 pb-safe sm:p-4 sm:pt-3 bg-neutral-950 border-t border-neutral-900 shrink-0">
              <button
                type="button"
                onClick={handleFinishAndReset}
                className="w-full min-h-[48px] py-3.5 sm:py-4 rounded-xl bg-white hover:bg-neutral-200 active:scale-[0.99] text-black font-extrabold text-sm shadow-xl transition cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-neutral-950 text-white rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[88dvh] shadow-2xl border border-neutral-800 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-black px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between shrink-0 border-b border-neutral-800">
              <div className="flex items-center space-x-2.5">
                <History className="w-5 h-5 text-emerald-400" />
                <h2 className="text-base sm:text-lg font-black tracking-tight text-white">Your Activity / Past Trips</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="w-9 h-9 flex items-center justify-center rounded-full text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
                aria-label="Close Activity"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3.5 divide-y divide-neutral-900">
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
                      <span className="truncate mr-2">{hist.tier} • {hist.driverName}</span>
                      <span className="font-mono bg-neutral-900 px-1.5 py-0.5 rounded text-neutral-300 border border-neutral-800 shrink-0">
                        {hist.plate}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="px-4 pt-3 pb-safe sm:p-4 bg-black border-t border-neutral-900 shrink-0">
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="w-full min-h-[44px] py-3 rounded-xl bg-white hover:bg-neutral-200 text-black font-bold text-xs shadow transition cursor-pointer"
              >
                Close Activity
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CHANGE PICKUP / SOURCE LOCATION MODAL ==================== */}
      {showPickupModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-neutral-950 text-white rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[90dvh] sm:max-h-[85dvh] shadow-2xl border border-neutral-800 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="bg-black px-4 py-3.5 sm:px-6 sm:py-5 flex items-center justify-between shrink-0 border-b border-neutral-800">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-8 h-8 rounded-full bg-blue-500/10 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black tracking-tight text-white truncate">Change Pickup Location</h2>
                  <p className="text-[11px] text-neutral-400 truncate">Where should your driver partner meet you?</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPickupModal(false)}
                className="w-9 h-9 flex items-center justify-center text-neutral-400 hover:text-white transition rounded-full hover:bg-neutral-800 cursor-pointer shrink-0"
                aria-label="Close Pickup Modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input Bar */}
            <div className="p-3.5 sm:p-4 border-b border-neutral-900 bg-neutral-900/40 space-y-2.5 sm:space-y-3 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={pickupModalInputRef}
                  type="text"
                  value={pickupSearchQuery}
                  onChange={(e) => handlePickupModalSearch(e.target.value)}
                  placeholder="Search pickup address, metro, landmark..."
                  className="w-full min-h-[46px] bg-neutral-900 border border-neutral-800 rounded-2xl pl-10 pr-12 py-3 text-base sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-blue-500 transition shadow-inner"
                />
                {pickupSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      handlePickupModalSearch('');
                      pickupModalInputRef.current?.focus();
                    }}
                    aria-label="Clear pickup search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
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
                  className="p-2.5 min-h-[48px] rounded-xl bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-800 border border-neutral-800 flex items-center space-x-2.5 transition cursor-pointer group text-left"
                >
                  <div className="w-7 h-7 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0 group-hover:bg-blue-500/20">
                    <LocateFixed className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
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
                  className="p-2.5 min-h-[48px] rounded-xl bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-800 border border-neutral-800 flex items-center space-x-2.5 transition cursor-pointer group text-left"
                >
                  <div className="w-7 h-7 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 group-hover:bg-emerald-500/20">
                    <Crosshair className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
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
            <div className="flex-1 max-h-64 sm:max-h-72 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-1.5 min-h-[180px]">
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
                        className={`w-full text-left p-3 min-h-[54px] rounded-2xl flex items-center justify-between transition cursor-pointer group ${
                          isSelected
                            ? 'bg-blue-950/40 border border-blue-500/50 text-white'
                            : 'hover:bg-neutral-900 border border-transparent'
                        }`}
                      >
                        <div className="flex items-start space-x-3 min-w-0 flex-1 mr-2">
                          <div className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected
                              ? 'bg-blue-500 border-blue-400 text-white'
                              : 'bg-neutral-900 border-neutral-800 text-neutral-400 group-hover:text-blue-400 group-hover:border-blue-500/50'
                          }`}>
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white truncate flex items-center space-x-2">
                              <span className="truncate">{item.name}</span>
                              {item.category && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-400 uppercase font-semibold shrink-0">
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
                        className={`w-full text-left p-3 min-h-[54px] rounded-2xl flex items-center justify-between transition cursor-pointer group ${
                          isSelected
                            ? 'bg-blue-950/40 border border-blue-500/50 text-white'
                            : 'hover:bg-neutral-900 border border-transparent'
                        }`}
                      >
                        <div className="flex items-start space-x-3 min-w-0 flex-1 mr-2">
                          <div className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected
                              ? 'bg-blue-500 border-blue-400 text-white'
                              : 'bg-neutral-900 border-neutral-800 text-neutral-400 group-hover:text-blue-400 group-hover:border-blue-500/50'
                          }`}>
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white truncate flex items-center space-x-2">
                              <span className="truncate">{loc.name}</span>
                              {loc.id === LOCATIONS[0].id && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-neutral-800 text-emerald-400 font-semibold shrink-0">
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
            <div className="px-4 pt-3 pb-safe sm:p-4 bg-black border-t border-neutral-900 shrink-0">
              <button
                type="button"
                onClick={() => setShowPickupModal(false)}
                className="w-full min-h-[44px] py-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white font-bold text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TOAST NOTIFICATIONS ==================== */}
      {showCallToast && (
        <div className="fixed top-14 sm:top-auto sm:bottom-6 left-3 right-3 sm:left-auto sm:right-6 z-50 max-w-sm sm:w-auto bg-neutral-900 text-white px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl shadow-2xl flex items-center space-x-3 border border-neutral-800 animate-in slide-in-from-bottom-5">
          <Phone className="w-5 h-5 text-emerald-400 animate-bounce shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">Calling {activeDisplayDriver.name}...</div>
            <div className="text-[10px] text-neutral-400 truncate">
              Connecting via Uber Secure Masked Line ({activeDisplayDriver.phone || '+91 98765 43210'})
            </div>
          </div>
        </div>
      )}

      {showShareToast && (
        <div className="fixed top-14 sm:top-auto sm:bottom-6 left-3 right-3 sm:left-auto sm:right-6 z-50 max-w-sm sm:w-auto bg-blue-600 text-white px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl shadow-2xl flex items-center space-x-3 border border-blue-500 animate-in slide-in-from-bottom-5">
          <Share2 className="w-5 h-5 text-white animate-pulse shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">Live Tracking Link Copied!</div>
            <div className="text-[10px] text-blue-100 truncate">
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

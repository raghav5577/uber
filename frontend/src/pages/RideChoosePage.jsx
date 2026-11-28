import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  Car,
  Navigation,
  Clock,
  User,
  ChevronDown,
  Search,
  Share2,
  X,
  CreditCard,
  Phone,
  MessageSquare,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  Zap,
  ArrowRight,
  Package,
  Plus
} from 'lucide-react';
import { LOCATIONS, VEHICLE_TIERS } from '../constants/locations';
import { FLEET_DRIVERS, getDriverForTier, getDriverById } from '../constants/fleet';
import { searchLocations } from '../services/geocoding';
import { getFareEstimate, requestRide, updateDriverLocation, creditDriverTripEarnings } from '../services/api';
import {
  getCurrentRider,
  saveActiveTrip,
  getActiveTrip,
  addRideToHistory
} from '../services/auth';

// Custom icons
const createCalloutIcon = (text, isPickup = true) =>
  L.divIcon({
    className: 'custom-callout-marker',
    html: `
      <div style="
        background: #000000;
        color: #ffffff;
        padding: 6px 12px;
        border-radius: 9999px;
        font-size: 11px;
        font-weight: 700;
        font-family: sans-serif;
        box-shadow: 0 4px 12px rgba(0,0,0,0.4);
        white-space: nowrap;
        display: flex;
        align-items: center;
        gap: 6px;
        border: 1.5px solid ${isPickup ? '#06C167' : '#ffffff'};
      ">
        <span style="width: 7px; height: 7px; border-radius: 9999px; background: ${
          isPickup ? '#06C167' : '#ffffff'
        };"></span>
        <span>${text}</span>
      </div>
    `,
    iconSize: [160, 32],
    iconAnchor: [80, 16]
  });

const createCarIcon = (vehicleType = 'car', bearing = 0) => {
  const isAuto = vehicleType === 'auto';
  const isMoto = vehicleType === 'moto';
  return L.divIcon({
    className: 'custom-vehicle-marker',
    html: `
      <div style="
        width: 36px;
        height: 36px;
        background: ${isAuto ? '#059669' : isMoto ? '#2563eb' : '#000000'};
        border: 2px solid #ffffff;
        border-radius: 9999px;
        display: flex;
        align-items: center;
        justify-content: center;
        transform: rotate(${bearing}deg);
        box-shadow: 0 4px 10px rgba(0,0,0,0.35);
      ">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          ${
            isAuto
              ? '<path d="M4 11h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z"/><circle cx="6.5" cy="19.5" r="2.5"/><circle cx="17.5" cy="19.5" r="2.5"/>'
              : isMoto
              ? '<circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/><path d="M12 18v-7l3-3h3"/>'
              : '<path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H7.5a1 1 0 0 0-.8.4L4 11l-5.16.86a1 1 0 0 0-.84.99V16h3m14 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm-10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"/>'
          }
        </svg>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18]
  });
};

function MapViewUpdater({ bounds, center }) {
  const map = useMap();
  useEffect(() => {
    try {
      if (bounds && typeof bounds.isValid === 'function' && bounds.isValid()) {
        map.fitBounds(bounds, { padding: [60, 60], maxZoom: 15, animate: false });
      } else if (center) {
        map.setView(center, 13, { animate: false });
      }
    } catch (err) {
      console.warn('[MapBounds] fitBounds safely bypassed:', err);
    }
  }, [map, bounds, center]);
  return null;
}

export default function RideChoosePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const currentRider = getCurrentRider();

  // Locations State with robust bidirectional query parsing
  const pickupQuery = (searchParams.get('pickup') || '').trim().toLowerCase();
  const dropoffQuery = (searchParams.get('dropoff') || '').trim().toLowerCase();

  const defaultPickup =
    (pickupQuery
      ? LOCATIONS.find(
          (l) =>
            l.name.toLowerCase().includes(pickupQuery) ||
            pickupQuery.includes(l.name.toLowerCase())
        )
      : null) || LOCATIONS[0];

  const defaultDropoff =
    (dropoffQuery
      ? LOCATIONS.find(
          (l) =>
            l.name.toLowerCase().includes(dropoffQuery) ||
            dropoffQuery.includes(l.name.toLowerCase())
        )
      : null) || LOCATIONS[1];

  const [pickup, setPickup] = useState(defaultPickup);
  const [dropoff, setDropoff] = useState(defaultDropoff);
  const [pickupText, setPickupText] = useState(defaultPickup?.name || 'Bennett University');
  const [dropoffText, setDropoffText] = useState(defaultDropoff?.name || 'Alpha 2 Main Market');

  // Search autocomplete
  const [activeSearchInput, setActiveSearchInput] = useState(null); // 'pickup' | 'dropoff' | null
  const [searchResults, setSearchResults] = useState([]);

  // Selected Service Tier
  const [selectedTierId, setSelectedTierId] = useState('bike_saver');
  const [paymentMethod, setPaymentMethod] = useState('Cash');

  // Live Trip Session State
  const [activeTrip, setActiveTrip] = useState(getActiveTrip());
  const [rideStep, setRideStep] = useState('choose'); // 'choose' | 'matching' | 'arriving' | 'on_trip' | 'completed'

  // Route & ETA calculation
  const [fareData, setFareData] = useState(null);
  const [routeCoordinates, setRouteCoordinates] = useState([]);
  const [driverLocation, setDriverLocation] = useState(null);

  // Sync with cross-tab / cross-window active trip updates
  useEffect(() => {
    const handleTripUpdate = (e) => {
      const trip = e.detail;
      setActiveTrip(trip);
      if (!trip) {
        setRideStep('choose');
      } else if (trip.status === 'searching') {
        setRideStep('matching');
      } else if (trip.status === 'accepted') {
        setRideStep('arriving');
      } else if (trip.status === 'in_progress') {
        setRideStep('on_trip');
      } else if (trip.status === 'completed') {
        setRideStep('completed');
      }
    };

    window.addEventListener('uber_trip_updated', handleTripUpdate);
    return () => window.removeEventListener('uber_trip_updated', handleTripUpdate);
  }, []);

  // Fetch Fare & Route when pickup and dropoff change
  useEffect(() => {
    if (!pickup?.lat || !dropoff?.lat) return;

    // Check if identical
    if (Math.abs(pickup.lat - dropoff.lat) < 0.0001 && Math.abs(pickup.lng - dropoff.lng) < 0.0001) {
      setFareData(null);
      setRouteCoordinates([]);
      return;
    }

    // Generate accurate route waypoints
    const distLat = dropoff.lat - pickup.lat;
    const distLng = dropoff.lng - pickup.lng;
    const distanceKm = +(Math.sqrt(distLat * distLat + distLng * distLng) * 111).toFixed(1);
    const durationMin = Math.max(4, Math.round(distanceKm * 1.6));

    // Simulated waypoint road curves
    const steps = 30;
    const coords = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const lat = pickup.lat + distLat * t + Math.sin(t * Math.PI) * 0.003;
      const lng = pickup.lng + distLng * t + Math.cos(t * Math.PI) * 0.002;
      coords.push([lat, lng]);
    }
    setRouteCoordinates(coords);

    // Call Fare estimate endpoint with fallback
    getFareEstimate(pickup, dropoff)
      .then((res) => {
        setFareData({
          fare: res.fare || Math.round(30 + distanceKm * 14 + durationMin * 2),
          distanceKm,
          durationMin
        });
      })
      .catch(() => {
        setFareData({
          fare: Math.round(30 + distanceKm * 14 + durationMin * 2),
          distanceKm,
          durationMin
        });
      });
  }, [pickup, dropoff]);

  // Handle location search query
  useEffect(() => {
    if (!activeSearchInput) return;
    const query = activeSearchInput === 'pickup' ? pickupText : dropoffText;
    if (query.trim().length > 1) {
      const filtered = LOCATIONS.filter(
        (l) =>
          l.name.toLowerCase().includes(query.toLowerCase()) ||
          l.address.toLowerCase().includes(query.toLowerCase())
      );
      setSearchResults(filtered);
    } else {
      setSearchResults(LOCATIONS.slice(0, 5));
    }
  }, [pickupText, dropoffText, activeSearchInput]);

  // ETA Calculation Formula (Realistic, non-promotional)
  const tripETAs = useMemo(() => {
    const now = new Date();
    const formatTime = (addMinutes) => {
      const d = new Date(now.getTime() + addMinutes * 60000);
      return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
    };

    const dist = fareData?.distanceKm || 12;
    const dur = fareData?.durationMin || 22;

    // Standard transparent pricing formula: Base + (dist * rate)
    return {
      bike_saver: {
        awayMin: 4,
        dropoffTime: formatTime(dur + 4),
        price: +(Math.max(30, 20 + dist * 5)).toFixed(2),
        tag: 'Faster',
        tagColor: 'bg-blue-600',
        capacity: 1,
        desc: 'Quickest 2-wheeler ride'
      },
      uber_go: {
        awayMin: 7,
        dropoffTime: formatTime(dur + 7),
        price: +(Math.max(90, 45 + dist * 11.5)).toFixed(2),
        tag: 'Good deal',
        tagColor: 'bg-emerald-600',
        capacity: 4,
        desc: 'Comfortable, compact rides'
      },
      uber_bike: {
        awayMin: 4,
        dropoffTime: formatTime(dur + 4),
        price: +(Math.max(32, 22 + dist * 5.2)).toFixed(2),
        tag: null,
        capacity: 1,
        desc: 'Affordable 2 wheeler rides'
      },
      uber_auto: {
        awayMin: 8,
        dropoffTime: formatTime(dur + 8),
        price: +(Math.max(60, 35 + dist * 8.5)).toFixed(2),
        tag: null,
        capacity: 3,
        desc: 'Pay directly to driver, cash/UPI only'
      },
      uber_premier: {
        awayMin: 10,
        dropoffTime: formatTime(dur + 10),
        price: +(Math.max(140, 70 + dist * 15)).toFixed(2),
        tag: 'Top-rated',
        tagColor: 'bg-purple-600',
        capacity: 4,
        desc: 'Comfortable sedans, top-rated drivers'
      }
    };
  }, [fareData]);

  // Request Ride Action
  const handleRequestRide = async () => {
    const selectedETA = tripETAs[selectedTierId] || tripETAs.uber_go;
    const assignedDriver = getDriverForTier(selectedTierId) || FLEET_DRIVERS[0];
    const pin = Math.floor(1000 + Math.random() * 9000).toString();

    const newTrip = {
      id: `ride_${Date.now()}`,
      status: 'searching',
      pickup,
      source: pickup,
      dropoff,
      destination: dropoff,
      tier: selectedTierId,
      tierName:
        selectedTierId === 'bike_saver'
          ? 'Bike Saver'
          : selectedTierId === 'uber_go'
          ? 'Uber Go AC'
          : selectedTierId === 'uber_auto'
          ? 'Uber Auto'
          : 'Premier',
      fare: selectedETA.price,
      pin,
      otp: pin,
      riderId: currentRider?.id || 'rider_raghav',
      riderName: currentRider?.name || 'Raghav Karnatak',
      riderPhone: currentRider?.phone || '+91 98100 11223',
      riderRating: currentRider?.rating || '4.95 ★',
      driver: assignedDriver,
      driverId: assignedDriver.id,
      distanceKm: fareData?.distanceKm || 12,
      durationMin: fareData?.durationMin || 22,
      createdAt: new Date().toISOString()
    };

    setActiveTrip(newTrip);
    saveActiveTrip(newTrip);
    setRideStep('matching');

    // Position driver near pickup
    const initialDriverLoc = {
      lat: pickup.lat + (assignedDriver.dLat || 0.0035),
      lng: pickup.lng + (assignedDriver.dLng || 0.0035)
    };
    setDriverLocation(initialDriverLoc);
  };

  // Fast forward driver arrival & trip simulation
  const handleStartTrip = () => {
    if (!activeTrip) return;
    const onTrip = { ...activeTrip, status: 'in_progress' };
    setActiveTrip(onTrip);
    saveActiveTrip(onTrip);
    setRideStep('on_trip');
  };

  const handleCompleteTrip = () => {
    if (!activeTrip) return;
    const completed = { ...activeTrip, status: 'completed' };
    setActiveTrip(completed);
    saveActiveTrip(null);
    addRideToHistory(completed);
    const targetDriverId = activeTrip.driverId || activeTrip.driver?.id;
    if (targetDriverId) {
      creditDriverTripEarnings(targetDriverId, activeTrip.fare).catch(() => {});
    }
    setRideStep('completed');
  };

  const handleResetToBooking = () => {
    setActiveTrip(null);
    saveActiveTrip(null);
    setRideStep('choose');
  };

  // Map Bounds Calculation with safety guard
  const mapBounds = useMemo(() => {
    if (!pickup?.lat || !dropoff?.lat) return null;
    if (Math.abs(pickup.lat - dropoff.lat) < 0.0001 && Math.abs(pickup.lng - dropoff.lng) < 0.0001) {
      return null;
    }
    try {
      const b = L.latLngBounds([
        [pickup.lat, pickup.lng],
        [dropoff.lat, dropoff.lng]
      ]);
      return b.isValid() ? b : null;
    } catch {
      return null;
    }
  }, [pickup, dropoff]);

  return (
    <div className="h-screen w-screen bg-[#f3f3f3] flex flex-col font-sans text-neutral-900 overflow-hidden">
      {/* --- Top Navigation Header (Matching Image 4) --- */}
      <header className="h-16 bg-white border-b border-neutral-200 px-6 sm:px-10 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center space-x-10">
          <Link to="/" className="text-2xl font-black tracking-tight text-black">
            Uber
          </Link>

          {/* Top Service Tabs */}
          <nav className="flex items-center space-x-6 text-sm font-bold">
            <button
              type="button"
              className="flex items-center space-x-2 py-5 text-black border-b-2 border-black -mb-[1px]"
            >
              <Car className="w-4 h-4" />
              <span>Ride</span>
            </button>
            <button
              type="button"
              className="flex items-center space-x-2 py-5 text-neutral-500 hover:text-black transition"
            >
              <Package className="w-4 h-4" />
              <span>Parcel</span>
            </button>
            <button
              type="button"
              className="flex items-center space-x-2 py-5 text-neutral-500 hover:text-black transition"
            >
              <Navigation className="w-4 h-4" />
              <span>Rentals</span>
            </button>
          </nav>
        </div>

        {/* Right Navigation Controls */}
        <div className="flex items-center space-x-4">
          <button
            type="button"
            title="Share ride details"
            className="p-2 rounded-full hover:bg-neutral-100 text-neutral-700 transition"
          >
            <Share2 className="w-4 h-4" />
          </button>

          <Link
            to="/activity"
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full hover:bg-neutral-100 text-xs font-bold text-neutral-800 transition"
          >
            <span>📋</span>
            <span>Activity</span>
          </Link>

          <Link
            to="/account"
            className="w-8 h-8 rounded-full bg-neutral-900 text-white flex items-center justify-center text-xs font-bold hover:bg-neutral-800 transition shadow-sm"
          >
            {currentRider?.avatar || 'RK'}
          </Link>
        </div>
      </header>

      {/* --- Main 3-Pane Body --- */}
      <main className="flex-1 flex overflow-hidden relative">
        {/* ======================================================== */}
        {/* PANE 1: "Get a ride" Left Sidebar (Width: ~320px)       */}
        {/* ======================================================== */}
        <div className="w-80 bg-white border-r border-neutral-200 flex flex-col p-5 shrink-0 z-20 shadow-sm overflow-y-auto">
          <h2 className="text-lg font-black tracking-tight text-neutral-900 mb-4">
            Get a ride
          </h2>

          {/* Location Box */}
          <div className="relative rounded-2xl bg-neutral-100 border border-neutral-200 p-3 space-y-2.5">
            {/* Pickup Input */}
            <div className="relative flex items-center space-x-2.5">
              <div className="w-3 h-3 rounded-full border-2 border-black bg-white shrink-0"></div>
              <input
                type="text"
                value={pickupText}
                onFocus={() => setActiveSearchInput('pickup')}
                onChange={(e) => setPickupText(e.target.value)}
                placeholder="Pickup location"
                className="w-full bg-transparent text-xs font-bold text-neutral-900 focus:outline-none"
              />
            </div>

            <div className="ml-1 w-[2px] h-3 bg-neutral-300"></div>

            {/* Dropoff Input */}
            <div className="relative flex items-center space-x-2.5">
              <div className="w-3 h-3 rounded-[2px] bg-black shrink-0"></div>
              <input
                type="text"
                value={dropoffText}
                onFocus={() => setActiveSearchInput('dropoff')}
                onChange={(e) => setDropoffText(e.target.value)}
                placeholder="Where to?"
                className="w-full bg-transparent text-xs font-bold text-neutral-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setActiveSearchInput('dropoff')}
                className="text-neutral-500 hover:text-black"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Search Autocomplete Dropdown if active */}
          {activeSearchInput && searchResults.length > 0 && (
            <div className="mt-2 bg-white rounded-xl border border-neutral-200 shadow-xl p-2 max-h-48 overflow-y-auto space-y-1">
              <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                <span>Select Location</span>
                <button
                  type="button"
                  onClick={() => setActiveSearchInput(null)}
                  className="text-neutral-500 hover:text-black"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              {searchResults.map((loc) => (
                <button
                  key={loc.id || loc.name}
                  type="button"
                  onClick={() => {
                    if (activeSearchInput === 'pickup') {
                      setPickup(loc);
                      setPickupText(loc.name);
                    } else {
                      setDropoff(loc);
                      setDropoffText(loc.name);
                    }
                    setActiveSearchInput(null);
                  }}
                  className="w-full text-left p-2 rounded-lg hover:bg-neutral-100 flex items-center space-x-2 text-xs transition"
                >
                  <div className="w-2 h-2 rounded-full bg-neutral-400 shrink-0"></div>
                  <div className="truncate">
                    <div className="font-bold text-neutral-900 truncate">{loc.name}</div>
                    <div className="text-[10px] text-neutral-500 truncate">{loc.address}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Pickup Now Selector */}
          <div className="mt-4 flex items-center justify-between p-3 rounded-xl bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-800 cursor-pointer hover:bg-neutral-200 transition">
            <div className="flex items-center space-x-2">
              <Clock className="w-4 h-4 text-neutral-600" />
              <span>Pickup now</span>
            </div>
            <ChevronDown className="w-4 h-4 text-neutral-500" />
          </div>

          {/* For Me Selector */}
          <div className="mt-2 flex items-center justify-between p-3 rounded-xl bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-800 cursor-pointer hover:bg-neutral-200 transition">
            <div className="flex items-center space-x-2">
              <User className="w-4 h-4 text-neutral-600" />
              <span>For me ({currentRider?.name?.split(' ')[0] || 'Raghav'})</span>
            </div>
            <ChevronDown className="w-4 h-4 text-neutral-500" />
          </div>

          {/* Trip Summary Stats */}
          {fareData && (
            <div className="mt-6 p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-xs space-y-2">
              <div className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                Trip Distance & Duration
              </div>
              <div className="flex justify-between font-bold text-neutral-800">
                <span>Distance:</span>
                <span>{fareData.distanceKm} km</span>
              </div>
              <div className="flex justify-between font-bold text-neutral-800">
                <span>Est. Driving Time:</span>
                <span>{fareData.durationMin} mins</span>
              </div>
              <div className="flex justify-between font-bold text-neutral-800 border-t border-neutral-200 pt-2">
                <span>Fare Calculation:</span>
                <span>Transparent standard rate</span>
              </div>
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* PANE 2: "Choose a ride" List / Trip Status (Width: 420px)*/}
        {/* ======================================================== */}
        <div className="w-[420px] bg-white border-r border-neutral-200 flex flex-col shrink-0 z-20 overflow-y-auto">
          {rideStep === 'choose' && (
            <>
              {/* Heading */}
              <div className="p-5 pb-3">
                <h1 className="text-2xl font-black tracking-tight text-neutral-900">
                  Choose a ride
                </h1>
                <p className="text-xs font-bold text-neutral-500 mt-1">
                  Rides we think you'll like
                </p>
              </div>

              {/* Ride Options List */}
              <div className="flex-1 px-4 space-y-2.5 overflow-y-auto">
                {/* 1. Bike Saver */}
                <div
                  onClick={() => setSelectedTierId('bike_saver')}
                  className={`p-3.5 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between ${
                    selectedTierId === 'bike_saver'
                      ? 'border-black bg-neutral-50 shadow-sm'
                      : 'border-transparent bg-white hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="w-12 h-12 flex items-center justify-center shrink-0">
                      <span className="text-2xl">🏍️</span>
                    </div>
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-sm font-extrabold text-neutral-900">
                          Bike Saver
                        </span>
                        <span className="flex items-center text-xs text-neutral-500">
                          <User className="w-3 h-3" />
                          <span>1</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        {tripETAs.bike_saver.awayMin} mins away • {tripETAs.bike_saver.dropoffTime}
                      </div>
                      <div className="mt-1">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-600 text-white">
                          ⚡ Faster
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-base font-black text-neutral-900">
                      ₹{tripETAs.bike_saver.price}
                    </div>
                  </div>
                </div>

                {/* 2. Uber Go AC */}
                <div
                  onClick={() => setSelectedTierId('uber_go')}
                  className={`p-3.5 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between ${
                    selectedTierId === 'uber_go'
                      ? 'border-black bg-neutral-50 shadow-sm'
                      : 'border-transparent bg-white hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="w-12 h-12 flex items-center justify-center shrink-0">
                      <span className="text-2xl">🚗</span>
                    </div>
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-sm font-extrabold text-neutral-900">
                          Uber Go AC
                        </span>
                        <span className="flex items-center text-xs text-neutral-500">
                          <User className="w-3 h-3" />
                          <span>4</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        {tripETAs.uber_go.awayMin} mins away • {tripETAs.uber_go.dropoffTime}
                      </div>
                      <div className="mt-1">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                          Good deal
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-base font-black text-neutral-900">
                      ₹{tripETAs.uber_go.price}
                    </div>
                  </div>
                </div>

                {/* 3. Bike */}
                <div
                  onClick={() => setSelectedTierId('uber_bike')}
                  className={`p-3.5 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between ${
                    selectedTierId === 'uber_bike'
                      ? 'border-black bg-neutral-50 shadow-sm'
                      : 'border-transparent bg-white hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="w-12 h-12 flex items-center justify-center shrink-0">
                      <span className="text-2xl">🛵</span>
                    </div>
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-sm font-extrabold text-neutral-900">
                          Bike
                        </span>
                        <span className="flex items-center text-xs text-neutral-500">
                          <User className="w-3 h-3" />
                          <span>1</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        {tripETAs.uber_bike.awayMin} mins away • {tripETAs.uber_bike.dropoffTime}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">
                        Affordable 2 wheeler rides
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-base font-black text-neutral-900">
                      ₹{tripETAs.uber_bike.price}
                    </div>
                  </div>
                </div>

                {/* 4. Auto */}
                <div
                  onClick={() => setSelectedTierId('uber_auto')}
                  className={`p-3.5 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between ${
                    selectedTierId === 'uber_auto'
                      ? 'border-black bg-neutral-50 shadow-sm'
                      : 'border-transparent bg-white hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="w-12 h-12 flex items-center justify-center shrink-0">
                      <span className="text-2xl">🛺</span>
                    </div>
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-sm font-extrabold text-neutral-900">
                          Auto
                        </span>
                        <span className="flex items-center text-xs text-neutral-500">
                          <User className="w-3 h-3" />
                          <span>3</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        {tripETAs.uber_auto.awayMin} mins away • {tripETAs.uber_auto.dropoffTime}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">
                        Pay directly to driver, cash/UPI only
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-base font-black text-neutral-900">
                      ₹{tripETAs.uber_auto.price}
                    </div>
                  </div>
                </div>

                {/* 5. Premier */}
                <div
                  onClick={() => setSelectedTierId('uber_premier')}
                  className={`p-3.5 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between ${
                    selectedTierId === 'uber_premier'
                      ? 'border-black bg-neutral-50 shadow-sm'
                      : 'border-transparent bg-white hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="w-12 h-12 flex items-center justify-center shrink-0">
                      <span className="text-2xl">🚘</span>
                    </div>
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-sm font-extrabold text-neutral-900">
                          Premier
                        </span>
                        <span className="flex items-center text-xs text-neutral-500">
                          <User className="w-3 h-3" />
                          <span>4</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        {tripETAs.uber_premier.awayMin} mins away • {tripETAs.uber_premier.dropoffTime}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">
                        Comfortable sedans, top-rated drivers
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-base font-black text-neutral-900">
                      ₹{tripETAs.uber_premier.price}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Sticky Payment & Action Bar (Matching Image 4) */}
              <div className="p-4 bg-white border-t border-neutral-200 space-y-3 shrink-0">
                <div
                  onClick={() =>
                    setPaymentMethod((p) => (p === 'Cash' ? 'Uber Cash (Simulated)' : 'Cash'))
                  }
                  className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 cursor-pointer transition text-xs font-bold text-neutral-800"
                >
                  <div className="flex items-center space-x-2">
                    <span className="text-sm">💵</span>
                    <span>{paymentMethod}</span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-neutral-500" />
                </div>

                <button
                  type="button"
                  onClick={handleRequestRide}
                  className="w-full h-12 bg-black hover:bg-neutral-800 text-white font-bold text-sm rounded-xl transition flex items-center justify-center shadow-md"
                >
                  Request{' '}
                  {selectedTierId === 'bike_saver'
                    ? 'Bike Saver'
                    : selectedTierId === 'uber_go'
                    ? 'Uber Go'
                    : selectedTierId === 'uber_auto'
                    ? 'Uber Auto'
                    : 'Premier'}
                </button>
              </div>
            </>
          )}

          {/* RIDE MATCHING SCREEN */}
          {rideStep === 'matching' && (
            <div className="flex-1 p-6 flex flex-col justify-between">
              <div className="space-y-4 text-center pt-8">
                <div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 border-4 border-emerald-500/20 flex items-center justify-center">
                  <div className="w-8 h-8 rounded-full border-3 border-emerald-600 border-t-transparent animate-spin"></div>
                </div>
                <h2 className="text-xl font-black text-neutral-900">
                  Finding your driver...
                </h2>
                <p className="text-xs text-neutral-500">
                  Contacting nearby drivers in Delhi-NCR cluster
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-2 text-xs">
                <div className="flex justify-between text-neutral-600">
                  <span>Pickup:</span>
                  <span className="font-bold text-neutral-900">{pickup?.name}</span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>Destination:</span>
                  <span className="font-bold text-neutral-900">{dropoff?.name}</span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>Fare:</span>
                  <span className="font-bold text-emerald-700">₹{activeTrip?.fare || 150}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetToBooking}
                className="w-full h-11 rounded-xl bg-neutral-200 hover:bg-neutral-300 font-bold text-xs text-neutral-800 transition"
              >
                Cancel Request
              </button>
            </div>
          )}

          {/* DRIVER ARRIVING SCREEN */}
          {rideStep === 'arriving' && (
            <div className="flex-1 p-6 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                      Driver is Arriving
                    </span>
                    <h3 className="text-lg font-black text-emerald-950 mt-0.5">
                      Arriving in 3 mins
                    </h3>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-neutral-500 uppercase tracking-wider">
                      Ride PIN
                    </span>
                    <div className="text-2xl font-black text-neutral-900 tracking-wider">
                      {activeTrip?.pin || '4821'}
                    </div>
                  </div>
                </div>

                {/* Driver Details Card */}
                <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 rounded-full bg-neutral-900 text-white font-extrabold flex items-center justify-center text-sm">
                        {activeTrip?.driver?.name?.[0] || 'D'}
                      </div>
                      <div>
                        <div className="font-bold text-neutral-900">
                          {activeTrip?.driver?.name || 'Rajesh Kumar'}
                        </div>
                        <div className="text-xs text-neutral-500">
                          ★ {activeTrip?.driver?.rating || '4.92'} • {activeTrip?.driver?.trips || '1,840'} trips
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-bold text-neutral-900">
                        {activeTrip?.driver?.vehicle || 'White Maruti Dzire'}
                      </div>
                      <div className="text-xs font-mono font-bold text-neutral-700 bg-neutral-200 px-2 py-0.5 rounded mt-0.5">
                        {activeTrip?.driver?.plate || 'DL 01 AB 1234'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 pt-2 border-t border-neutral-200">
                    <button
                      type="button"
                      className="flex-1 py-2 rounded-xl bg-neutral-200 hover:bg-neutral-300 font-bold text-xs text-neutral-800 flex items-center justify-center space-x-1.5 transition"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call Driver</span>
                    </button>
                    <button
                      type="button"
                      className="flex-1 py-2 rounded-xl bg-neutral-200 hover:bg-neutral-300 font-bold text-xs text-neutral-800 flex items-center justify-center space-x-1.5 transition"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleStartTrip}
                  className="w-full h-12 bg-black hover:bg-neutral-800 text-white font-bold text-xs rounded-xl transition flex items-center justify-center space-x-2 shadow"
                >
                  <span>Start Trip (Verify PIN)</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetToBooking}
                  className="w-full py-2 text-center text-xs text-neutral-500 hover:text-black"
                >
                  Cancel Trip
                </button>
              </div>
            </div>
          )}

          {/* ON TRIP TO DESTINATION SCREEN */}
          {rideStep === 'on_trip' && (
            <div className="flex-1 p-6 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-neutral-900 text-white flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      On Trip to Destination
                    </span>
                    <h3 className="text-lg font-black text-white mt-0.5">
                      Dropping at {dropoff?.name}
                    </h3>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-neutral-400">Est. Arrival</span>
                    <div className="text-sm font-bold text-white">18 mins</div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Driver:</span>
                    <span className="font-bold text-neutral-900">{activeTrip?.driver?.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Vehicle:</span>
                    <span className="font-bold text-neutral-900">
                      {activeTrip?.driver?.vehicle} ({activeTrip?.driver?.plate})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Fare:</span>
                    <span className="font-bold text-emerald-700">₹{activeTrip?.fare}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Safety:</span>
                    <span className="font-bold text-blue-600">Uber 24/7 Safety Toolkit Active</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCompleteTrip}
                className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition flex items-center justify-center space-x-2 shadow"
              >
                <span>Complete Trip & Dropoff</span>
              </button>
            </div>
          )}

          {/* TRIP COMPLETED / ARRIVED SCREEN */}
          {rideStep === 'completed' && (
            <div className="flex-1 p-6 flex flex-col justify-between text-center">
              <div className="space-y-4 pt-6">
                <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 flex items-center justify-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600" />
                </div>
                <h2 className="text-2xl font-black text-neutral-900">
                  You've Arrived!
                </h2>
                <p className="text-xs text-neutral-500">
                  Hope you had a comfortable journey to {dropoff?.name}
                </p>

                <div className="p-5 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-2.5 text-xs text-left">
                  <div className="text-center font-black text-2xl text-neutral-900 mb-2">
                    ₹{activeTrip?.fare || 150}
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>Base Fare:</span>
                    <span>₹40.00</span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>Distance & Time Charge:</span>
                    <span>₹{((activeTrip?.fare || 150) - 60).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>Taxes & Tolls:</span>
                    <span>₹20.00</span>
                  </div>
                  <div className="border-t border-neutral-200 pt-2 flex justify-between font-bold text-neutral-900 text-sm">
                    <span>Total Paid (Cash):</span>
                    <span>₹{activeTrip?.fare || 150}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-neutral-700">
                    Rate your trip with {activeTrip?.driver?.name || 'Driver'}
                  </div>
                  <div className="flex justify-center space-x-2 text-xl text-amber-400">
                    <span>★</span>
                    <span>★</span>
                    <span>★</span>
                    <span>★</span>
                    <span>★</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetToBooking}
                className="w-full h-12 bg-black hover:bg-neutral-800 text-white font-bold text-xs rounded-xl transition shadow"
              >
                Done / Book another ride
              </button>
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* PANE 3: Leaflet OpenStreetMap (Fills remaining width)     */}
        {/* ======================================================== */}
        <div className="flex-1 h-full relative">
          <MapContainer
            center={[28.4541, 77.5881]}
            zoom={13}
            zoomControl={false}
            className="w-full h-full"
          >
            {/* OpenStreetMap Free Tile Layer (Zero watermarks, Zero API Keys) */}
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            <MapViewUpdater bounds={mapBounds} center={[28.4541, 77.5881]} />

            {/* Route Polyline */}
            {routeCoordinates.length > 0 && (
              <Polyline
                positions={routeCoordinates}
                color="#000000"
                weight={5}
                opacity={0.85}
              />
            )}

            {/* Floating Pickup Callout Pill */}
            {pickup?.lat && pickup?.lng && (
              <Marker
                position={[pickup.lat, pickup.lng]}
                icon={createCalloutIcon(`4 min | From ${pickup.name?.split(' ')?.[0] || 'Pickup'}...`, true)}
              />
            )}

            {/* Floating Dropoff Callout Pill */}
            {dropoff?.lat && dropoff?.lng && (
              <Marker
                position={[dropoff.lat, dropoff.lng]}
                icon={createCalloutIcon(`To ${dropoff.name || 'Destination'} >`, false)}
              />
            )}

            {/* Nearby Live Fleet Markers */}
            {FLEET_DRIVERS.map((driver) => {
              const baseLat = pickup?.lat || 28.4541;
              const baseLng = pickup?.lng || 77.5881;
              const pos = [baseLat + (driver.dLat || 0.0035), baseLng + (driver.dLng || 0.0035)];
              return (
                <Marker
                  key={driver.id}
                  position={pos}
                  icon={createCarIcon(driver.vehicleType || 'car', driver.heading || 45)}
                />
              );
            })}
          </MapContainer>

          {/* Map Zoom Controls on bottom right */}
          <div className="absolute bottom-6 right-6 z-[400] flex flex-col space-y-2">
            <button
              type="button"
              onClick={() => {
                const mapEl = document.querySelector('.leaflet-container');
                if (mapEl && mapEl._leaflet_map) mapEl._leaflet_map.zoomIn();
              }}
              className="w-9 h-9 bg-white hover:bg-neutral-100 rounded-xl shadow-lg border border-neutral-200 flex items-center justify-center text-lg font-bold text-neutral-800 transition"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => {
                const mapEl = document.querySelector('.leaflet-container');
                if (mapEl && mapEl._leaflet_map) mapEl._leaflet_map.zoomOut();
              }}
              className="w-9 h-9 bg-white hover:bg-neutral-100 rounded-xl shadow-lg border border-neutral-200 flex items-center justify-center text-lg font-bold text-neutral-800 transition"
            >
              -
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

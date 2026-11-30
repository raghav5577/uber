import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Car,
  Navigation,
  CheckCircle2,
  ChevronRight,
  Radio,
  Clock
} from 'lucide-react';
import { getCurrentRider, isLocallyClosedTrip } from '../services/auth';
import { fetchRemoteActiveTrips } from '../services/api';
import { isOpenTrip, matchesRider } from '../services/tripState';

export default function FloatingOngoingRide() {
  const navigate = useNavigate();
  const location = useLocation();
  const [currentRider, setCurrentRider] = useState(() => getCurrentRider());
  const [activeTrip, setActiveTrip] = useState(null);
  const currentRiderRef = useRef(currentRider);

  useEffect(() => {
    let mounted = true;
    let sequence = 0;
    const syncLocalTrip = () => {
      setActiveTrip((trip) => isLocallyClosedTrip(trip?.id) ? null : trip);
      refresh();
    };
    const handleAuth = () => {
      const rider = getCurrentRider();
      currentRiderRef.current = rider;
      setCurrentRider(rider);
      setActiveTrip(null);
      refresh();
    };
    const refresh = async () => {
      const rider = currentRiderRef.current;
      if (!rider) return;
      const request = ++sequence;
      const trips = await fetchRemoteActiveTrips();
      if (!mounted || !trips || request !== sequence || currentRiderRef.current?.id !== rider.id) return;
      setActiveTrip(trips.find((trip) => isOpenTrip(trip) && matchesRider(trip, rider) &&
        !isLocallyClosedTrip(trip.id)) || null);
    };

    refresh();
    const interval = setInterval(refresh, 1000);
    window.addEventListener('uber_auth_changed', handleAuth);
    window.addEventListener('uber_trip_updated', syncLocalTrip);
    window.addEventListener('uber_refresh_trips', refresh);
    return () => {
      mounted = false;
      clearInterval(interval);
      window.removeEventListener('uber_auth_changed', handleAuth);
      window.removeEventListener('uber_trip_updated', syncLocalTrip);
      window.removeEventListener('uber_refresh_trips', refresh);
    };
  }, []);

  // Never render on driver or fleet partner pages
  const isDriverOrFleet =
    location.pathname.startsWith('/driver') ||
    location.pathname.startsWith('/fleet');
  if (isDriverOrFleet) return null;

  if (!isOpenTrip(activeTrip) || !matchesRider(activeTrip, currentRider) ||
      isLocallyClosedTrip(activeTrip.id)) return null;

  // If on /ride and full ride UI is already open, do not duplicate/overlap unless minimized
  const isRidePage = location.pathname === '/ride' || location.pathname === '/rider';
  if (isRidePage && window.__UBER_RIDER_FULL_VIEW_ACTIVE__) {
    return null;
  }

  const destinationName =
    activeTrip.destination?.name ||
    activeTrip.dropoff?.name ||
    activeTrip.dropoff ||
    'Destination';

  const pickupName =
    activeTrip.source?.name ||
    activeTrip.pickup?.name ||
    activeTrip.pickup ||
    'Pickup Location';

  const driverName = activeTrip.driverName || activeTrip.driver?.name || 'Driver Partner';
  const progressPercent = Math.max(4, Math.min(100, activeTrip.routeProgress || (activeTrip.status === 'in_progress' ? 45 : 10)));
  const remainingMins = activeTrip.remainingMinutes !== undefined ? activeTrip.remainingMinutes : (activeTrip.eta || 10);
  const remainingKm = activeTrip.remainingDistanceKm !== undefined ? activeTrip.remainingDistanceKm : 6.2;

  // SVG Circular progress values
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (progressPercent / 100) * circumference;

  const handleOpenRide = (e) => {
    e.stopPropagation();
    window.dispatchEvent(new CustomEvent('uber_open_active_ride', { detail: activeTrip }));
    if (!isRidePage) {
      navigate('/ride');
    }
  };

  return (
    <aside
      aria-label="Ongoing trip status"
      onClick={handleOpenRide}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-50 group cursor-pointer animate-in slide-in-from-bottom-5 fade-in duration-300"
    >
      <div className="bg-neutral-950/95 backdrop-blur-xl border border-neutral-700/80 hover:border-emerald-500/70 text-white rounded-full p-2 pr-5 shadow-2xl hover:shadow-emerald-500/20 flex items-center space-x-3.5 transition-all duration-300 hover:scale-[1.03] active:scale-[0.98] ring-1 ring-white/10 hover:ring-emerald-500/40 max-w-[92vw] sm:max-w-md">
        {/* Left: Floating Circular Progress Ring with Status Icon */}
        <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
          <svg className="w-12 h-12 -rotate-90 transform" viewBox="0 0 44 44">
            <circle
              cx="22"
              cy="22"
              r={radius}
              stroke="#262626"
              strokeWidth="3.5"
              fill="transparent"
            />
            <circle
              cx="22"
              cy="22"
              r={radius}
              stroke={activeTrip.status === 'searching' || activeTrip.status === 'requested' ? '#3b82f6' : '#10b981'}
              strokeWidth="3.5"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              strokeLinecap="round"
              fill="transparent"
              className="transition-all duration-500 ease-out"
            />
          </svg>

          {/* Center Icon inside Progress Ring */}
          <div className="absolute inset-0 flex items-center justify-center">
            {activeTrip.status === 'searching' || activeTrip.status === 'requested' ? (
              <Radio className="w-5 h-5 text-blue-400 animate-pulse" />
            ) : activeTrip.status === 'arrived' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 animate-bounce" />
            ) : activeTrip.status === 'in_progress' ? (
              <Car className="w-5 h-5 text-emerald-400 group-hover:scale-110 transition duration-200" />
            ) : (
              <Navigation className="w-5 h-5 text-emerald-400" />
            )}
          </div>

          {/* Pulse ring indicator */}
          <span
            className={`absolute top-0 right-0 w-3 h-3 rounded-full ring-2 ring-neutral-950 animate-ping ${
              activeTrip.status === 'searching' || activeTrip.status === 'requested'
                ? 'bg-blue-400'
                : 'bg-emerald-400'
            }`}
          />
          <span
            className={`absolute top-0 right-0 w-3 h-3 rounded-full ring-2 ring-neutral-950 ${
              activeTrip.status === 'searching' || activeTrip.status === 'requested'
                ? 'bg-blue-500'
                : 'bg-emerald-500'
            }`}
          />
        </div>

        {/* Center: Live Ride Telemetry */}
        <div className="truncate min-w-0 pr-2">
          <div className="flex items-center space-x-2">
            <span
              className={`text-[10px] uppercase font-black tracking-wider flex items-center space-x-1 ${
                activeTrip.status === 'searching' || activeTrip.status === 'requested'
                  ? 'text-blue-400'
                  : 'text-emerald-400'
              }`}
            >
              <span>
                {activeTrip.status === 'searching' || activeTrip.status === 'requested'
                  ? 'Finding Driver'
                  : activeTrip.status === 'arrived'
                  ? 'Driver Arrived'
                  : activeTrip.status === 'in_progress'
                  ? 'On Trip'
                  : 'Driver En Route'}
              </span>
              <span>•</span>
              <span>
                {activeTrip.status === 'searching' || activeTrip.status === 'requested'
                  ? `PIN: ${activeTrip.pin || activeTrip.otp || '2907'}`
                  : `${progressPercent}%`}
              </span>
            </span>
          </div>

          <div className="text-xs font-extrabold text-white truncate max-w-[200px] sm:max-w-[240px]">
            {activeTrip.status === 'searching' || activeTrip.status === 'requested'
              ? `From ${pickupName}`
              : `Heading to ${destinationName}`}
          </div>

          <div className="text-[11px] text-neutral-400 truncate flex items-center space-x-1.5 font-medium">
            {activeTrip.status === 'searching' || activeTrip.status === 'requested' ? (
              <span>Broadcasting to nearby fleet drivers</span>
            ) : (
              <>
                <span>
                  {remainingMins} mins ({remainingKm} km)
                </span>
                <span>•</span>
                <span className="text-neutral-300 font-semibold truncate">{driverName}</span>
              </>
            )}
          </div>
        </div>

        {/* Right: Expand Button Pill */}
        <div className="shrink-0 flex items-center space-x-1 bg-white text-black text-xs font-black px-3 py-1.5 rounded-full group-hover:bg-emerald-400 group-hover:text-black transition shadow">
          <span>Open</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </div>
      </div>
    </aside>
  );
}

import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Car,
  Navigation,
  CheckCircle2,
  ChevronRight
} from 'lucide-react';
import { getActiveTrip, saveActiveTrip, addRideToHistory, getCurrentRider } from '../services/auth';
import { creditDriverTripEarnings } from '../services/api';

export default function FloatingOngoingRide() {
  const navigate = useNavigate();
  const location = useLocation();
  const currentRider = getCurrentRider();
  const [activeTrip, setActiveTrip] = useState(() => getActiveTrip(currentRider?.id));

  // Listen for real-time trip state updates
  useEffect(() => {
    const checkTrip = () => {
      const rider = getCurrentRider();
      setActiveTrip(getActiveTrip(rider?.id));
    };
    checkTrip();
    window.addEventListener('uber_trip_updated', checkTrip);
    return () => window.removeEventListener('uber_trip_updated', checkTrip);
  }, []);

  // Continuous background ride simulation when user is browsing other pages
  useEffect(() => {
    if (!activeTrip || activeTrip.status !== 'in_progress') return;

    const interval = setInterval(() => {
      const rider = getCurrentRider();
      const current = getActiveTrip(rider?.id);
      if (!current || current.status !== 'in_progress') return;

      const coords = current.routeCoordinates || [];
      const totalPoints = coords.length;
      if (totalPoints < 2) return;

      const curIdx = current.routeIndex || 0;
      const nextIdx = curIdx + 1;

      if (nextIdx < totalPoints) {
        const progress = Math.min(99, Math.round((nextIdx / (totalPoints - 1)) * 100));
        const fractionRemaining = Math.max(0, 1 - nextIdx / (totalPoints - 1));
        const totalDist = current.distanceKm || 12;
        const totalEta = current.eta || 18;
        const remDist = +(fractionRemaining * totalDist).toFixed(2);
        const remMin = Math.max(1, Math.round(fractionRemaining * totalEta));

        const updated = {
          ...current,
          routeIndex: nextIdx,
          routeProgress: progress,
          remainingDistanceKm: remDist,
          remainingMinutes: remMin,
          carPosition: { lat: coords[nextIdx][0], lng: coords[nextIdx][1] },
          lastUpdated: Date.now()
        };
        saveActiveTrip(updated, rider?.id, false);
        setActiveTrip(updated);
      } else {
        // Reached destination
        const completed = {
          ...current,
          status: 'completed',
          routeProgress: 100,
          remainingDistanceKm: 0,
          remainingMinutes: 0,
          completedAt: Date.now()
        };
        saveActiveTrip(null, rider?.id, false);
        addRideToHistory(completed);
        const targetDriverId = current.driverId || current.driver?.id;
        if (targetDriverId) {
          creditDriverTripEarnings(targetDriverId, current.fare).catch(() => {});
        }
        setActiveTrip(null);
      }
    }, 1200);

    return () => clearInterval(interval);
  }, [activeTrip?.id, activeTrip?.status]);

  // Don't render floating pill on driver / fleet portal pages, or on the full ride screen
  const isDriverOrFleet =
    location.pathname.startsWith('/driver') ||
    location.pathname.startsWith('/fleet');
  const isRidePage = location.pathname === '/ride' || location.pathname === '/rider';
  if (isDriverOrFleet || isRidePage) return null;

  // Strict Rider Isolation: only render if the active trip belongs to this logged in rider
  if (!currentRider || !activeTrip || activeTrip.riderId !== currentRider.id) {
    return null;
  }

  // Only render if there is an active ongoing trip
  if (
    !activeTrip ||
    (activeTrip.status !== 'in_progress' &&
      activeTrip.status !== 'arrived' &&
      activeTrip.status !== 'accepted')
  ) {
    return null;
  }

  const destinationName =
    activeTrip.destination?.name ||
    activeTrip.dropoff?.name ||
    activeTrip.dropoff ||
    'Destination';

  const driverName = activeTrip.driverName || activeTrip.driver?.name || 'Driver Partner';
  const progressPercent = Math.max(4, Math.min(100, activeTrip.routeProgress || 0));
  const remainingMins = activeTrip.remainingMinutes !== undefined ? activeTrip.remainingMinutes : 15;
  const remainingKm = activeTrip.remainingDistanceKm !== undefined ? activeTrip.remainingDistanceKm : 8.5;

  // SVG Circular progress values
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (progressPercent / 100) * circumference;

  const handleOpenRide = () => {
    navigate('/ride');
  };

  return (
    <aside
      aria-label="Ongoing trip status"
      onClick={handleOpenRide}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-50 group cursor-pointer animate-in slide-in-from-bottom-5 fade-in duration-300"
    >
      <div className="bg-neutral-950/95 backdrop-blur-xl border border-neutral-700/80 hover:border-emerald-500/70 text-white rounded-full p-2 pr-5 shadow-2xl hover:shadow-emerald-500/20 flex items-center space-x-3.5 transition-all duration-300 hover:scale-[1.03] active:scale-[0.98] ring-1 ring-white/10 hover:ring-emerald-500/40 max-w-[92vw] sm:max-w-md">
        {/* Left: Floating Circular Progress Ring with Car Icon */}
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
              stroke="#10b981"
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
            {activeTrip.status === 'in_progress' ? (
              <Car className="w-5 h-5 text-emerald-400 group-hover:scale-110 transition duration-200" />
            ) : activeTrip.status === 'arrived' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 animate-pulse" />
            ) : (
              <Navigation className="w-5 h-5 text-blue-400" />
            )}
          </div>

          {/* Pulse ring indicator */}
          <span className="absolute top-0 right-0 w-3 h-3 rounded-full bg-emerald-400 ring-2 ring-neutral-950 animate-ping" />
          <span className="absolute top-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-neutral-950" />
        </div>

        {/* Center: Live Ride Telemetry */}
        <div className="truncate min-w-0 pr-2">
          <div className="flex items-center space-x-2">
            <span className="text-[10px] uppercase font-black tracking-wider text-emerald-400 flex items-center space-x-1">
              <span>
                {activeTrip.status === 'in_progress'
                  ? 'On Trip'
                  : activeTrip.status === 'arrived'
                  ? 'Driver Arrived'
                  : 'Driver En Route'}
              </span>
              <span>•</span>
              <span>{progressPercent}%</span>
            </span>
          </div>

          <div className="text-xs font-extrabold text-white truncate max-w-[200px] sm:max-w-[240px]">
            Heading to {destinationName}
          </div>

          <div className="text-[11px] text-neutral-400 truncate flex items-center space-x-1.5 font-medium">
            <span>
              {remainingMins} mins ({remainingKm} km)
            </span>
            <span>•</span>
            <span className="text-neutral-300 font-semibold truncate">{driverName}</span>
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

import React, { useState, useEffect } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import RiderView from '../components/RiderView';
import { getCurrentRider, saveActiveTrip, getActiveTrip, addRideToHistory } from '../services/auth';
import { FLEET_DRIVERS, getDriverForTier, getDriversForTier } from '../constants/fleet';
import { getAuthToken, fetchRemoteActiveTrips } from '../services/api';

export default function RiderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [currentRider, setCurrentRider] = useState(getCurrentRider());

  const pickupQuery = searchParams.get('pickup') || '';
  const dropoffQuery = searchParams.get('dropoff') || '';

  const [token, setToken] = useState('mock_rider_token');
  const [sharedRide, setSharedRide] = useState(() => getActiveTrip(currentRider?.id));

  useEffect(() => {
    const handleAuth = () => {
      const r = getCurrentRider();
      setCurrentRider(r);
      setSharedRide(getActiveTrip(r?.id));
    };
    window.addEventListener('uber_auth_changed', handleAuth);
    return () => window.removeEventListener('uber_auth_changed', handleAuth);
  }, []);

  useEffect(() => {
    async function initToken() {
      if (currentRider?.id) {
        try {
          const res = await getAuthToken('rider', currentRider.id);
          if (res?.token) setToken(res.token);
        } catch (e) {
          // Fallback to dev mock token
        }
      }
    }
    initToken();
  }, [currentRider?.id]);

  useEffect(() => {
    let isMounted = true;
    const syncRemoteTrips = async () => {
      try {
        const remoteTrips = await fetchRemoteActiveTrips();
        if (!isMounted || !Array.isArray(remoteTrips)) return;

        const raw = localStorage.getItem('uber_active_trips_map');
        const map = raw ? JSON.parse(raw) : {};
        let changed = false;

        const remoteIds = new Set(remoteTrips.map((rt) => rt.id));
        remoteTrips.forEach((rt) => {
          if (rt?.id && JSON.stringify(map[rt.id]) !== JSON.stringify(rt)) {
            map[rt.id] = rt;
            changed = true;
          }
        });
        Object.keys(map).forEach((id) => {
          if (!remoteIds.has(id)) {
            delete map[id];
            changed = true;
          }
        });

        if (changed) {
          localStorage.setItem('uber_active_trips_map', JSON.stringify(map));
          window.dispatchEvent(new CustomEvent('uber_trip_updated'));
        }
      } catch (_) {}
    };

    syncRemoteTrips();
    const interval = setInterval(syncRemoteTrips, 2000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const handleTripUpdate = (e) => {
      if (!e.detail) {
        setSharedRide(getActiveTrip(currentRider?.id));
      } else if (e.detail.riderId === currentRider?.id) {
        setSharedRide(e.detail);
      }
    };
    window.addEventListener('uber_trip_updated', handleTripUpdate);
    return () => window.removeEventListener('uber_trip_updated', handleTripUpdate);
  }, [currentRider?.id]);

  const handleRideCreated = (ride) => {
    if (!currentRider) {
      const redirectUrl = window.location.pathname + window.location.search;
      navigate(`/login?redirect=${encodeURIComponent(redirectUrl)}`);
      return;
    }
    const compatible = getDriversForTier(ride.tier);
    const pin = ride.pin || ride.otp || Math.floor(1000 + Math.random() * 9000).toString();
    const enriched = {
      ...ride,
      pin,
      otp: pin,
      tier: ride.tier,
      routeCoordinates: ride.routeCoordinates || null,
      compatibleDriverIds: compatible.map((d) => d.id),
      driver: null,
      driverId: null,
      driverName: null,
      riderName: currentRider.name,
      riderId: currentRider.id,
      riderPhone: currentRider.phone,
      riderRating: currentRider.rating || '5.00 ★',
      status: 'searching'
    };
    setSharedRide(enriched);
    saveActiveTrip(enriched, currentRider.id);
  };

  const handleRideCompleted = (completedTrip) => {
    saveActiveTrip(null, currentRider?.id);
    setSharedRide(null);
    if (completedTrip) {
      addRideToHistory(completedTrip);
    }
  };

  const handleRideReset = () => {
    saveActiveTrip(null, currentRider?.id);
    setSharedRide(null);
  };

  return (
    <div className="h-screen w-screen bg-neutral-900 text-white font-sans flex flex-col overflow-hidden page-transition">
      {/* Top Uber Global Header */}
      <header className="h-14 bg-black border-b border-neutral-800 px-6 flex items-center justify-between z-30 shrink-0">
        <div className="flex items-center space-x-6">
          <Link to="/" className="text-2xl font-black tracking-tight text-white hover:opacity-90">
            Uber
          </Link>
          <span className="text-xs font-bold text-neutral-400 hidden sm:inline">
            Rider Application
          </span>
        </div>

        <div className="flex items-center space-x-4 text-xs font-semibold">
          <Link
            to={currentRider ? "/activity" : `/login?redirect=${encodeURIComponent('/activity')}`}
            className="text-neutral-300 hover:text-white transition"
          >
            Activity
          </Link>

          {currentRider ? (
            <Link
              to="/account"
              className="flex items-center space-x-2 bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-full hover:border-neutral-700 transition"
            >
              <div className="w-5 h-5 rounded-full bg-white text-black font-extrabold flex items-center justify-center text-[10px]">
                {currentRider.avatar || 'UB'}
              </div>
              <span className="text-neutral-200">{currentRider.name?.split(' ')[0]}</span>
            </Link>
          ) : (
            <Link
              to={`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`}
              className="px-3.5 py-1.5 bg-white text-black font-bold rounded-full hover:bg-neutral-200 transition"
            >
              Log in
            </Link>
          )}
        </div>
      </header>

      {/* Main Full-Height Rider View */}
      <main className="flex-1 relative overflow-hidden bg-white">
        <RiderView
          token={token}
          riderId={currentRider?.id || null}
          activeRider={currentRider}
          isAuthenticated={Boolean(currentRider)}
          rideState={sharedRide}
          onRideCreated={handleRideCreated}
          onRideCompleted={handleRideCompleted}
          onRideReset={handleRideReset}
          initialPickupName={pickupQuery}
          initialDropoffName={dropoffQuery}
        />
      </main>
    </div>
  );
}

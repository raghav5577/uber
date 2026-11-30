import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import RiderView from '../components/RiderView';
import { getCurrentRider, saveActiveTrip, getActiveTrip, addRideToHistory, isLocallyClosedTrip } from '../services/auth';
import { getAuthToken, fetchRemoteActiveTrips, fetchRemoteTrip } from '../services/api';
import { reconcileTripCall } from '../services/tripComms';
import { isOpenTrip, matchesRider } from '../services/tripState';

export default function RiderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [currentRider, setCurrentRider] = useState(getCurrentRider());

  const pickupQuery = searchParams.get('pickup') || '';
  const dropoffQuery = searchParams.get('dropoff') || '';

  const [token, setToken] = useState(null);
  const [sharedRide, setSharedRide] = useState(null);
  const currentRiderRef = useRef(currentRider);
  const sharedRideRef = useRef(sharedRide);
  currentRiderRef.current = currentRider;
  sharedRideRef.current = sharedRide;

  // Signal to FloatingOngoingRide whether the full ride card is actively open
  useEffect(() => {
    window.__UBER_RIDER_FULL_VIEW_ACTIVE__ = Boolean(
      sharedRide && ['searching', 'requested', 'accepted', 'arrived', 'in_progress'].includes(sharedRide.status)
    );
    return () => {
      window.__UBER_RIDER_FULL_VIEW_ACTIVE__ = false;
    };
  }, [sharedRide?.id, sharedRide?.status]);

  // Support opening active ride from FloatingOngoingRide round popup
  useEffect(() => {
    const handleOpenRide = (e) => {
      const trip = e.detail;
      if (isOpenTrip(trip) && !isLocallyClosedTrip(trip.id) && matchesRider(trip, currentRiderRef.current)) {
        sharedRideRef.current = trip;
        setSharedRide(trip);
      }
    };
    window.addEventListener('uber_open_active_ride', handleOpenRide);
    return () => window.removeEventListener('uber_open_active_ride', handleOpenRide);
  }, []);

  useEffect(() => {
    const handleAuth = () => {
      const r = getCurrentRider();
      currentRiderRef.current = r;
      setCurrentRider(r);
      sharedRideRef.current = null;
      setSharedRide(null);
    };
    window.addEventListener('uber_auth_changed', handleAuth);
    return () => window.removeEventListener('uber_auth_changed', handleAuth);
  }, []);

  useEffect(() => {
    const id = currentRider?.id;
    setToken(null);
    if (!id) return;
    let active = true;
    getAuthToken('rider', id).then((result) => {
      if (active && currentRiderRef.current?.id === id) setToken(result?.token);
    }).catch(() => {});
    return () => { active = false; };
  }, [currentRider?.id]);

  useEffect(() => {
    const rider = currentRider;
    if (!rider) return;
    let active = true;
    let pollId = 0;

    const syncRemoteTrip = async () => {
      const sequence = ++pollId;
      const displayed = sharedRideRef.current;
      const previous = displayed || getActiveTrip(rider.id);
      const trips = await fetchRemoteActiveTrips();
      const isCurrent = () => active && sequence === pollId && currentRiderRef.current?.id === rider.id;
      if (!trips || !isCurrent()) return;

      const current = sharedRideRef.current;
      if (current?.id !== displayed?.id) return;
      const remote = trips.find((trip) => matchesRider(trip, rider));
      if (previous?.id && previous.id !== remote?.id &&
          !['completed', 'no-driver-found'].includes(previous.status)) {
        const ended = await fetchRemoteTrip(previous.id);
        if (!isCurrent() || sharedRideRef.current?.id !== displayed?.id) return;
        if (ended && ['completed', 'cancelled', 'no-driver-found'].includes(ended.status)) {
          saveActiveTrip(ended);
          reconcileTripCall(ended);
          if (ended.status === 'completed') addRideToHistory(ended);
          if (!remote && ended.status !== 'cancelled') {
            sharedRideRef.current = ended;
            setSharedRide(ended);
            return;
          }
        } else if (!remote && ended !== null) {
          return;
        }
        if (!remote) {
          saveActiveTrip(null, previous.id);
          sharedRideRef.current = null;
          setSharedRide(null);
        }
      }
      if (remote) {
        const cached = saveActiveTrip(remote);
        if (!cached) return;
        sharedRideRef.current = cached;
        setSharedRide(cached);
        reconcileTripCall(cached);
      }
    };

    syncRemoteTrip();
    const interval = setInterval(syncRemoteTrip, 1000);
    window.addEventListener('uber_refresh_trips', syncRemoteTrip);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('uber_refresh_trips', syncRemoteTrip);
    };
  }, [currentRider]);

  const handleRideCreated = (ride) => {
    if (!matchesRider(ride, currentRiderRef.current)) return;
    sharedRideRef.current = ride;
    setSharedRide(ride);
  };

  const handleRideCompleted = (trip) => {
    if (!matchesRider(trip, currentRiderRef.current) || sharedRideRef.current?.id !== trip.id) return;
    reconcileTripCall(trip);
    sharedRideRef.current = trip;
    setSharedRide(trip);
  };

  const handleRideReset = (tripId) => {
    if (sharedRideRef.current?.id !== tripId) return;
    sharedRideRef.current = null;
    setSharedRide(null);
  };

  return (
    <div className="h-dvh-screen min-h-[100dvh] w-full bg-black text-white font-sans flex flex-col overflow-hidden page-transition">
      {/* Top Uber Global Header */}
      <header className="h-12 sm:h-14 bg-black border-b border-neutral-800 px-3.5 sm:px-6 flex items-center justify-between gap-2 z-30 shrink-0">
        <div className="flex items-center space-x-3 sm:space-x-6 min-w-0">
          <Link to="/" className="text-xl sm:text-2xl font-black tracking-tight text-white hover:opacity-90 shrink-0">
            Uber
          </Link>
          <span className="text-xs font-bold text-neutral-400 hidden sm:inline whitespace-nowrap">
            Rider Application
          </span>
        </div>

        <div className="flex items-center space-x-2.5 sm:space-x-4 text-xs font-semibold shrink-0">
          <Link
            to={currentRider ? "/activity" : `/login?redirect=${encodeURIComponent('/activity')}`}
            className="text-neutral-300 hover:text-white transition whitespace-nowrap px-2 py-1.5 rounded-full hover:bg-neutral-900"
          >
            Activity
          </Link>

          {currentRider ? (
            <Link
              to="/account"
              className="flex items-center space-x-1.5 sm:space-x-2 bg-neutral-900 border border-neutral-800 pl-1.5 pr-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full hover:border-neutral-700 transition whitespace-nowrap shrink-0 max-w-[140px] sm:max-w-[200px]"
            >
              <div className="w-5 h-5 rounded-full bg-white text-black font-extrabold flex items-center justify-center text-[10px] shrink-0">
                {currentRider.avatar || 'UB'}
              </div>
              <span className="text-neutral-200 truncate whitespace-nowrap">
                {currentRider.name?.split(' ')[0]}
              </span>
            </Link>
          ) : (
            <Link
              to={`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`}
              className="px-3 sm:px-3.5 py-1.5 bg-white text-black font-bold rounded-full hover:bg-neutral-200 transition whitespace-nowrap shrink-0"
            >
              Log in
            </Link>
          )}
        </div>
      </header>

      {/* Main Full-Height Rider View */}
      <main className="flex-1 min-h-0 relative overflow-hidden bg-black">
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

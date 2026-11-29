import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import RiderView from '../components/RiderView';
import { getCurrentRider, saveActiveTrip, getActiveTrip, addRideToHistory } from '../services/auth';
import { FLEET_DRIVERS, getDriversForTier } from '../constants/fleet';
import { getAuthToken, fetchRemoteActiveTrips } from '../services/api';
import { isCallForEntity } from '../services/tripComms';

export default function RiderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [currentRider, setCurrentRider] = useState(getCurrentRider());

  const pickupQuery = searchParams.get('pickup') || '';
  const dropoffQuery = searchParams.get('dropoff') || '';

  const [token, setToken] = useState('mock_rider_token');
  const [sharedRide, setSharedRide] = useState(() => getActiveTrip(currentRider?.id));
  const currentRiderRef = useRef(currentRider);
  const sharedRideRef = useRef(sharedRide);
  const dismissedTripIdsRef = useRef(new Set());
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
      const trip = e.detail || getActiveTrip(currentRiderRef.current?.id);
      if (trip) {
        setSharedRide(trip);
      }
    };
    window.addEventListener('uber_open_active_ride', handleOpenRide);
    return () => window.removeEventListener('uber_open_active_ride', handleOpenRide);
  }, []);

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
    const STATUS_RANK = {
      searching: 1,
      requested: 1,
      accepted: 2,
      arrived: 3,
      in_progress: 4,
      completed: 5,
      cancelled: 5,
      'no-driver-found': 5
    };

    const resolveRemoteDriver = (rt, existingDriver = null) => {
      if (!rt?.driverId && !rt?.driverName) return null;
      const fleetMatch = rt.driverId ? FLEET_DRIVERS.find((d) => d.id === rt.driverId) : null;
      return {
        ...(fleetMatch || {}),
        ...(existingDriver || {}),
        id: rt.driverId || fleetMatch?.id || 'driver_assigned',
        name: rt.driverName || existingDriver?.name || fleetMatch?.name || 'Driver Partner',
        vehicle: rt.vehicle || existingDriver?.vehicle || fleetMatch?.vehicle || 'Uber Vehicle',
        plate: rt.plate || existingDriver?.plate || fleetMatch?.plate || 'DL 01 UP 0000',
        phone: rt.phone || existingDriver?.phone || fleetMatch?.phone || '+91 98765 43210',
        rating: rt.rating || existingDriver?.rating || fleetMatch?.rating || '4.9',
        trips: rt.driverTrips || existingDriver?.trips || fleetMatch?.trips || 1200,
        vehicleType:
          rt.vehicleType ||
          existingDriver?.vehicleType ||
          fleetMatch?.vehicleType ||
          (rt.tier === 'uber_auto' ? 'auto' : rt.tier === 'bike_saver' ? 'moto' : 'car')
      };
    };

    const syncRemoteTrips = async () => {
      try {
        const remoteTrips = await fetchRemoteActiveTrips();
        if (!isMounted || !Array.isArray(remoteTrips) || fetchRemoteActiveTrips.lastOk === false) return;

        const raw = localStorage.getItem('uber_active_trips_map');
        const map = raw ? JSON.parse(raw) : {};
        let changed = false;

        const rider = currentRiderRef.current || getCurrentRider();
        if (!rider) return;

        const cleanPhone = (p) => (p || '').replace(/\D/g, '').slice(-10);
        // Build a set of trip IDs that belong to this rider locally, to allow cross-device riderId matching
        const localRiderTripIds = new Set(
          Object.values(map)
            .filter((t) => t && (t.riderId === rider.id || (rider.email && t.riderEmail && t.riderEmail.toLowerCase() === rider.email.toLowerCase()) || (rider.phone && t.riderPhone && cleanPhone(t.riderPhone) === cleanPhone(rider.phone))))
            .map((t) => t.id)
            .filter(Boolean)
        );

        const matchesCurrentRider = (t) => {
          if (!t) return false;
          // Primary: riderId matches directly
          if (rider.id && t.riderId === rider.id) return true;
          // Secondary: trip ID is known to belong to this rider (cross-device riderId mismatch guard)
          if (t.id && localRiderTripIds.has(t.id)) return true;
          // Tertiary: email match (most reliable cross-device identifier)
          if (rider.email && t.riderEmail && t.riderEmail.toLowerCase() === rider.email.toLowerCase()) return true;
          // Quaternary: phone match
          if (rider.phone && t.riderPhone && cleanPhone(t.riderPhone) && cleanPhone(t.riderPhone) === cleanPhone(rider.phone)) return true;
          return false;
        };

        const activeRemoteTrips = remoteTrips.filter(
          (rt) => rt?.id && !['completed', 'cancelled', 'no-driver-found'].includes(rt.status)
        );
        const remoteIds = new Set(activeRemoteTrips.map((rt) => rt.id));

        // Detect remote state for this rider across devices
        const activeRemoteForRider = activeRemoteTrips.find(matchesCurrentRider);
        const completedRemoteForRider = remoteTrips.find(
          (rt) => matchesCurrentRider(rt) && rt.status === 'completed'
        );

        if (!activeRemoteForRider && !completedRemoteForRider) {
          // Trip was completed and finished/reset on another device: cleanly return to Welcome screen
          let clearedAny = false;
          Object.keys(map).forEach((k) => {
            if (matchesCurrentRider(map[k])) {
              delete map[k];
              clearedAny = true;
            }
          });
          if (clearedAny) {
            localStorage.setItem('uber_active_trips_map', JSON.stringify(map));
          }
          if (sharedRideRef.current) {
            setSharedRide(null);
            // Only dispatch reset if the current ride is NOT already completed (receipt modal may be open)
            if (sharedRideRef.current?.status !== 'completed') {
              window.dispatchEvent(new CustomEvent('uber_ride_reset', { detail: { riderId: rider.id } }));
            }
          }
        } else if (completedRemoteForRider) {
          if (!dismissedTripIdsRef.current.has(completedRemoteForRider.id)) {
            if (map[completedRemoteForRider.id]) {
              delete map[completedRemoteForRider.id];
              localStorage.setItem('uber_active_trips_map', JSON.stringify(map));
            }
            if (sharedRideRef.current?.status !== 'completed') {
              window.dispatchEvent(new CustomEvent('uber_ride_completed', { detail: completedRemoteForRider }));
            }
          }
        }

        remoteTrips.forEach((rt) => {
          if (!rt?.id || dismissedTripIdsRef.current.has(rt.id)) return;

          if (['completed', 'cancelled', 'no-driver-found'].includes(rt.status)) {
            if (map[rt.id]) {
              delete map[rt.id];
              changed = true;
            }
            const curShared = sharedRideRef.current;
            if (curShared && curShared.id === rt.id && curShared.status !== rt.status) {
              if (rt.status === 'cancelled') {
                setSharedRide(null);
              } else if (rt.status === 'completed') {
                window.dispatchEvent(new CustomEvent('uber_ride_completed', { detail: rt }));
              }
            }
            return;
          }

          const existing = map[rt.id];
          if (
            existing &&
            (STATUS_RANK[existing.status] || 0) > (STATUS_RANK[rt.status] || 0) &&
            Date.now() - (existing.localSavedAt || existing.acceptedAt || 0) < 15000
          ) {
            return;
          }

          const resolvedDriver = resolveRemoteDriver(rt, existing?.driver);
          const merged = {
            ...(existing || {}),
            ...rt,
            declinedDriverIds: existing?.declinedDriverIds || rt.declinedDriverIds || [],
            routeCoordinates:
              (Array.isArray(rt.routeCoordinates) && rt.routeCoordinates.length > 0
                ? rt.routeCoordinates
                : existing?.routeCoordinates) || null,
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
              : {})
          };

          const hasChanged =
            !existing ||
            existing.status !== merged.status ||
            existing.driverId !== merged.driverId ||
            existing.driverName !== merged.driverName ||
            Number(existing.fare) !== Number(merged.fare) ||
            existing.otp !== merged.otp ||
            existing.pin !== merged.pin;

          if (hasChanged) {
            map[rt.id] = merged;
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
        }

        // getActiveTrip uses riderId equality, which may fail when remote trip was saved from
        // another device with a different riderId string (e.g. rider_raghav vs rider_user).
        // Fall back to scanning the map directly with the broader matchesCurrentRider predicate.
        let updatedForRider = getActiveTrip(rider.id);
        if (!updatedForRider) {
          const mapValues = Object.values(map);
          updatedForRider = mapValues.find((t) =>
            t &&
            !['completed', 'cancelled', 'no-driver-found'].includes(t.status) &&
            !dismissedTripIdsRef.current.has(t.id) &&
            matchesCurrentRider(t)
          ) || null;
        }
        if (updatedForRider && !dismissedTripIdsRef.current.has(updatedForRider.id)) {
          if (!sharedRideRef.current || sharedRideRef.current.id !== updatedForRider.id || sharedRideRef.current.status !== updatedForRider.status) {
            setSharedRide(updatedForRider);
          }
          // Cross-Device Voice Call Synchronization
          const myRiderId = rider.id;
          if (updatedForRider.callState) {
            if (isCallForEntity(updatedForRider.callState, { myId: myRiderId, myRole: 'rider', currentRideId: updatedForRider.id })) {
              const rawCall = localStorage.getItem('uber_active_call_state');
              const localCall = rawCall ? JSON.parse(rawCall) : null;
              if (!localCall || localCall.status !== updatedForRider.callState.status || localCall.startedAt !== updatedForRider.callState.startedAt) {
                localStorage.setItem('uber_active_call_state', JSON.stringify(updatedForRider.callState));
                window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: updatedForRider.callState }));
              }
            }
          } else {
            const rawCall = localStorage.getItem('uber_active_call_state');
            const localCall = rawCall ? JSON.parse(rawCall) : null;
            if (localCall && (localCall.status === 'ringing' || localCall.status === 'connected') && localCall.rideId === updatedForRider.id) {
              localStorage.removeItem('uber_active_call_state');
              window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { status: 'ended', rideId: updatedForRider.id } }));
            }
          }
        } else {
          setSharedRide(null);
        }

        if (changed) {
          window.dispatchEvent(new CustomEvent('uber_trip_updated', { detail: updatedForRider || null }));
        }
      } catch (_) {}
    };

    syncRemoteTrips();
    const interval = setInterval(syncRemoteTrips, 1000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const handleTripUpdate = (e) => {
      const detail = e.detail;
      const r = currentRiderRef.current || getCurrentRider();
      if (!detail) {
        const cur = getActiveTrip(r?.id);
        if (cur || !['completed', 'no-driver-found'].includes(sharedRideRef.current?.status)) {
          setSharedRide(cur);
        }
      } else {
        const matches =
          detail.riderId === r?.id ||
          (r?.email && detail.riderEmail && detail.riderEmail.toLowerCase() === r.email.toLowerCase()) ||
          (r?.phone && detail.riderPhone && detail.riderPhone.replace(/\D/g, '') === r.phone.replace(/\D/g, ''));
        if (matches) {
          setSharedRide(detail);
        }
      }
    };
    window.addEventListener('uber_trip_updated', handleTripUpdate);
    return () => window.removeEventListener('uber_trip_updated', handleTripUpdate);
  }, []);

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
    saveActiveTrip(enriched, currentRider.id, false);
  };

  const handleRideCompleted = (completedTrip) => {
    if (completedTrip?.riderId && currentRider?.id && completedTrip.riderId !== currentRider.id) {
      return;
    }
    saveActiveTrip(null, currentRider?.id, false);
    setSharedRide((prev) =>
      prev
        ? { ...prev, ...(completedTrip || {}), status: 'completed' }
        : completedTrip
        ? { ...completedTrip, status: 'completed' }
        : null
    );
    if (completedTrip) {
      addRideToHistory(completedTrip);
    }
  };

  const handleRideReset = () => {
    if (sharedRideRef.current?.id) {
      dismissedTripIdsRef.current.add(sharedRideRef.current.id);
      deleteRemoteActiveTrip(sharedRideRef.current.id).catch(() => {});
    }
    saveActiveTrip(null, currentRider?.id, true);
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

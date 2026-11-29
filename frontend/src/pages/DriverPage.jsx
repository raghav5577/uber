import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import {
  Car,
  Navigation,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Radio,
  Power,
  ChevronDown,
  User,
  Phone,
  MessageSquare,
  AlertCircle,
  TrendingUp,
  Award,
  Layers,
  ArrowRight,
  LogOut,
  Star,
  CreditCard,
  Check
} from 'lucide-react';
import { FLEET_DRIVERS, getDriverById, getDriversForTier } from '../constants/fleet';
import {
  getDriverPartnerAuth,
  setActiveFleetDriver,
  logoutDriverPartner,
  getActiveTrip,
  getAllActiveTrips,
  saveActiveTrip,
  addRideToHistory,
  getDriverCompletedEarnings,
  creditDriverEarnings
} from '../services/auth';
import {
  getAuthToken,
  createRideWebSocket,
  fetchDbFleetDrivers,
  updateDbDriver,
  creditDriverTripEarnings,
  fetchRemoteActiveTrips,
  updateRemoteActiveTrip,
  syncRemoteActiveTrip
} from '../services/api';
import { playOfferAlertChime } from '../services/sound';
import ActiveCallModal from '../components/ActiveCallModal';
import ActiveChatModal from '../components/ActiveChatModal';
import {
  registerCommsWebSocket,
  initiateVoiceCall,
  getActiveCallState,
  isCallForEntity
} from '../services/tripComms';

export default function DriverPage() {
  const navigate = useNavigate();
  const [partnerAuth, setPartnerAuth] = useState(getDriverPartnerAuth());

  // Real-time voice call & chat state
  const [callState, setCallState] = useState(() => getActiveCallState());
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    const handleCallState = (e) => {
      const call = e.detail;
      if (!call || call.status === 'ended') {
        setCallState(null);
        return;
      }
      const myDriverId = selectedDriverIdRef.current;
      const myRideId = activeTripRef.current?.id;
      if (isCallForEntity(call, { myId: myDriverId, myRole: 'driver', currentRideId: myRideId })) {
        setCallState(call);
      } else {
        setCallState(null);
      }
    };
    window.addEventListener('uber_call_state_changed', handleCallState);
    return () => window.removeEventListener('uber_call_state_changed', handleCallState);
  }, []);

  // Strict RBAC: redirect to Driver Login if not authenticated
  useEffect(() => {
    if (!partnerAuth.isLoggedIn) {
      navigate('/driver/login');
    }
  }, [partnerAuth.isLoggedIn, navigate]);

  useEffect(() => {
    const handleAuth = () => setPartnerAuth(getDriverPartnerAuth());
    window.addEventListener('uber_driver_changed', handleAuth);
    return () => window.removeEventListener('uber_driver_changed', handleAuth);
  }, []);

  // Helper to merge database driver stats with completed ride earnings from storage
  const applyEarningsOverrides = (list) => {
    return list.map((d) => {
      const { addedEarnings, addedTrips } = getDriverCompletedEarnings(d.id);
      if (!addedEarnings && !addedTrips) return d;
      const baseEarn = parseFloat(String(d.todayEarnings || '0').replace(/[^0-9.]/g, '')) || 0;
      const baseTrips = parseInt(d.todayTrips || 0, 10) || 0;
      const baseLifetime = parseInt(d.trips || 0, 10) || 0;
      return {
        ...d,
        todayEarnings: (baseEarn + addedEarnings).toFixed(2),
        todayTrips: baseTrips + addedTrips,
        trips: baseLifetime + addedTrips
      };
    });
  };

  const [fleetList, setFleetList] = useState(() => applyEarningsOverrides(FLEET_DRIVERS));

  // Individual Online Status map: { [driverId]: boolean }
  const [driverOnlineMap, setDriverOnlineMap] = useState(() => {
    const map = {};
    FLEET_DRIVERS.forEach((d) => {
      map[d.id] = d.status !== 'offline';
    });
    return map;
  });

  useEffect(() => {
    let active = true;
    fetchDbFleetDrivers().then((drivers) => {
      if (active && Array.isArray(drivers) && drivers.length > 0) {
        setFleetList(applyEarningsOverrides(drivers));
        const map = {};
        drivers.forEach((d) => {
          map[d.id] = d.status !== 'offline';
        });
        setDriverOnlineMap((prev) => ({ ...map, ...prev }));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Listen for real-time driver trip earnings credits
  useEffect(() => {
    const handleEarningsUpdate = (e) => {
      const { driverId, fare } = e.detail || {};
      if (!driverId) return;
      setFleetList((prev) =>
        prev.map((d) => {
          if (d.id === driverId) {
            const currentEarn = parseFloat(String(d.todayEarnings || '0').replace(/[^0-9.]/g, '')) || 0;
            const currentTrips = parseInt(d.todayTrips || 0, 10) || 0;
            const currentLifetime = parseInt(d.trips || 0, 10) || 0;
            return {
              ...d,
              todayEarnings: (currentEarn + fare).toFixed(2),
              todayTrips: currentTrips + 1,
              trips: currentLifetime + 1
            };
          }
          return d;
        })
      );
    };
    window.addEventListener('uber_driver_earnings_updated', handleEarningsUpdate);
    return () => window.removeEventListener('uber_driver_earnings_updated', handleEarningsUpdate);
  }, []);

  const [selectedDriverId, setSelectedDriverId] = useState(
    partnerAuth.activeDriverId || FLEET_DRIVERS[0].id
  );

  // Keep selectedDriverId synchronized with partnerAuth if it changes
  useEffect(() => {
    if (partnerAuth.activeDriverId && partnerAuth.activeDriverId !== selectedDriverId) {
      setSelectedDriverId(partnerAuth.activeDriverId);
    }
  }, [partnerAuth.activeDriverId]);

  const activeDriver = useMemo(() => {
    return (
      fleetList.find((d) => d.id === selectedDriverId) ||
      getDriverById(selectedDriverId) ||
      FLEET_DRIVERS[0]
    );
  }, [fleetList, selectedDriverId]);

  const isCurrentDriverOnline = driverOnlineMap[selectedDriverId] !== false;

  const handleToggleCurrentDriverOnline = () => {
    const nextStatus = !isCurrentDriverOnline;
    setDriverOnlineMap((prev) => ({
      ...prev,
      [selectedDriverId]: nextStatus
    }));

    // Update in database (PostgreSQL / Supabase)
    updateDbDriver(selectedDriverId, { status: nextStatus ? 'available' : 'offline' });

    // Update local state list
    setFleetList((prev) =>
      prev.map((d) =>
        d.id === selectedDriverId
          ? { ...d, status: nextStatus ? 'available' : 'offline' }
          : d
      )
    );
  };
  const [incomingOffer, setIncomingOffer] = useState(null);
  const [activeTrip, setActiveTrip] = useState(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [tripStep, setTripStep] = useState('idle'); // 'idle' | 'arriving' | 'otp' | 'on_trip' | 'completed'
  const [showDriverCollectModal, setShowDriverCollectModal] = useState(false);
  const [driverCollected, setDriverCollected] = useState(false);
  const [riderRating, setRiderRating] = useState(5);
  const [completedTripData, setCompletedTripData] = useState(null);
  const wsRef = useRef(null);
  const lastTripIdRef = useRef(null);
  const selectedDriverIdRef = useRef(selectedDriverId);
  const activeTripRef = useRef(activeTrip);
  const driverOnlineMapRef = useRef(driverOnlineMap);
  const partnerAuthRef = useRef(partnerAuth);
  const showDriverCollectModalRef = useRef(showDriverCollectModal);
  const lastLocalMutationTsRef = useRef(0);
  const alertedOfferIdsRef = useRef(new Set());

  selectedDriverIdRef.current = selectedDriverId;
  activeTripRef.current = activeTrip;
  driverOnlineMapRef.current = driverOnlineMap;
  partnerAuthRef.current = partnerAuth;
  showDriverCollectModalRef.current = showDriverCollectModal;

  // Always reset PIN input when trip changes or when arriving at OTP verification step
  useEffect(() => {
    if (activeTrip?.id !== lastTripIdRef.current) {
      lastTripIdRef.current = activeTrip?.id || null;
      setPinInput('');
      setPinError('');
    }
  }, [activeTrip?.id]);

  useEffect(() => {
    if (tripStep === 'otp' || tripStep === 'idle' || tripStep === 'completed') {
      setPinInput('');
      setPinError('');
    }
  }, [tripStep]);

  // Initialize Driver WebSocket connection
  useEffect(() => {
    let active = true;
    async function initDriverSocket() {
      try {
        const res = await getAuthToken('driver', selectedDriverId);
        if (!active || !res?.token) return;

        if (wsRef.current) {
          try { wsRef.current.close(); } catch (_) {}
        }

        const ws = createRideWebSocket(res.token, (msg) => {
          console.log('[DriverPage WS]', msg);
          if (msg.type === 'INCOMING_CALL') {
            window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { ...msg, status: 'ringing' } }));
          } else if (msg.type === 'CALL_CONNECTED') {
            window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { ...msg, status: 'connected' } }));
          } else if (msg.type === 'CALL_ENDED') {
            window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { status: 'ended' } }));
          } else if (msg.type === 'CHAT_MESSAGE') {
            window.dispatchEvent(new CustomEvent('uber_chat_message', { detail: msg }));
          }
        });
        wsRef.current = ws;
        registerCommsWebSocket(ws);
      } catch (err) {
        console.warn('[DriverPage WS] init error:', err);
      }
    }

    initDriverSocket();

    return () => {
      active = false;
      if (wsRef.current) {
        try { wsRef.current.close(); } catch (_) {}
      }
    };
  }, [selectedDriverId]);

  // Poll remote active trips from database across devices every 1000ms (Mobile Phone <-> Laptop)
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

    const syncRemoteTrips = async () => {
      const fetchStartTs = Date.now();
      try {
        const remoteTrips = await fetchRemoteActiveTrips();
        if (!isMounted || !Array.isArray(remoteTrips) || fetchRemoteActiveTrips.lastOk === false) return;
        if (lastLocalMutationTsRef.current > fetchStartTs) return;

        const raw = localStorage.getItem('uber_active_trips_map');
        const map = raw ? JSON.parse(raw) : {};
        let changed = false;

        const activeRemoteTrips = remoteTrips.filter(
          (rt) => rt?.id && !['completed', 'cancelled', 'no-driver-found'].includes(rt.status)
        );
        const remoteIds = new Set(activeRemoteTrips.map((rt) => rt.id));

        remoteTrips.forEach((rt) => {
          if (!rt?.id) return;
          if (['completed', 'cancelled', 'no-driver-found'].includes(rt.status)) {
            if (rt.status === 'completed') {
              const currentActive = activeTripRef.current;
              if (
                currentActive &&
                (currentActive.id === rt.id || currentActive.driverId === rt.driverId) &&
                currentActive.status !== 'completed' &&
                !showDriverCollectModalRef.current
              ) {
                const completedTrip = {
                  ...currentActive,
                  ...rt,
                  status: 'completed',
                  completedAt: rt.completedAt || Date.now()
                };
                lastLocalMutationTsRef.current = Date.now();
                setActiveTrip(null);
                activeTripRef.current = null;
                setCompletedTripData(completedTrip);
                setTripStep('idle');
                setShowDriverCollectModal(true);
                setDriverCollected(false);
                setRiderRating(5);
                playOfferAlertChime();
                addRideToHistory(completedTrip);
                creditDriverTripEarnings(selectedDriverIdRef.current, completedTrip.fare);
              }
            }
            if (map[rt.id]) {
              delete map[rt.id];
              changed = true;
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

          const resolvedDriver = rt.driverId
            ? {
                ...(getDriverById(rt.driverId) || {}),
                ...(existing?.driver || {}),
                id: rt.driverId,
                name: rt.driverName || existing?.driver?.name || getDriverById(rt.driverId)?.name,
                vehicle: rt.vehicle || existing?.driver?.vehicle || getDriverById(rt.driverId)?.vehicle,
                plate: rt.plate || existing?.driver?.plate || getDriverById(rt.driverId)?.plate,
                phone: rt.phone || existing?.driver?.phone || getDriverById(rt.driverId)?.phone,
                rating: rt.rating || existing?.driver?.rating || getDriverById(rt.driverId)?.rating
              }
            : null;

          const merged = {
            ...(existing || {}),
            ...rt,
            declinedDriverIds: existing?.declinedDriverIds || rt.declinedDriverIds || [],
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
            const ageMs = Date.now() - (map[id]?.localSavedAt || 0);
            if (ageMs > 8000) {
              delete map[id];
              changed = true;
            }
          }
        });

        if (changed) {
          localStorage.setItem('uber_active_trips_map', JSON.stringify(map));
          window.dispatchEvent(new CustomEvent('uber_trip_updated'));
        }

        // Check if an active trip on driver side was completed remotely by the rider
        const currentActive = activeTripRef.current;
        if (
          currentActive &&
          ['accepted', 'arrived', 'in_progress'].includes(currentActive.status) &&
          !showDriverCollectModalRef.current &&
          !remoteIds.has(currentActive.id) &&
          Date.now() - (currentActive.localSavedAt || currentActive.acceptedAt || 0) > 3000
        ) {
          const completedTrip = {
            ...currentActive,
            status: 'completed',
            completedAt: Date.now()
          };
          lastLocalMutationTsRef.current = Date.now();
          setActiveTrip(null);
          activeTripRef.current = null;
          setCompletedTripData(completedTrip);
          setTripStep('idle');
          setShowDriverCollectModal(true);
          setDriverCollected(false);
          setRiderRating(5);
          playOfferAlertChime();
          addRideToHistory(completedTrip);
          creditDriverTripEarnings(selectedDriverIdRef.current, completedTrip.fare);
        }

        // Immediately surface any unassigned searching/requested offer and play alert chime
        const isDriverFree = !activeTripRef.current || ['completed', 'cancelled', 'no-driver-found'].includes(activeTripRef.current.status);
        if (isDriverFree && !showDriverCollectModalRef.current) {
          const unassigned = activeRemoteTrips.find(
            (t) => (t.status === 'searching' || t.status === 'requested') && !t.driverId
          );
          if (unassigned) {
            const enrichedOffer = map[unassigned.id] || unassigned;
            let curDriverId = selectedDriverIdRef.current;
            const compatibleDrivers = getDriversForTier(enrichedOffer.tier);
            const isDriverEligible = compatibleDrivers.some((d) => d.id === curDriverId);
            const isDeclined =
              Array.isArray(enrichedOffer.declinedDriverIds) &&
              enrichedOffer.declinedDriverIds.includes(curDriverId);

            if (!isDeclined) {
              if (!isDriverEligible && !partnerAuthRef.current?.isSingleDriver && compatibleDrivers.length > 0) {
                curDriverId = compatibleDrivers[0].id;
                setSelectedDriverId(curDriverId);
                setActiveFleetDriver(curDriverId);
              }
              if (compatibleDrivers.length === 0 || compatibleDrivers.some((d) => d.id === curDriverId) || !partnerAuthRef.current?.isSingleDriver) {
                setIncomingOffer(enrichedOffer);
                if (
                  !alertedOfferIdsRef.current.has(enrichedOffer.id) &&
                  driverOnlineMapRef.current[curDriverId] !== false
                ) {
                  alertedOfferIdsRef.current.add(enrichedOffer.id);
                  playOfferAlertChime();
                }
              }
            }
          }
        }

        // Cross-Device Voice Call Synchronization for Driver
        const myDriverId = selectedDriverIdRef.current;
        const activeDriverTrip = activeTripRef.current || (myDriverId ? activeRemoteTrips.find((t) => t.driverId === myDriverId) : null);
        if (activeDriverTrip?.callState) {
          if (isCallForEntity(activeDriverTrip.callState, { myId: myDriverId, myRole: 'driver', currentRideId: activeDriverTrip.id })) {
            const rawCall = localStorage.getItem('uber_active_call_state');
            const localCall = rawCall ? JSON.parse(rawCall) : null;
            if (!localCall || localCall.status !== activeDriverTrip.callState.status || localCall.startedAt !== activeDriverTrip.callState.startedAt) {
              localStorage.setItem('uber_active_call_state', JSON.stringify(activeDriverTrip.callState));
              window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: activeDriverTrip.callState }));
            }
          }
        } else {
          const rawCall = localStorage.getItem('uber_active_call_state');
          const localCall = rawCall ? JSON.parse(rawCall) : null;
          if (localCall && (localCall.status === 'ringing' || localCall.status === 'connected') && (!activeDriverTrip || localCall.rideId === activeDriverTrip.id)) {
            localStorage.removeItem('uber_active_call_state');
            window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: { status: 'ended' } }));
          }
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

  // Sync active trip from storage/events with fleet driver dispatch
  useEffect(() => {
    const checkTrip = () => {
      if (showDriverCollectModalRef.current) return;

      // 1. Check if this specific driver is assigned to a trip
      const myTrip = getActiveTrip(selectedDriverId);

      if (myTrip && ['accepted', 'arrived', 'in_progress'].includes(myTrip.status)) {
        setActiveTrip(myTrip);
        setIncomingOffer(null);
        if (myTrip.status === 'accepted') setTripStep('arriving');
        else if (myTrip.status === 'arrived') setTripStep('otp');
        else if (myTrip.status === 'in_progress') setTripStep('on_trip');
        return;
      }

      setActiveTrip(null);

      // 2. Check if there is an unassigned incoming broadcast offer
      const all = getAllActiveTrips();
      const searching = all.find(
        (t) => (t.status === 'searching' || t.status === 'requested') && !t.driverId
      );

      if (searching) {
        const compatibleDrivers = getDriversForTier(searching.tier);
        const isDriverEligible = compatibleDrivers.some((d) => d.id === selectedDriverId);
        const isDeclined =
          Array.isArray(searching.declinedDriverIds) &&
          searching.declinedDriverIds.includes(selectedDriverId);

        if (!isDeclined) {
          let targetDriverId = selectedDriverId;
          if (!isDriverEligible && !partnerAuthRef.current?.isSingleDriver && compatibleDrivers.length > 0) {
            targetDriverId = compatibleDrivers[0].id;
            setSelectedDriverId(targetDriverId);
            setActiveFleetDriver(targetDriverId);
          }
          if (compatibleDrivers.some((d) => d.id === targetDriverId)) {
            setIncomingOffer(searching);
            if (
              !alertedOfferIdsRef.current.has(searching.id) &&
              driverOnlineMapRef.current[targetDriverId] !== false
            ) {
              alertedOfferIdsRef.current.add(searching.id);
              playOfferAlertChime();
            }
          } else {
            setIncomingOffer(null);
          }
        } else {
          setIncomingOffer(null);
        }
      } else {
        setIncomingOffer(null);
      }
      setTripStep('idle');
    };

    checkTrip();
    window.addEventListener('uber_trip_updated', checkTrip);
    return () => window.removeEventListener('uber_trip_updated', checkTrip);
  }, [selectedDriverId]);

  const handleDriverChange = (driverId) => {
    setSelectedDriverId(driverId);
    setActiveFleetDriver(driverId);
    setPinInput('');
    setPinError('');

    // Check if newly selected driver has an active assigned trip or incoming offer
    const myTrip = getActiveTrip(driverId);
    if (myTrip && ['accepted', 'arrived', 'in_progress'].includes(myTrip.status)) {
      setActiveTrip(myTrip);
      setIncomingOffer(null);
      return;
    }

    setActiveTrip(null);
    const all = getAllActiveTrips();
    const searching = all.find(
      (t) => (t.status === 'searching' || t.status === 'requested') && !t.driverId
    );

    if (searching) {
      const isDeclined =
        Array.isArray(searching.declinedDriverIds) &&
        searching.declinedDriverIds.includes(driverId);
      setIncomingOffer(!isDeclined ? searching : null);
    } else {
      setIncomingOffer(null);
    }
  };

  const handleAcceptOffer = async (driverToUse = activeDriver) => {
    const all = getAllActiveTrips();
    const latest = all.find(
      (t) =>
        (t.status === 'searching' || t.status === 'requested') &&
        (!t.driverId || t.id === incomingOffer?.id)
    ) || incomingOffer;

    if (!latest || (latest.status !== 'searching' && latest.status !== 'requested')) {
      alert('This ride offer has already been accepted or is no longer available.');
      setIncomingOffer(null);
      return;
    }

    const compatible = getDriversForTier(latest.tier);
    const assignedDriver = compatible.some((d) => d.id === driverToUse?.id)
      ? driverToUse
      : (compatible[0] || driverToUse);

    const accepted = {
      ...latest,
      status: 'accepted',
      acceptedAt: Date.now(),
      driver: assignedDriver,
      driverId: assignedDriver.id,
      driverName: assignedDriver.name,
      vehicle: assignedDriver.vehicle,
      plate: assignedDriver.plate,
      rating: assignedDriver.rating,
      phone: assignedDriver.phone
    };

    lastLocalMutationTsRef.current = Date.now();
    setSelectedDriverId(assignedDriver.id);
    setActiveFleetDriver(assignedDriver.id);
    setActiveTrip(accepted);
    setIncomingOffer(null);
    setPinInput('');
    setPinError('');
    setTripStep('arriving');
    saveActiveTrip(accepted, latest.riderId, false);

    const remoteRes = await updateRemoteActiveTrip(accepted.id, {
      status: 'accepted',
      driverId: assignedDriver.id,
      driverName: assignedDriver.name,
      vehicle: assignedDriver.vehicle,
      plate: assignedDriver.plate,
      phone: assignedDriver.phone,
      rating: assignedDriver.rating
    });
    if (!remoteRes) {
      await syncRemoteActiveTrip(accepted);
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(
          JSON.stringify({
            type: 'RIDE_ACCEPTED',
            rideId: accepted.id,
            riderId: accepted.riderId,
            driverId: assignedDriver.id,
            data: accepted
          })
        );
      } catch (_) {}
    }
  };

  const handleDeclineOffer = async (driverIdToDecline = selectedDriverId) => {
    const all = getAllActiveTrips();
    const latest = all.find((t) => t.id === incomingOffer?.id) || incomingOffer;
    if (!latest || (latest.status !== 'searching' && latest.status !== 'requested')) {
      setIncomingOffer(null);
      return;
    }

    lastLocalMutationTsRef.current = Date.now();
    const currentDeclined = Array.isArray(latest.declinedDriverIds) ? latest.declinedDriverIds : [];
    const updatedDeclined = Array.from(new Set([...currentDeclined, driverIdToDecline]));

    const allCompatible = getDriversForTier(latest.tier);
    const remainingCompatible = allCompatible.filter((d) => !updatedDeclined.includes(d.id));

    if (remainingCompatible.length === 0) {
      // Every eligible driver in the fleet has declined
      const allDeclinedTrip = {
        ...latest,
        declinedDriverIds: updatedDeclined,
        status: 'no-driver-found'
      };
      setIncomingOffer(null);
      saveActiveTrip(allDeclinedTrip, latest.riderId, false);
      const remoteRes = await updateRemoteActiveTrip(allDeclinedTrip.id, {
        status: 'no-driver-found'
      });
      if (!remoteRes) {
        await syncRemoteActiveTrip(allDeclinedTrip);
      }
    } else {
      // Only this driver declined. Keep the request active for the remaining drivers!
      const updatedTrip = {
        ...latest,
        declinedDriverIds: updatedDeclined
      };
      saveActiveTrip(updatedTrip, latest.riderId, false);
      setIncomingOffer(null);
    }
  };

  const handleArrivedAtPickup = async () => {
    lastLocalMutationTsRef.current = Date.now();
    setPinInput('');
    setPinError('');
    setTripStep('otp');
    if (activeTrip) {
      const arrivedTrip = { ...activeTrip, status: 'arrived' };
      setActiveTrip(arrivedTrip);
      saveActiveTrip(arrivedTrip, arrivedTrip.riderId, false);
      const remoteRes = await updateRemoteActiveTrip(arrivedTrip.id, {
        status: 'arrived',
        driverId: arrivedTrip.driverId,
        driverName: arrivedTrip.driverName
      });
      if (!remoteRes) {
        await syncRemoteActiveTrip(arrivedTrip);
      }
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!activeTrip) return;
    const requiredPin = String(activeTrip.pin || activeTrip.otp || '4821').trim();
    if (pinInput.trim() === requiredPin) {
      lastLocalMutationTsRef.current = Date.now();
      const started = {
        ...activeTrip,
        status: 'in_progress',
        startedAt: Date.now(),
        event: 'TRIP_STARTED'
      };
      setActiveTrip(started);
      saveActiveTrip(started, started.riderId, false);
      setPinInput('');
      setPinError('');
      setTripStep('on_trip');

      // 1. Emit real-time WebSocket event to Rider
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(
            JSON.stringify({
              type: 'START_RIDE',
              riderId: activeTrip.riderId || 'rider_raghav',
              rideId: activeTrip.id,
              data: started
            })
          );
        } catch (err) {
          console.warn('[DriverPage] WS send error:', err);
        }
      }

      // 2. Cross-tab synchronized custom events
      window.dispatchEvent(new CustomEvent('uber_ride_started', { detail: started }));

      // 3. Cross-device remote active trip update
      const remoteRes = await updateRemoteActiveTrip(started.id, {
        status: 'in_progress',
        driverId: started.driverId,
        driverName: started.driverName
      });
      if (!remoteRes) {
        await syncRemoteActiveTrip(started);
      }
    } else {
      setPinError('Incorrect PIN. Please ask the rider to confirm the 4 digits displayed on their Uber app.');
    }
  };

  const handleCompleteTrip = async () => {
    if (!activeTrip) return;
    lastLocalMutationTsRef.current = Date.now();
    const completedFare = Number(activeTrip.fare) || 150;
    const targetDriverId = activeTrip.driverId || activeTrip.driver?.id || selectedDriverId;
    const completed = { ...activeTrip, status: 'completed' };

    setCompletedTripData(completed);
    setActiveTrip(null);
    activeTripRef.current = null;
    addRideToHistory(completed);
    setPinInput('');
    setPinError('');
    setTripStep('idle');
    setShowDriverCollectModal(true);
    setDriverCollected(false);
    setRiderRating(5);

    // 1. Credit driver in local state & overrides
    creditDriverEarnings(targetDriverId, completedFare);

    // 2. Persist to database via API
    try {
      await creditDriverTripEarnings(targetDriverId, completedFare);
    } catch (_) {}

    // 3. Immediately reflect new earnings in UI
    setFleetList((prev) =>
      prev.map((d) => {
        if (d.id === targetDriverId) {
          const currentEarn = parseFloat(String(d.todayEarnings || '0').replace(/[^0-9.]/g, '')) || 0;
          const currentTrips = parseInt(d.todayTrips || 0, 10) || 0;
          const currentLifetime = parseInt(d.trips || 0, 10) || 0;
          return {
            ...d,
            todayEarnings: (currentEarn + completedFare).toFixed(2),
            todayTrips: currentTrips + 1,
            trips: currentLifetime + 1
          };
        }
        return d;
      })
    );

    // 4. WebSocket real-time broadcast to rider
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(
          JSON.stringify({
            type: 'RIDE_COMPLETED',
            rideId: activeTrip.rideId || activeTrip.id,
            riderId: activeTrip.riderId,
            fare: completedFare,
            driverId: targetDriverId
          })
        );
      } catch (_) {}
    }

    // 5. Cross-tab and in-window notifications to Rider
    try {
      localStorage.setItem('uber_trip_completion_broadcast', JSON.stringify({ ...completed, _ts: Date.now() }));
    } catch (_) {}
    window.dispatchEvent(new CustomEvent('uber_ride_completed', { detail: completed }));
    saveActiveTrip(completed, activeTrip.riderId, false);

    // 6. Cross-device remote active trip update
    const remoteRes = await updateRemoteActiveTrip(completed.id, {
      status: 'completed',
      driverId: targetDriverId,
      driverName: activeTrip.driverName || activeDriver.name,
      fare: completedFare
    });
    if (!remoteRes) {
      await syncRemoteActiveTrip(completed);
    }
  };

  const handleDriverFinishSettlement = () => {
    const finishedTripId = completedTripData?.id || activeTripRef.current?.id;
    setShowDriverCollectModal(false);
    setCompletedTripData(null);
    if (finishedTripId) {
      deleteRemoteActiveTrip(finishedTripId).catch(() => {});
      try {
        const raw = localStorage.getItem('uber_active_trips_map');
        if (raw) {
          const map = JSON.parse(raw);
          delete map[finishedTripId];
          localStorage.setItem('uber_active_trips_map', JSON.stringify(map));
        }
      } catch (_) {}
    }
    saveActiveTrip(null, finishedTripId, true);
    handleResetTrip();
  };

  const handleResetTrip = () => {
    activeTripRef.current = null;
    setActiveTrip(null);
    setIncomingOffer(null);
    saveActiveTrip(null, null, false);
    setPinInput('');
    setPinError('');
    setTripStep('idle');
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white font-sans flex flex-col page-transition">
      {/* Top Driver Header */}
      <header className="h-16 bg-black border-b border-neutral-800 px-6 sm:px-10 flex items-center justify-between shrink-0 sticky top-0 z-40">
        <div className="flex items-center space-x-6">
          <Link to="/" className="text-2xl font-black tracking-tight text-white">
            Uber
          </Link>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-300">
            {partnerAuth.isSingleDriver ? `Driver Console • ${activeDriver.name}` : 'Fleet Partner Portal'}
          </span>
        </div>

        {/* Center: Fleet Driver Switcher */}
        {!partnerAuth.isSingleDriver ? (
          <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-xl p-1">
            <span className="text-[11px] font-bold text-neutral-400 px-3 hidden sm:inline">
              Active Fleet Driver:
            </span>
            <select
              value={selectedDriverId}
              onChange={(e) => handleDriverChange(e.target.value)}
              className="bg-black text-white text-xs font-bold rounded-lg px-3 py-1.5 border border-neutral-700 focus:outline-none cursor-pointer"
            >
              {fleetList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.vehicle}) • ₹{parseFloat(String(d.todayEarnings || 0).replace(/[^0-9.]/g, '') || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center space-x-2 bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs text-neutral-300">
            <span className="text-neutral-500 font-semibold">Vehicle:</span>
            <span className="font-bold text-white">{activeDriver.vehicle}</span>
            <span className="text-emerald-400 font-mono">({activeDriver.plate})</span>
          </div>
        )}

        {/* Right Status Controls */}
        <div className="flex items-center space-x-4">
          <button
            type="button"
            onClick={handleToggleCurrentDriverOnline}
            className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-full text-xs font-bold transition shadow cursor-pointer ${
              isCurrentDriverOnline
                ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                : 'bg-neutral-850 border border-neutral-700 text-neutral-400 hover:text-white'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{isCurrentDriverOnline ? 'ONLINE' : 'OFFLINE'}</span>
          </button>

          <Link
            to="/driver/account"
            className="text-xs font-bold text-neutral-300 hover:text-white transition hidden md:inline"
          >
            Earnings & Fleet
          </Link>

          <button
            type="button"
            onClick={() => {
              logoutDriverPartner();
              navigate('/driver/login');
            }}
            className="text-xs font-bold px-3 py-1.5 rounded-full bg-neutral-900 border border-neutral-700 hover:border-red-500 hover:text-red-400 text-neutral-300 transition cursor-pointer flex items-center space-x-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Driver Dashboard Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Driver Profile & Stats */}
        <div className="lg:col-span-4 space-y-4">
          {/* Active Driver Card */}
          <div className="p-5 rounded-2xl bg-neutral-900 border border-neutral-800 shadow-md space-y-4">
            <div className="flex items-center space-x-4">
              <div className="w-14 h-14 rounded-full bg-neutral-800 border-2 border-emerald-500/50 flex items-center justify-center text-lg font-black text-white">
                {activeDriver.name
                  .split(' ')
                  .map((n) => n[0])
                  .join('')}
              </div>
              <div>
                <h2 className="text-base font-black text-white">{activeDriver.name}</h2>
                <div className="text-xs text-neutral-400 font-medium">
                  {activeDriver.vehicle} • {activeDriver.plate}
                </div>
                <div className="flex items-center space-x-2 text-xs text-neutral-300 mt-1">
                  <span className="text-amber-400 font-bold">★ {activeDriver.rating}</span>
                  <span>•</span>
                  <span>{activeDriver.trips} lifetime trips</span>
                </div>
                {activeDriver.stationedArea && (
                  <div className="text-[10px] text-emerald-400/90 font-medium mt-1 truncate">
                    📍 {activeDriver.stationedArea}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-neutral-800 text-center">
              <div className="p-2 rounded-xl bg-neutral-950 border border-neutral-800/80">
                <div className="text-[10px] text-neutral-500 font-bold uppercase">Today</div>
                <div className="text-sm font-black text-emerald-400 mt-0.5">
                  ₹{parseFloat(String(activeDriver.todayEarnings || 0).replace(/[^0-9.]/g, '') || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="p-2 rounded-xl bg-neutral-950 border border-neutral-800/80">
                <div className="text-[10px] text-neutral-500 font-bold uppercase">Trips</div>
                <div className="text-sm font-black text-white mt-0.5">{activeDriver.todayTrips ?? 0}</div>
              </div>
              <div className="p-2 rounded-xl bg-neutral-950 border border-neutral-800/80">
                <div className="text-[10px] text-neutral-500 font-bold uppercase">Acceptance</div>
                <div className="text-sm font-black text-white mt-0.5">{activeDriver.acceptanceRate || '96%'}</div>
              </div>
            </div>
          </div>

          {/* Left Column Content: Conditional on Single Driver vs Fleet Manager */}
          {partnerAuth.isSingleDriver ? (
            /* Individual Driver Console: Show Personal Shift, Vehicle & Performance Details */
            <div className="p-5 rounded-2xl bg-neutral-900 border border-neutral-800 shadow-md space-y-4">
              <div className="flex items-center justify-between text-xs font-bold text-neutral-400 uppercase tracking-wider">
                <span>Vehicle & Shift Summary</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                    isCurrentDriverOnline
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-neutral-800 text-neutral-400'
                  }`}
                >
                  {isCurrentDriverOnline ? '● Online' : '○ Offline'}
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="p-3 rounded-xl bg-black/60 border border-neutral-800 space-y-1">
                  <div className="text-[10px] text-neutral-500 uppercase font-bold">Assigned Vehicle</div>
                  <div className="font-bold text-white text-sm">{activeDriver.vehicle}</div>
                  <div className="font-mono text-emerald-400 text-xs font-bold">{activeDriver.plate}</div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-black/60 border border-neutral-800">
                    <div className="text-[10px] text-neutral-500 uppercase font-bold">Weekly Earnings</div>
                    <div className="text-sm font-black text-emerald-400 mt-0.5">{activeDriver.weeklyEarnings || '₹14,920'}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/60 border border-neutral-800">
                    <div className="text-[10px] text-neutral-500 uppercase font-bold">Online Hours</div>
                    <div className="text-sm font-black text-white mt-0.5">{activeDriver.onlineHours || '6.2h'}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-black/60 border border-neutral-800">
                    <div className="text-[10px] text-neutral-500 uppercase font-bold">Cancellation Rate</div>
                    <div className="text-sm font-black text-neutral-300 mt-0.5">{activeDriver.cancellationRate || '2.1%'}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/60 border border-neutral-800">
                    <div className="text-[10px] text-neutral-500 uppercase font-bold">Member Since</div>
                    <div className="text-sm font-black text-neutral-300 mt-0.5">{activeDriver.joinedYear || 2021}</div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-900/50 flex items-center space-x-2 text-[11px] text-emerald-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Commercial Permit & Fastag Verified</span>
                </div>
              </div>
            </div>
          ) : (
            /* Common Fleet Partner Account: Show All Fleet Drivers with Individual Status */
            <div className="p-5 rounded-2xl bg-neutral-900 border border-neutral-800 shadow-md space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-neutral-400 uppercase tracking-wider">
                <span>All Fleet Drivers</span>
                <span className="text-[10px] bg-neutral-800 px-2 py-0.5 rounded text-neutral-300">
                  {fleetList.length} Total
                </span>
              </div>
              <div className="space-y-2">
                {fleetList.map((d) => {
                  const compatible = incomingOffer ? getDriversForTier(incomingOffer.tier) : [];
                  const isMatch = compatible.some((c) => c.id === d.id);
                  const isSelected = d.id === selectedDriverId;
                  const isDriverOnline = driverOnlineMap[d.id] !== false;
                  const isOnTrip = getAllActiveTrips().some(
                    (t) =>
                      ['accepted', 'arrived', 'in_progress'].includes(t.status) &&
                      t.driverId === d.id
                  );
                  const isDeclined =
                    incomingOffer &&
                    Array.isArray(incomingOffer.declinedDriverIds) &&
                    incomingOffer.declinedDriverIds.includes(d.id);

                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleDriverChange(d.id)}
                      className={`w-full text-left p-3 rounded-xl border flex items-center justify-between transition cursor-pointer ${
                        isSelected
                          ? 'bg-neutral-800 border-white text-white'
                          : isOnTrip
                          ? 'bg-neutral-950 border-emerald-500/80 text-neutral-100 hover:border-emerald-400'
                          : isDeclined
                          ? 'bg-neutral-950 border-neutral-800/80 text-neutral-500 hover:border-neutral-700 opacity-75'
                          : isMatch
                          ? 'bg-neutral-950 border-emerald-500/50 text-neutral-200 hover:border-emerald-400'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                      }`}
                    >
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-bold text-white">{d.name}</span>
                          <span
                            className={`w-2 h-2 rounded-full ${isDriverOnline ? 'bg-emerald-400' : 'bg-neutral-600'}`}
                            title={isDriverOnline ? 'Online' : 'Offline'}
                          />
                          {isOnTrip ? (
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/50 animate-pulse">
                              ON TRIP
                            </span>
                          ) : isDeclined ? (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-red-950/80 text-red-400 border border-red-800/80">
                              DECLINED
                            </span>
                          ) : isMatch && !activeTrip ? (
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-500 text-black border border-emerald-400 animate-pulse">
                              NEW OFFER
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[10px] text-neutral-400">
                          {d.vehicle} • <span className="text-emerald-400 font-semibold">
                            ₹{parseFloat(String(d.todayEarnings || 0).replace(/[^0-9.]/g, '') || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span> ({d.todayTrips} trips)
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-bold text-amber-400">★ {d.rating}</div>
                        <div
                          className="text-[9px] font-mono font-bold"
                          style={{ color: isDriverOnline ? '#34d399' : '#737373' }}
                        >
                          {isDriverOnline ? 'ONLINE' : 'OFFLINE'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Dispatch / Active Trip Workspace */}
        <div className="lg:col-span-8 space-y-4">
          {/* INCOMING OFFER MODAL / CARD (Only when Driver is Online & Available) */}
          {incomingOffer && (!activeTrip || ['completed', 'cancelled', 'no-driver-found'].includes(activeTrip.status)) && isCurrentDriverOnline && (
            (() => {
              const compatible = getDriversForTier(incomingOffer.tier);
              const declinedDrivers = Array.isArray(incomingOffer.declinedDriverIds)
                ? incomingOffer.declinedDriverIds
                : [];
              const availableDrivers = compatible.filter((c) => !declinedDrivers.includes(c.id));
              const hasCurrentDriverDeclined = declinedDrivers.includes(selectedDriverId);

              // If the currently selected driver has already declined this offer:
              if (hasCurrentDriverDeclined) {
                return (
                  <div className="p-6 rounded-2xl bg-neutral-900 border border-neutral-800 shadow-xl space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
                      <div className="flex items-center space-x-2 text-xs font-bold text-red-400">
                        <AlertCircle className="w-4 h-4 text-red-400" />
                        <span>
                          {partnerAuth.isSingleDriver
                            ? 'Offer Declined'
                            : `Offer Declined for ${activeDriver.name}`}
                        </span>
                      </div>
                      {!partnerAuth.isSingleDriver && (
                        <span className="text-xs text-neutral-400 font-mono">
                          {availableDrivers.length} remaining driver{availableDrivers.length > 1 ? 's' : ''} eligible
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-neutral-300 leading-relaxed">
                      {partnerAuth.isSingleDriver ? (
                        <>You declined this incoming ride request (₹{incomingOffer.fare || 150} to {incomingOffer.dropoff?.name || incomingOffer.destination?.name || 'Destination'}). Standing by for the next dispatch request.</>
                      ) : (
                        <>
                          <strong>{activeDriver.name}</strong> declined this incoming ride request (₹{incomingOffer.fare || 150} to {incomingOffer.dropoff?.name || incomingOffer.destination?.name || 'Destination'}).
                          {availableDrivers.length > 0
                            ? ' The request is still active and broadcast to the other eligible fleet drivers below:'
                            : ' All eligible fleet drivers have declined this offer.'}
                        </>
                      )}
                    </p>

                    {!partnerAuth.isSingleDriver && availableDrivers.length > 0 && (
                      <div className="p-4 rounded-xl bg-black border border-neutral-800 space-y-3">
                        <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
                          Switch to Eligible Driver to Accept:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {availableDrivers.map((cd) => (
                            <button
                              key={cd.id}
                              type="button"
                              onClick={() => handleDriverChange(cd.id)}
                              className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-emerald-500 hover:text-black text-white text-xs font-bold transition flex items-center space-x-2 cursor-pointer border border-neutral-700 hover:border-emerald-400 shadow-sm"
                            >
                              <span>{cd.name} ({cd.vehicle})</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              const isSelectedDriverCompatible = compatible.some((c) => c.id === selectedDriverId);

              // STRICT VEHICLE TIER ISOLATION:
              // If the currently selected driver's vehicle does NOT match the requested tier,
              // DO NOT show this offer card! Incompatible drivers (e.g. Auto driver receiving Car)
              // must NEVER see or receive the ride offer.
              if (!isSelectedDriverCompatible) {
                return null;
              }

              return (
                <div className="p-6 rounded-2xl bg-gradient-to-r from-neutral-900 to-neutral-850 border-2 border-emerald-500/80 shadow-2xl space-y-5 animate-pulse">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-emerald-500 text-black font-black text-xs uppercase tracking-wider">
                      <Radio className="w-3.5 h-3.5 animate-spin" />
                      <span>Nearby Ride Request Broadcast</span>
                    </div>
                    <div className="text-2xl font-black text-emerald-400">
                      ₹{incomingOffer.fare || 150}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-xs">
                    <div className="p-3 rounded-xl bg-black border border-neutral-800">
                      <span className="text-neutral-500 uppercase font-bold text-[10px]">
                        Pickup Location
                      </span>
                      <div className="font-bold text-white text-sm mt-1">
                        {incomingOffer.pickup?.name || incomingOffer.source?.name || 'Bennett University'}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black border border-neutral-800">
                      <span className="text-neutral-500 uppercase font-bold text-[10px]">
                        Dropoff Destination
                      </span>
                      <div className="font-bold text-white text-sm mt-1">
                        {incomingOffer.dropoff?.name ||
                          incomingOffer.destination?.name ||
                          'Alpha 2 Main Market'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-neutral-300 px-1">
                    <span>Rider: <strong className="text-white">{incomingOffer.riderName || 'Rider'}</strong></span>
                    <span>Distance: <strong>{incomingOffer.distanceKm || 12} km</strong></span>
                    <span>Requested Tier: <strong className="text-emerald-400 uppercase">{incomingOffer.tierName || incomingOffer.tier?.replace('_', ' ')}</strong></span>
                  </div>

                  <div className="space-y-3 pt-2">
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleAcceptOffer(activeDriver)}
                        className="h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-sm transition shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
                      >
                        <span>Accept as {activeDriver.name}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeclineOffer(selectedDriverId)}
                        className="h-12 rounded-xl bg-neutral-800 hover:bg-red-900/60 hover:text-red-200 text-white font-bold text-sm transition cursor-pointer border border-transparent hover:border-red-700/50"
                      >
                        Decline as {activeDriver.name.split(' ')[0]}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()
          )}

          {/* ACTIVE TRIP DISPATCH FLOW */}
          {activeTrip && ['accepted', 'arrived', 'in_progress'].includes(activeTrip.status) ? (
            <div className="p-6 rounded-2xl bg-neutral-900 border border-neutral-800 shadow-xl space-y-6">
              {/* Trip Stage Banner */}
              <div className="flex items-center justify-between pb-4 border-b border-neutral-800">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    Current Trip Status
                  </span>
                  <h3 className="text-xl font-black text-white mt-0.5">
                    {tripStep === 'arriving'
                      ? 'Arriving at Pickup Spot'
                      : tripStep === 'otp'
                      ? 'Verify Rider PIN to Start Trip'
                      : tripStep === 'on_trip'
                      ? 'Trip in Progress'
                      : 'Trip Completed'}
                  </h3>
                </div>
                <div className="text-right">
                  <span className="text-xs text-neutral-500">Trip Fare</span>
                  <div className="text-2xl font-black text-emerald-400">
                    ₹{activeTrip.fare}
                  </div>
                </div>
              </div>

              {/* Rider Details */}
              <div className="p-4 rounded-xl bg-black border border-neutral-800 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-full bg-neutral-800 flex items-center justify-center font-bold text-white text-xs">
                    {activeTrip.riderName?.[0] || 'R'}
                  </div>
                  <div>
                    <div className="font-bold text-white text-sm">
                      {activeTrip.riderName || 'Rider Passenger'}
                    </div>
                    <div className="text-xs text-neutral-400">
                      ★ {activeTrip.riderRating || '4.95'} • {activeTrip.riderPhone || '+91 98110 33445'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!activeTrip) return;
                      initiateVoiceCall({
                        rideId: activeTrip.id,
                        callerRole: 'driver',
                        callerId: activeDriver.id,
                        callerName: activeDriver.name,
                        callerPhone: activeDriver.phone || '',
                        callerVehicle: `${activeDriver.vehicle} (${activeDriver.plate})`,
                        targetRole: 'rider',
                        targetId: activeTrip.riderId
                      });
                    }}
                    className="p-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white transition flex items-center space-x-1 cursor-pointer"
                    title="Call Rider"
                  >
                    <Phone className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-bold hidden sm:inline">Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatOpen(true)}
                    className="p-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white transition flex items-center space-x-1 cursor-pointer"
                    title="Chat with Rider"
                  >
                    <MessageSquare className="w-4 h-4 text-blue-400" />
                    <span className="text-xs font-bold hidden sm:inline">Chat</span>
                  </button>
                </div>
              </div>

              {/* STAGE 1: Arriving at Pickup */}
              {tripStep === 'arriving' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-xs space-y-1">
                    <span className="text-neutral-500 uppercase font-bold text-[10px]">
                      Navigating to Pickup Location:
                    </span>
                    <div className="font-bold text-white text-sm">
                      {activeTrip.pickup?.name || activeTrip.source?.name}
                    </div>
                    <div className="text-neutral-400">
                      {activeTrip.pickup?.address || 'Plot No B-11, TechZone II, Greater Noida'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleArrivedAtPickup}
                    className="w-full h-12 bg-white text-black font-extrabold text-sm rounded-xl hover:bg-neutral-200 transition shadow"
                  >
                    Arrived at Pickup Location
                  </button>
                </div>
              )}

              {/* STAGE 2: OTP Verification */}
              {tripStep === 'otp' && (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="p-5 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3">
                    <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider">
                      Enter Rider's 4-Digit PIN to Start Trip:
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={4}
                      value={pinInput}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                        setPinInput(val);
                        setPinError('');
                      }}
                      placeholder="••••"
                      className="w-full h-14 text-center tracking-[0.6em] text-3xl font-mono font-black bg-black border-2 border-neutral-700 focus:border-emerald-500 rounded-xl text-white focus:outline-none"
                      autoFocus
                    />
                    {pinError && (
                      <div className="text-xs text-red-400 font-medium">{pinError}</div>
                    )}
                    <div className="flex items-center space-x-2 text-xs text-neutral-400 bg-neutral-900/60 p-3 rounded-xl border border-neutral-800/80">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        Ask <strong>{activeTrip.riderName || 'the rider'}</strong> for the 4-digit PIN displayed on their Uber app to start this trip.
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={pinInput.length !== 4}
                    className="w-full h-12 bg-emerald-500 hover:bg-emerald-400 disabled:bg-neutral-800 disabled:text-neutral-500 text-black font-extrabold text-sm rounded-xl transition shadow flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <span>Verify PIN & Start Trip</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {/* STAGE 3: Trip in Progress */}
              {tripStep === 'on_trip' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-xs space-y-1">
                    <span className="text-neutral-500 uppercase font-bold text-[10px]">
                      Navigating to Dropoff Destination:
                    </span>
                    <div className="font-bold text-white text-sm">
                      {activeTrip.dropoff?.name || activeTrip.destination?.name}
                    </div>
                    <div className="text-neutral-400">
                      {activeTrip.dropoff?.address || 'Sector 20, Greater Noida, Gautam Buddha Nagar'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCompleteTrip}
                    className="w-full h-12 bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-sm rounded-xl transition shadow"
                  >
                    Complete Trip (Dropoff Passenger)
                  </button>
                </div>
              )}

              {/* STAGE 4: Trip Completed */}
              {tripStep === 'completed' && (
                <div className="space-y-4 text-center py-4">
                  <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h4 className="text-lg font-black text-white">Trip Completed Successfully!</h4>
                  <p className="text-xs text-neutral-400">
                    ₹{activeTrip.fare} collected and credited to {activeDriver.name}'s earnings.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetTrip}
                    className="w-full h-11 bg-white text-black font-bold text-xs rounded-xl hover:bg-neutral-200 transition"
                  >
                    Done / Return to Available Mode
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Idle Screen when waiting for trip offers */
            <div className="p-10 rounded-2xl bg-neutral-900 border border-neutral-800 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-neutral-800 flex items-center justify-center">
                <Car className="w-8 h-8 text-neutral-400" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">
                  {isCurrentDriverOnline
                    ? `${activeDriver.name} is Online & Available`
                    : `${activeDriver.name} is currently Offline`}
                </h3>
                <p className="text-xs text-neutral-400 max-w-md mx-auto mt-1">
                  {isCurrentDriverOnline
                    ? `${activeDriver.name} is stationed in Delhi-NCR with ${activeDriver.vehicle} (${activeDriver.plate}). Waiting for new ride dispatch requests.`
                    : 'Turn Online using the switch in the top header to begin receiving incoming trip offers.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Real-Time VoIP Audio Call Modal */}
      {callState && callState.status !== 'ended' && (
        <ActiveCallModal
          callState={callState}
          currentRole="driver"
          onClose={() => setCallState(null)}
        />
      )}

      {/* Real-Time In-Trip Driver Chat Modal */}
      {chatOpen && activeTrip && (
        <ActiveChatModal
          rideId={activeTrip.id}
          currentRole="driver"
          currentUserId={activeDriver.id}
          currentUserName={activeDriver.name}
          targetId={activeTrip.riderId || 'rider_raghav'}
          targetName={activeTrip.riderName || 'Rider Passenger'}
          onClose={() => setChatOpen(false)}
        />
      )}

      {/* Driver Settlement & Rider Rating Popup Modal */}
      {showDriverCollectModal && completedTripData && createPortal(
        <div className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-neutral-950 text-white rounded-3xl max-w-md w-full shadow-2xl border border-neutral-800 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Top Banner */}
            <div className="bg-neutral-900/90 px-6 py-5 text-center border-b border-neutral-800">
              <div className="w-14 h-14 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-3 border border-emerald-500/30 shadow-inner">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="text-[11px] font-black tracking-widest uppercase text-emerald-400 mb-1">
                Trip Completed Successfully
              </div>
              <h2 className="text-xl font-black text-white tracking-tight">
                Collect Payment & Rate Passenger
              </h2>
            </div>

            <div className="p-6 space-y-5">
              {/* Rider Info Card */}
              <div className="bg-neutral-900 rounded-2xl p-4 border border-neutral-800 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-11 h-11 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center font-black text-base text-white">
                    {(completedTripData.riderName || 'R')[0]}
                  </div>
                  <div>
                    <div className="font-extrabold text-sm text-white">
                      {completedTripData.riderName || 'Raghav Karnatak'}
                    </div>
                    <div className="text-xs text-neutral-400">
                      {completedTripData.riderPhone || '+91 98110 33445'}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-bold text-neutral-400 uppercase">Trip Fare</div>
                  <div className="text-lg font-black text-emerald-400">
                    ₹{completedTripData.fare || 150}
                  </div>
                </div>
              </div>

              {/* Dropoff summary */}
              <div className="bg-neutral-900/50 rounded-xl px-4 py-2.5 border border-neutral-800/80 text-xs text-neutral-400 flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
                <span className="truncate">
                  Dropped off at <strong className="text-neutral-200">{completedTripData.dropoff?.name || completedTripData.destination?.name || 'Alpha 2 Main Market'}</strong>
                </span>
              </div>

              {/* Amount Collection Action */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-neutral-300">Payment Collection</div>
                {!driverCollected ? (
                  <button
                    type="button"
                    onClick={() => setDriverCollected(true)}
                    className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-sm shadow-xl transition flex items-center justify-center space-x-2 active:scale-98"
                  >
                    <CreditCard className="w-4 h-4 text-black" />
                    <span>Collect ₹{completedTripData.fare || 150} Cash from Rider</span>
                  </button>
                ) : (
                  <div className="w-full py-3 px-4 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-400 font-bold text-xs flex items-center justify-center space-x-2 shadow-sm animate-in fade-in">
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>✓ ₹{completedTripData.fare || 150} Payment Collected & Recorded</span>
                  </div>
                )}
              </div>

              {/* Rate Rider */}
              <div className="text-center space-y-2.5 pt-2 border-t border-neutral-800/80">
                <div className="text-xs font-bold text-neutral-300">
                  Rate {completedTripData.riderName || 'Rider'}
                </div>
                <div className="flex justify-center space-x-3">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRiderRating(star)}
                      className="p-1 hover:scale-125 transition"
                    >
                      <Star
                        className={`w-7 h-7 ${
                          star <= riderRating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-neutral-700'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-neutral-400 font-medium">
                  {riderRating === 5 ? '5.0 ★ Excellent & Polite passenger' : `${riderRating}.0 ★ Passenger rated`}
                </div>
              </div>

              {/* Done / Return to Available Mode */}
              <button
                type="button"
                onClick={handleDriverFinishSettlement}
                className="w-full py-3.5 rounded-xl bg-white hover:bg-neutral-200 text-black font-extrabold text-sm shadow-xl transition"
              >
                Done / Return to Available Mode
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

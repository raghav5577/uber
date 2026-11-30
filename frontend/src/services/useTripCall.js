import { useEffect, useSyncExternalStore } from 'react';
import { fetchTripCall, getTripCall, isCallForEntity } from './tripComms';

function subscribe(onChange) {
  window.addEventListener('uber_call_state_changed', onChange);
  return () => window.removeEventListener('uber_call_state_changed', onChange);
}

export function useTripCall(rideId, userId, role) {
  const call = useSyncExternalStore(subscribe, () => getTripCall(rideId));
  useEffect(() => {
    fetchTripCall(rideId);
  }, [rideId]);

  return isCallForEntity(call, rideId, userId, role) ? call : null;
}

// Real-Time Trip Communications Service: WebSocket + Cross-Device REST Signaling for Voice Call & Chat
import { setRemoteTripCall, endRemoteTripCall } from './api';
import { getActiveTrip } from './auth';

const CHAT_STORAGE_PREFIX = 'uber_trip_chat_';
const CALL_STATE_KEY = 'uber_active_call_state';

// Store global WebSocket references
let activeWebSocket = null;

export function registerCommsWebSocket(ws) {
  activeWebSocket = ws;
}

export function getChatHistory(rideId) {
  if (!rideId) return [];
  try {
    const raw = localStorage.getItem(`${CHAT_STORAGE_PREFIX}${rideId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function sendChatMessage({ rideId, fromRole, senderId, senderName, targetId, text }) {
  if (!text || !text.trim()) return null;

  const message = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    rideId,
    fromRole, // 'rider' | 'driver'
    senderId,
    senderName,
    targetId,
    text: text.trim(),
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };

  // 1. Save locally to ride chat history
  try {
    const current = getChatHistory(rideId);
    current.push(message);
    localStorage.setItem(`${CHAT_STORAGE_PREFIX}${rideId}`, JSON.stringify(current));
  } catch (_) {}

  // 2. Transmit through WebSocket if connected
  if (activeWebSocket && activeWebSocket.readyState === WebSocket.OPEN) {
    try {
      activeWebSocket.send(
        JSON.stringify({
          type: 'CHAT_MESSAGE',
          ...message
        })
      );
    } catch (err) {
      console.warn('[TripComms WS send error]', err);
    }
  }

  // 3. Emit local and cross-tab storage events
  window.dispatchEvent(new CustomEvent('uber_chat_message', { detail: message }));
  try {
    localStorage.setItem('uber_chat_broadcast', JSON.stringify({ ...message, _ts: Date.now() }));
  } catch (_) {}

  return message;
}

// In-App Voice Call Signaling

/**
 * Strict Call Isolation: Verifies if a call event is explicitly destined for this entity/account.
 * Prevents cross-account call bleeding between different riders or different fleet drivers.
 */
export function isCallForEntity(callState, { myId, myRole, currentRideId } = {}) {
  if (!callState || callState.status === 'ended') return false;

  // 1. If call is bound to a specific ride ID, it must match this entity's active ride
  if (callState.rideId && currentRideId && callState.rideId !== currentRideId) {
    return false;
  }

  // 2. If entity is the initiator of the call
  if (callState.callerRole === myRole) {
    if (myId && callState.callerId && callState.callerId !== myId) return false;
    return true;
  }

  // 3. If entity is the targeted recipient
  const targetRole = callState.targetRole || (callState.callerRole === 'rider' ? 'driver' : 'rider');
  if (myRole && targetRole !== myRole) {
    return false;
  }

  if (callState.targetId && myId) {
    if (callState.targetId !== myId) return false;
    return true;
  }

  // If targetId is omitted but rideId matches this entity's active ride
  if (callState.rideId && currentRideId && callState.rideId === currentRideId) {
    return true;
  }

  return false;
}

export function initiateVoiceCall({ rideId, callerRole, callerId, callerName, callerPhone, callerVehicle, targetRole, targetId }) {
  const activeT = getActiveTrip();
  const effectiveRideId = rideId || activeT?.id;
  const effectiveTargetRole = targetRole || (callerRole === 'rider' ? 'driver' : 'rider');

  const callState = {
    status: 'ringing', // 'ringing' | 'connected' | 'ended'
    rideId: effectiveRideId,
    callerRole,
    callerId,
    callerName: callerName || (callerRole === 'rider' ? 'Rider Passenger' : 'Driver Partner'),
    callerPhone: callerPhone || '+91 98100 11223',
    callerVehicle: callerVehicle || '',
    targetRole: effectiveTargetRole,
    targetId,
    startedAt: Date.now()
  };

  try {
    localStorage.setItem(CALL_STATE_KEY, JSON.stringify(callState));
  } catch (_) {}

  // 1. Send via REST endpoint for 100% reliable cross-device delivery
  if (effectiveRideId) {
    setRemoteTripCall(effectiveRideId, callState).catch(() => {});
  }

  // 2. Send over WebSocket if available
  if (activeWebSocket && activeWebSocket.readyState === WebSocket.OPEN) {
    try {
      activeWebSocket.send(
        JSON.stringify({
          type: 'CALL_INITIATE',
          ...callState
        })
      );
    } catch (err) {
      console.warn('[TripComms Call WS error]', err);
    }
  }

  window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: callState }));
  return callState;
}

export function acceptVoiceCall({ rideId, targetId }) {
  const current = getActiveCallState();
  const activeT = getActiveTrip();
  const effectiveRideId = rideId || current?.rideId || activeT?.id;

  const updated = {
    ...(current || {}),
    status: 'connected',
    connectedAt: Date.now(),
    rideId: effectiveRideId
  };

  try {
    localStorage.setItem(CALL_STATE_KEY, JSON.stringify(updated));
  } catch (_) {}

  // 1. Update on backend for cross-device notification
  if (effectiveRideId) {
    setRemoteTripCall(effectiveRideId, updated).catch(() => {});
  }

  if (activeWebSocket && activeWebSocket.readyState === WebSocket.OPEN) {
    try {
      activeWebSocket.send(
        JSON.stringify({
          type: 'CALL_ACCEPT',
          rideId: effectiveRideId,
          targetId
        })
      );
    } catch (_) {}
  }

  window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: updated }));
  return updated;
}

export function endVoiceCall({ rideId, targetId, reason = 'completed' } = {}) {
  const current = getActiveCallState();
  const activeT = getActiveTrip();
  const effectiveRideId = rideId || current?.rideId || activeT?.id;

  const updated = {
    ...(current || {}),
    status: 'ended',
    endedAt: Date.now(),
    reason
  };

  try {
    localStorage.removeItem(CALL_STATE_KEY);
  } catch (_) {}

  // 1. Clear on backend for cross-device dismiss
  if (effectiveRideId) {
    endRemoteTripCall(effectiveRideId).catch(() => {});
  }

  if (activeWebSocket && activeWebSocket.readyState === WebSocket.OPEN) {
    try {
      activeWebSocket.send(
        JSON.stringify({
          type: 'CALL_END',
          rideId: effectiveRideId,
          targetId,
          reason
        })
      );
    } catch (_) {}
  }

  window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: updated }));
  return updated;
}

export function getActiveCallState() {
  try {
    const raw = localStorage.getItem(CALL_STATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Global Cross-tab listener
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'uber_chat_broadcast' && e.newValue) {
      try {
        const msg = JSON.parse(e.newValue);
        window.dispatchEvent(new CustomEvent('uber_chat_message', { detail: msg }));
      } catch (_) {}
    } else if (e.key === CALL_STATE_KEY) {
      try {
        const state = e.newValue ? JSON.parse(e.newValue) : { status: 'ended' };
        window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: state }));
      } catch (_) {}
    }
  });
}

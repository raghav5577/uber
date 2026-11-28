// Real-Time Trip Communications Service: WebSocket + Cross-Tab Signaling for Voice Call & Chat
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

export function initiateVoiceCall({ rideId, callerRole, callerId, callerName, callerPhone, callerVehicle, targetId }) {
  const callState = {
    status: 'ringing', // 'ringing' | 'connected' | 'ended'
    rideId,
    callerRole,
    callerId,
    callerName: callerName || (callerRole === 'rider' ? 'Rider Passenger' : 'Driver Partner'),
    callerPhone: callerPhone || '+91 98100 11223',
    callerVehicle: callerVehicle || '',
    targetId,
    startedAt: Date.now()
  };

  try {
    localStorage.setItem(CALL_STATE_KEY, JSON.stringify(callState));
  } catch (_) {}

  // Send over WebSocket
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
  const updated = {
    ...(current || {}),
    status: 'connected',
    connectedAt: Date.now(),
    rideId
  };

  try {
    localStorage.setItem(CALL_STATE_KEY, JSON.stringify(updated));
  } catch (_) {}

  if (activeWebSocket && activeWebSocket.readyState === WebSocket.OPEN) {
    try {
      activeWebSocket.send(
        JSON.stringify({
          type: 'CALL_ACCEPT',
          rideId,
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
  const updated = {
    ...(current || {}),
    status: 'ended',
    endedAt: Date.now(),
    reason
  };

  try {
    localStorage.removeItem(CALL_STATE_KEY);
  } catch (_) {}

  if (activeWebSocket && activeWebSocket.readyState === WebSocket.OPEN) {
    try {
      activeWebSocket.send(
        JSON.stringify({
          type: 'CALL_END',
          rideId,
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

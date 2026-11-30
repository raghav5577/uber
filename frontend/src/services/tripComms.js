// Real-Time Trip Communications Service: WebSocket + Cross-Device REST Signaling for Voice Call & Chat
import { fetchRemoteTrip, invalidateTripSnapshot, setRemoteTripCall } from './api';

const CHAT_STORAGE_PREFIX = 'uber_trip_chat_';
const EMPTY_MESSAGES = [];
const chatCache = new Map();
const CALL_STATE_PREFIX = 'uber_trip_call_';
const CALL_STATUS = { ringing: 1, connected: 2, ended: 3 };
const callCache = new Map();

// Store global WebSocket references
let activeWebSocket = null;

export function registerCommsWebSocket(ws) {
  activeWebSocket = ws;
}

export function getChatHistory(rideId) {
  if (!rideId) return EMPTY_MESSAGES;
  if (chatCache.has(rideId)) return chatCache.get(rideId);
  try {
    const raw = localStorage.getItem(`${CHAT_STORAGE_PREFIX}${rideId}`);
    const stored = raw ? JSON.parse(raw) : EMPTY_MESSAGES;
    const messages = Array.isArray(stored) ? stored : EMPTY_MESSAGES;
    chatCache.set(rideId, messages);
    return messages;
  } catch {
    return EMPTY_MESSAGES;
  }
}

export function receiveChatMessage(message) {
  if (!message?.id || !message.rideId || !message.senderId || !message.targetId ||
      typeof message.text !== 'string' || !message.text.trim()) return false;
  const current = getChatHistory(message.rideId);
  if (current.some((entry) => entry.id === message.id && entry.senderId === message.senderId)) return false;
  const messages = [...current, message];
  chatCache.set(message.rideId, messages);
  try { localStorage.setItem(CHAT_STORAGE_PREFIX + message.rideId, JSON.stringify(messages)); } catch (_) {}
  window.dispatchEvent(new CustomEvent('uber_chat_message', { detail: message }));
  return true;
}

export function isIncomingTripMessage(message, { rideId, userId, peerId, role }) {
  return Boolean(rideId && userId && peerId && message?.rideId === rideId &&
    message.targetId === userId && message.senderId === peerId && message.senderId !== userId &&
    message.fromRole === (role === 'rider' ? 'driver' : 'rider'));
}

export function getUnreadTripMessageCount(messages, lastRead, context) {
  const readIndex = messages.findIndex((message) => message.id === lastRead);
  return messages.slice(readIndex + 1).filter((message) => isIncomingTripMessage(message, context)).length;
}

export function sendChatMessage({ rideId, fromRole, senderId, senderName, targetId, text }) {
  if (!rideId || !senderId || !targetId || !text?.trim()) return null;

  const message = {
    id: globalThis.crypto?.randomUUID?.() || `msg_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    rideId,
    fromRole, // 'rider' | 'driver'
    senderId,
    senderName,
    targetId,
    text: text.trim(),
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };

  receiveChatMessage(message);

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

  // Keep same-browser tabs synchronized while the gateway handles other devices.
  try {
    localStorage.setItem('uber_chat_broadcast', JSON.stringify({ ...message, _ts: Date.now() }));
  } catch (_) {}

  return message;
}

// A call's status advances from ringing to connected to ended. Polling can
// deliver an older snapshot after a mutation has already been committed.
function storeCall(next, persist = true) {
  if (!next?.rideId || !Number.isSafeInteger(next.startedAt) ||
      !Object.hasOwn(CALL_STATUS, next.status)) return;
  const current = getTripCall(next.rideId);
  if (current && (current.startedAt > next.startedAt ||
      (current.startedAt === next.startedAt &&
        ((current.callId || '') !== (next.callId || '') || CALL_STATUS[current.status] >= CALL_STATUS[next.status])))) {
    return;
  }
  callCache.set(next.rideId, next);
  if (persist) {
    try { localStorage.setItem(CALL_STATE_PREFIX + next.rideId, JSON.stringify(next)); } catch (_) {}
  }
  window.dispatchEvent(new CustomEvent('uber_call_state_changed', { detail: next }));
}

export function getTripCall(rideId) {
  if (!rideId) return null;
  if (callCache.has(rideId)) return callCache.get(rideId);
  try {
    const call = JSON.parse(localStorage.getItem(CALL_STATE_PREFIX + rideId) || 'null');
    if (call) callCache.set(rideId, call);
    return call;
  } catch {
    return null;
  }
}

export function isCallForEntity(call, rideId, userId, role) {
  if (!rideId || !userId || call?.rideId !== rideId || call.status === 'ended') return false;
  return call.callerRole === role ? call.callerId === userId :
    call.targetId === userId && (!call.targetRole || call.targetRole === role);
}

export function reconcileTripCall(trip) {
  if (!trip?.id) return;
  if (['completed', 'cancelled', 'no-driver-found'].includes(trip.status)) {
    const current = getTripCall(trip.id);
    if (current) storeCall({ ...current, status: 'ended' });
  } else if (trip.callState?.rideId === trip.id) {
    storeCall(trip.callState);
  }
}

export function refreshTripCall(event, rideId) {
  if (event.type === 'TRIP_CALL_STATE') {
    const { rideId: eventRideId, callState } = event.data || {};
    if (eventRideId && callState?.rideId === eventRideId) storeCall(callState);
    return;
  }
  if (rideId && (event.type === 'CONNECTED' || (event.rideId === rideId &&
      ['INCOMING_CALL', 'CALL_CONNECTED', 'CALL_ENDED'].includes(event.type)))) {
    invalidateTripSnapshot();
    return fetchTripCall(rideId);
  }
}

export async function fetchTripCall(rideId) {
  if (rideId) reconcileTripCall(await fetchRemoteTrip(rideId));
}

const pendingCalls = new Set();

async function updateCall(state) {
  const { rideId } = state;
  if (pendingCalls.has(rideId)) return null;
  pendingCalls.add(rideId);
  try {
    const result = state.localOnly ? { callState: state } : await setRemoteTripCall(rideId, state);
    const saved = result?.callState;
    if (!saved) {
      await fetchTripCall(rideId);
      const current = getTripCall(rideId);
      return current?.callId === state.callId && current.status === state.status ? current : null;
    }
    storeCall(saved);
    if (!state.localOnly) invalidateTripSnapshot();
    return saved;
  } finally {
    pendingCalls.delete(rideId);
  }
}

export function initiateVoiceCall({
  rideId, callerRole, callerId, callerName, callerPhone, callerVehicle,
  targetRole, targetId, localOnly = false
}) {
  if (!rideId || !callerId || !targetId) return null;
  const current = getTripCall(rideId);
  if (current && current.status !== 'ended') return null;
  const startedAt = Math.max(Date.now(), (current?.startedAt || 0) + 1);
  return updateCall({
    rideId,
    callId: globalThis.crypto?.randomUUID?.() || (startedAt + '-' + Math.random().toString(36).slice(2)),
    status: 'ringing',
    callerRole,
    callerId,
    callerName,
    callerPhone,
    callerVehicle,
    targetRole: targetRole || (callerRole === 'rider' ? 'driver' : 'rider'),
    targetId,
    startedAt,
    ...(localOnly ? { localOnly: true } : {})
  });
}

export function acceptVoiceCall({ rideId }) {
  const current = getTripCall(rideId);
  if (current?.status !== 'ringing') return null;
  return updateCall({ ...current, status: 'connected', connectedAt: Date.now() });
}

export function endVoiceCall({ rideId, reason = 'completed' }) {
  const current = getTripCall(rideId);
  if (!current || current.status === 'ended') return null;
  return updateCall({ ...current, status: 'ended', endedAt: Date.now(), reason });
}

// Global Cross-tab listener
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'uber_chat_broadcast' && e.newValue) {
      try {
        receiveChatMessage(JSON.parse(e.newValue));
      } catch (_) {}
    } else if (e.key?.startsWith(CALL_STATE_PREFIX) && e.newValue) {
      try { storeCall(JSON.parse(e.newValue), false); } catch (_) {}
    }
  });
}

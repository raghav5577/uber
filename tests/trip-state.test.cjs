const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { buildSync } = require('../frontend/node_modules/esbuild');

const source = buildSync({
  stdin: {
    contents: "export * from './auth.js'; export * from './api.js'; export * from './tripState.js'; export * from './tripComms.js';",
    resolveDir: resolve(__dirname, '../frontend/src/services')
  },
  bundle: true,
  write: false,
  format: 'cjs',
  define: { 'import.meta.env': '{}' }
}).outputFiles[0].text;

function browser(fetch = async () => { throw new Error('offline'); }) {
  const window = Object.assign(new EventTarget(), { location: { protocol: 'http:' } });
  const entries = new Map();
  const localStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: (key) => entries.delete(key)
  };
  const module = { exports: {} };
  new Function('module', 'exports', 'window', 'localStorage', 'fetch', source)(
    module, module.exports, window, localStorage, fetch
  );
  return { ...module.exports, localStorage, window };
}

test('late snapshots and storage events cannot restore a closed trip or overwrite a newer booking', () => {
  const state = browser();
  const first = {
    id: 'trip-1', riderId: 'rider-1', driverId: 'driver-1', status: 'in_progress',
    pin: '1234', fare: 100, createdAt: '2025-09-23T10:02:00Z', updatedAt: '2025-09-23T10:10:00Z'
  };
  const next = {
    id: 'trip-2', riderId: 'rider-1', driverId: null, status: 'searching',
    pin: '9876', createdAt: '2025-09-23T10:20:00Z'
  };
  state.localStorage.setItem('uber_active_trip', JSON.stringify(first));
  assert.equal(state.getActiveTrip('rider-1'), null);
  state.saveActiveTrip(first);
  state.saveActiveTrip({ ...first, status: 'accepted' });
  assert.equal(state.getActiveTrip('rider-1').status, 'in_progress');
  state.saveActiveTrip(next);
  assert.equal(state.saveActiveTrip(first), null);
  state.saveActiveTrip({ ...first, status: 'completed' });
  assert.equal(state.isLocallyClosedTrip(first.id), true);
  assert.equal(state.saveActiveTrip(first), null);
  state.saveActiveTrip(null, first.id);
  assert.deepEqual(state.getActiveTrip('rider-1'), next);
  assert.equal(state.getActiveTrip('driver-1'), null);
  assert.equal(state.getActiveTrip('another-rider'), null);
  assert.equal(state.matchesRider({ ...next, riderEmail: 'same@example.test' }, {
    id: 'another-rider', email: 'same@example.test'
  }), false);
  assert.deepEqual(state.mergeTripSnapshot(first, next), next);
  state.addRideToHistory({ ...first, status: 'completed' });
  state.addRideToHistory({ ...first, status: 'completed' });
  assert.equal(state.getRideHistory('rider-1').length, 1);
  assert.equal(state.localStorage.getItem('uber_driver_earnings_overrides'), null);
});

test('a pre-completion API poll cannot apply after completion has committed', async () => {
  const requests = [];
  const state = browser((url, options) => new Promise((resolve) => requests.push({ url, options, resolve })));
  const poll = state.fetchRemoteActiveTrips();
  assert.equal(state.fetchRemoteActiveTrips(), poll);
  const completion = state.updateRemoteActiveTrip('trip-1', { status: 'completed', driverId: 'driver-1' });
  requests[1].resolve(Response.json({ trip: { id: 'trip-1', status: 'completed' } }));
  assert.equal((await completion).trip.status, 'completed');
  requests[0].resolve(Response.json({ trips: [{ id: 'trip-1', status: 'in_progress' }] }));
  assert.equal(await poll, null);
  const newPoll = state.fetchRemoteActiveTrips();
  requests[2].resolve(Response.json({ trips: [] }));
  assert.deepEqual(await newPoll, []);
});

test('completion recovers a committed trip when the response was lost', async () => {
  const active = { id: 'trip-1', driverId: 'driver-1', status: 'in_progress' };
  const completed = { ...active, status: 'completed' };
  const calls = [];
  const state = browser(async (url, options) => {
    calls.push({ url, method: options.method, body: options.body });
    if (options.method === 'PATCH') throw new Error('response lost');
    return Response.json({ trip: completed });
  });

  assert.deepEqual(await state.completeFleetTrip(active), completed);
  assert.deepEqual(calls.map(({ method }) => method), ['PATCH', undefined]);
  assert.ok(calls.every(({ url }) => url.endsWith('/fleet/active-trips/trip-1')));
  assert.deepEqual(JSON.parse(calls[0].body), { status: 'completed', driverId: 'driver-1' });
});

test('completion reports a backend rejection and checks the exact trip', async () => {
  const active = { id: 'trip-1', driverId: 'driver-1', status: 'in_progress' };
  const state = browser(async (_url, options) => {
    if (options.method === 'PATCH') return Response.json({ error: 'Trip changed' }, { status: 409 });
    return Response.json({ trip: { ...active, id: 'trip-2', status: 'completed' } });
  });

  await assert.rejects(state.completeFleetTrip(active), { message: 'Trip changed' });
});

test('polling and duplicate signals cannot hide, downgrade, or reopen a call', () => {
  const state = browser();
  const changes = [];
  state.window.addEventListener('uber_call_state_changed', (event) => changes.push(event.detail.status));
  const trip = { id: 'trip-1', status: 'in_progress' };
  const call = { rideId: trip.id, callId: 'call-1', startedAt: 50, status: 'ringing',
    callerId: 'rider-1', callerRole: 'rider', targetId: 'driver-1', targetRole: 'driver' };
  state.reconcileTripCall({ ...trip, callState: call });
  state.reconcileTripCall({ ...trip, callState: null });
  state.reconcileTripCall({ ...trip, callState: call });
  state.refreshTripCall({ type: 'CALL_CONNECTED', rideId: trip.id }, trip.id);
  assert.equal(state.getTripCall(trip.id).status, 'ringing');
  assert.equal(state.isCallForEntity(call, trip.id, 'driver-1', 'driver'), true);
  assert.equal(state.isCallForEntity(call, 'trip-2', 'driver-1', 'driver'), false);
  assert.equal(state.isCallForEntity(call, trip.id, 'driver-2', 'driver'), false);
  state.reconcileTripCall({ ...trip, callState: { ...call, status: 'connected' } });
  state.reconcileTripCall({ ...trip, callState: call });
  state.reconcileTripCall({ ...trip, callState: { ...call, status: 'ended' } });
  state.reconcileTripCall({ ...trip, callState: { ...call, status: 'connected' } });
  assert.deepEqual(changes, ['ringing', 'connected', 'ended']);
  state.reconcileTripCall({ ...trip, callState: { ...call, callId: 'new-call', startedAt: 51 } });
  state.reconcileTripCall({ ...trip, callState: { ...call, status: 'ended' } });
  assert.equal(state.getTripCall(trip.id).status, 'ringing');
  state.reconcileTripCall({ ...trip, status: 'completed' });
  assert.equal(state.getTripCall(trip.id).status, 'ended');
});

test('call actions publish the persisted state after the server accepts them', async () => {
  const requests = [];
  const state = browser((_url, options) => new Promise((resolve) => requests.push({ options, resolve })));
  const updates = [];
  state.window.addEventListener('uber_call_state_changed', (event) => updates.push(event.detail.status));

  const started = state.initiateVoiceCall({
    rideId: 'trip-1', callerId: 'rider-1', callerRole: 'rider', targetId: 'driver-1'
  });
  assert.deepEqual(updates, []);
  const call = JSON.parse(requests[0].options.body);
  requests[0].resolve(Response.json({ callState: call }));
  await started;
  assert.deepEqual(updates, ['ringing']);

  const accepted = state.acceptVoiceCall({ rideId: 'trip-1', targetId: 'rider-1' });
  requests[1].resolve(Response.json({ callState: JSON.parse(requests[1].options.body) }));
  await accepted;
  state.reconcileTripCall({ id: 'trip-1', status: 'in_progress', callState: call });

  const ended = state.endVoiceCall({ rideId: 'trip-1', targetId: 'driver-1' });
  requests[2].resolve(Response.json({ callState: JSON.parse(requests[2].options.body) }));
  await ended;
  assert.deepEqual(updates, ['ringing', 'connected', 'ended']);
});

test('the first incoming call is available before the recipient trip view subscribes', async () => {
  const call = { rideId: 'ride-1', callId: 'call-1', startedAt: 100, status: 'ringing',
    callerId: 'rider-1', callerRole: 'rider', targetId: 'driver-1', targetRole: 'driver' };
  const receiver = browser();
  receiver.refreshTripCall({ type: 'TRIP_CALL_STATE', data: { rideId: call.rideId, callState: call } });
  receiver.reconcileTripCall({ id: call.rideId, status: 'accepted', callState: null });
  assert.equal(receiver.isCallForEntity(
    receiver.getTripCall(call.rideId), call.rideId, 'driver-1', 'driver'
  ), true);

  const reconnectingReceiver = browser(async (url) => {
    assert.ok(url.endsWith('/fleet/active-trips/ride-1'));
    return Response.json({ trip: { id: call.rideId, status: 'accepted', callState: call } });
  });
  await reconnectingReceiver.refreshTripCall({ type: 'CONNECTED' }, call.rideId);
  assert.deepEqual(reconnectingReceiver.getTripCall(call.rideId), call);
});

test('each trip participant sees only their unread incoming messages and duplicate delivery is silent', () => {
  const state = browser();
  const notices = [];
  state.window.addEventListener('uber_chat_message', (event) => notices.push(event.detail.id));
  const rideId = 'ride-1';
  const rider = { rideId, userId: 'rider-1', peerId: 'driver-1', role: 'rider' };
  const driver = { rideId, userId: 'driver-1', peerId: 'rider-1', role: 'driver' };
  const first = { id: 'rider-message', rideId, fromRole: 'rider', senderId: rider.userId,
    targetId: driver.userId, text: 'I am at the main entrance.' };
  const reply = { id: 'driver-message', rideId, fromRole: 'driver', senderId: driver.userId,
    targetId: rider.userId, text: 'I am pulling up now.' };

  assert.equal(state.receiveChatMessage(first), true);
  const duplicate = Object.assign(new Event('storage'), {
    key: 'uber_chat_broadcast', newValue: JSON.stringify(first)
  });
  state.window.dispatchEvent(duplicate);
  assert.equal(state.receiveChatMessage(reply), true);
  assert.equal(state.receiveChatMessage(reply), false);
  assert.deepEqual(notices, [first.id, reply.id]);

  const thread = state.getChatHistory(rideId);
  assert.equal(state.getUnreadTripMessageCount(thread, null, rider), 1);
  assert.equal(state.getUnreadTripMessageCount(thread, null, driver), 1);
  assert.equal(state.getUnreadTripMessageCount(thread, reply.id, rider), 0);
  assert.equal(state.getUnreadTripMessageCount(thread, first.id, driver), 0);
  assert.equal(state.getUnreadTripMessageCount(thread, null, { ...driver, rideId: 'different' }), 0);
  assert.equal(state.getUnreadTripMessageCount(thread, null, { ...driver, peerId: 'stranger' }), 0);
});

test('polling the same route preserves the animation dependency', () => {
  const { retainTripRoute } = browser();
  const route = [[28.45, 77.58], [28.46, 77.57]];
  const snapshot = JSON.parse(JSON.stringify(route));
  assert.equal(retainTripRoute(route, snapshot), route);
  assert.equal(retainTripRoute(route, []), route);
  snapshot[1][0] = 28.47;
  assert.equal(retainTripRoute(route, snapshot), snapshot);
});

test('a second device joining mid-trip uses the same waypoint as the first', async () => {
  const trackingStartedAt = '2026-11-30T04:00:00.000Z';
  const start = Date.parse(trackingStartedAt);
  let serverTime = start;
  const response = async () => Response.json({
    trips: [{ id: 'shared-trip', status: 'in_progress', trackingStartedAt }],
    serverTime
  });
  const laptop = browser(response);
  const phone = browser(response);

  const [first] = await laptop.fetchRemoteActiveTrips();
  assert.equal(laptop.getTripRouteStep(first.trackingStartedAt, laptop.getFleetTime()), 0);
  serverTime += 8 * laptop.TRIP_ROUTE_STEP_MS + 100;
  const [[existing], [joined]] = await Promise.all([
    laptop.fetchRemoteActiveTrips(), phone.fetchRemoteActiveTrips()
  ]);
  const onLaptop = laptop.getTripRouteStep(existing.trackingStartedAt, laptop.getFleetTime());
  const onPhone = phone.getTripRouteStep(joined.trackingStartedAt, phone.getFleetTime());
  assert.equal(onLaptop, 8);
  assert.equal(onPhone, onLaptop);
  assert.equal(phone.getTripRouteStep(null, phone.getFleetTime()), null);
});

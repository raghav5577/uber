const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { EventEmitter, once } = require('node:events');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { Pool } = require('../ride-service/node_modules/pg');

const testUrl = process.env.TRIP_TEST_DATABASE_URL;
const sql = (name) => readFileSync(resolve(__dirname, '../ride-service/db', name), 'utf8');

test('trip lifecycle on PostgreSQL through gateway and ride-service', async (t) => {
  assert.ok(testUrl, 'Set TRIP_TEST_DATABASE_URL to a disposable PostgreSQL database');
  const name = 'trip_test_' + randomUUID().replaceAll('-', '');
  const database = new Pool({ connectionString: testUrl });
  await database.query(`CREATE SCHEMA ${name}`);
  const url = new URL(testUrl);
  url.searchParams.set('options', '-csearch_path=' + name);
  process.env.DATABASE_URL = url.toString();
  process.env.DB_SSL = 'false';

  const { pool } = require('../ride-service/src/config/db');
  const { pool: gatewayPool } = require('../gateway/src/config/db');
  const redisFile = require.resolve('../gateway/src/config/redis');
  const events = [];
  const subscriber = Object.assign(new EventEmitter(), {
    subscribe: async () => {},
    unsubscribe: async () => {}
  });
  require.cache[redisFile] = { exports: { subscriber, publisher: {
    publish: async (channel, payload) => {
      events.push({ channel, ...JSON.parse(payload) });
      subscriber.emit('message', channel, payload);
    }
  } } };
  const rideNotifyFile = require.resolve('../ride-service/src/utils/notify');
  require.cache[rideNotifyFile] = { exports: Object.assign(() => {}, { releaseDriverOffer() {} }) };
  const rabbitFile = require.resolve('../ride-service/src/config/rabbitmq');
  require.cache[rabbitFile] = { exports: { publishRideRequested: async () => true } };

  let server;
  const sockets = [];
  t.after(async () => {
    sockets.forEach((socket) => socket.terminate());
    if (server) await new Promise((done) => server.close(done));
    await Promise.all([pool.end(), gatewayPool.end()]);
    await database.query(`DROP SCHEMA ${name} CASCADE`);
    await database.end();
  });

  await pool.query(sql('schema.sql'));
  const migration = sql('trip-lifecycle.sql');
  // Create the pre-migration shape without the reconciliation or triggers.
  await pool.query(migration.split('LOCK TABLE rides')[0]);
  await pool.query(`
    INSERT INTO drivers (id, status, today_earnings, today_trips, trips) VALUES
      ('a', 'inRide', 70, 2, 10), ('b', 'inRide', 40, 1, 5),
      ('c', 'inRide', 20, 1, 3), ('d', 'offline', 0, 0, 0);
    INSERT INTO active_trips (id, rider_id, driver_id, status, fare, pin, source, destination, created_at, rider_payment) VALUES
      ('kept', 'old-rider', 'a', 'in_progress', 45, '1234', '{}', '{}', now() - interval '4 hours', null),
      ('duplicate', 'old-rider', 'b', 'accepted', 45, '1590', '{}', '{}', now(), null),
      ('old-receipt', 'another-rider', 'b', 'completed', 40, '1590', '{}', '{}', now(), '{"method":"cash"}'),
      ('expired', 'expired-rider', null, 'searching', 1, '1234', '{}', '{}', now() - interval '4 hours', null);
  `);
  const fare = require('../ride-service/src/models/rideModel');
  const rideService = require('../ride-service/src/services/rideService');
  const legacyMirror = await fare.create({ riderId: 'old-rider', fare: 45, eta: 2, source: {}, destination: {} });
  await pool.query(`
    UPDATE rides SET status = 'accepted', driver_id = 'c' WHERE id = $1;
  `, [legacyMirror.id]);
  await pool.query(`UPDATE active_trips SET id = $1 WHERE id = 'kept'`, [legacyMirror.id]);
  const migrate = require('../ride-service/src/config/migrate');
  await migrate(1);
  await migrate(1);

  const app = require('../gateway/src/app');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  require('../gateway/src/realtime/webSocketServer').initWebSocketServer(server);
  const WebSocket = require('../gateway/node_modules/ws');
  const jwt = require('../gateway/node_modules/jsonwebtoken');
  const messages = { rider: [], driver: [], other: [] };
  const connect = async (id, role, inbox) => {
    const token = jwt.sign({ sub: id, role }, process.env.JWT_SECRET || 'dev-jwt-secret-change-me');
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?token=${token}`);
    sockets.push(socket);
    socket.on('message', (event) => inbox.push(JSON.parse(event)));
    await once(socket, 'message');
    return socket;
  };
  const http = async (path, method = 'GET', body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/fleet${path}`, {
      method,
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
    });
    return { status: res.status, body: await res.json() };
  };
  const open = () => http('/active-trips');
  const get = (id) => http('/active-trips/' + id);
  const booking = (id, riderId, pin = '4217') => ({ id, riderId, pin, fare: 110.25, source: {}, destination: {} });
  const create = (id, riderId, pin) => http('/active-trips', 'POST', booking(id, riderId, pin));
  const change = (id, status, driverId, pin, fields) =>
    http('/active-trips/' + id, 'PATCH', { status, driverId, pin, ...fields });
  const driver = async (id) => (await http('/drivers/' + id)).body.driver;

  assert.deepEqual((await open()).body.trips.map((trip) => trip.id), [legacyMirror.id]);
  assert.equal((await get('duplicate')).body.trip.status, 'cancelled');
  assert.equal((await get('expired')).body.trip.status, 'cancelled');
  assert.deepEqual((await get('old-receipt')).body.trip.riderPayment, { method: 'cash' });
  assert.equal((await fare.findById(legacyMirror.id)).status, 'cancelled');
  assert.equal((await driver('a')).status, 'inRide');
  assert.equal((await driver('b')).status, 'available');
  assert.equal((await driver('c')).status, 'available');
  assert.equal((await driver('d')).status, 'offline');
  assert.equal(Number((await driver('b')).todayEarnings), 40);

  await Promise.all([create('driver-race-1', 'race-rider-1'), create('driver-race-2', 'race-rider-2')]);
  const competingTrips = await Promise.all([
    change('driver-race-1', 'accepted', 'c'),
    change('driver-race-2', 'accepted', 'c')
  ]);
  assert.deepEqual(competingTrips.map((result) => result.status).sort(), [200, 409]);
  await Promise.all([
    http('/active-trips/driver-race-1', 'DELETE'),
    http('/active-trips/driver-race-2', 'DELETE')
  ]);
  assert.equal((await driver('c')).status, 'available');

  await connect('r1', 'rider', messages.rider);
  await connect('unrelated', 'rider', messages.other);
  const duplicates = await Promise.all([create('candidate-1', 'r1'), create('candidate-2', 'r1')]);
  assert.deepEqual(duplicates.map((result) => result.status).sort(), [201, 409]);
  const trip = duplicates.find((result) => result.status === 201).body.trip;
  const competingDrivers = await Promise.all([change(trip.id, 'accepted', 'b'), change(trip.id, 'accepted', 'c')]);
  assert.deepEqual(competingDrivers.map((result) => result.status).sort(), [200, 409]);
  const winner = competingDrivers.find((result) => result.status === 200).body.trip.driverId;
  const loser = winner === 'b' ? 'c' : 'b';
  const baseline = await driver(winner);
  const driverSocket = await connect(winner, 'driver', messages.driver);
  const subscription = once(driverSocket, 'message');
  // These messages did not go through a committed transition and must be ignored.
  driverSocket.send(JSON.stringify({ type: 'RIDE_COMPLETED', rideId: trip.id, riderId: 'r1' }));
  driverSocket.send(JSON.stringify({ action: 'SUBSCRIBE_RIDE', rideId: trip.id }));
  const [message] = await subscription;
  assert.equal(JSON.parse(message).type, 'SUBSCRIBED');
  assert.equal(events.some((event) => event.type === 'RIDE_COMPLETED'), false);
  assert.equal(baseline.status, 'inRide');
  assert.equal((await driver(loser)).status, 'available');
  assert.equal((await http('/drivers/' + winner, 'PATCH', { status: 'offline' })).status, 409);

  assert.equal((await create('another', 'r2')).status, 201);
  assert.equal((await change('another', 'accepted', winner)).status, 409);
  assert.equal((await change('another', 'accepted', 'd')).status, 409);

  const quote = await fare.create({ riderId: 'r1', fare: 20, eta: 2, source: {}, destination: {} });
  await assert.rejects(rideService.requestRide('r1', quote.id), { status: 409 });
  const legacy = await fare.create({ riderId: 'legacy-rider', fare: 20, eta: 2, source: {}, destination: {} });
  await rideService.requestRide('legacy-rider', legacy.id);
  assert.equal((await create('fleet-duplicate', 'legacy-rider')).status, 409);
  await assert.rejects(rideService.internalUpdate(legacy.id, { driverId: winner, expectedDriverId: null }), { status: 409 });
  await rideService.internalUpdate(legacy.id, { driverId: loser, expectedDriverId: null });
  await assert.rejects(rideService.internalUpdate(legacy.id, {
    driverId: null, expectedDriverId: loser, expiredOnly: true
  }), { status: 409 });
  const legacyRace = await Promise.allSettled([
    rideService.respond(legacy.id, loser, 'accept'),
    rideService.internalUpdate(legacy.id, { driverId: null, expectedDriverId: loser })
  ]);
  assert.equal(legacyRace.filter((result) => result.status === 'fulfilled').length, 1);
  if ((await fare.findById(legacy.id)).status === 'requested') {
    await rideService.internalUpdate(legacy.id, { driverId: loser, expectedDriverId: null });
    await rideService.respond(legacy.id, loser, 'accept');
  }
  await assert.rejects(rideService.internalUpdate(legacy.id, { driverId: null, expectedDriverId: loser }), { status: 409 });
  const oldLegacyBalance = await driver(loser);
  await Promise.all([rideService.complete(legacy.id, loser), rideService.complete(legacy.id, loser)]);
  assert.equal((await driver(loser)).trips, oldLegacyBalance.trips + 1);

  assert.equal((await change(trip.id, 'completed', winner)).status, 409);
  assert.equal((await change(trip.id, 'arrived', winner)).status, 200);
  assert.equal((await change(trip.id, 'in_progress', winner, '0000')).status, 409);
  const started = await change(trip.id, 'in_progress', winner, '4217');
  assert.equal(started.status, 200);
  const trackingStartedAt = started.body.trip.trackingStartedAt;
  assert.ok(Number.isFinite(Date.parse(trackingStartedAt)));
  const snapshot = (await open()).body;
  assert.equal(snapshot.trips.find((row) => row.id === trip.id).trackingStartedAt, trackingStartedAt);
  assert.ok(snapshot.serverTime >= Date.parse(trackingStartedAt));
  assert.equal((await change(trip.id, 'in_progress', winner, '4217')).body.trip.trackingStartedAt, trackingStartedAt);
  const ringing = {
    rideId: trip.id, callId: 'first-call', status: 'ringing', startedAt: 100,
    callerRole: 'rider', callerId: 'r1', targetRole: 'driver', targetId: winner
  };
  const call = (event) => http('/active-trips/' + trip.id + '/call', 'POST', event);
  assert.equal((await call({ ...ringing, targetId: loser })).status, 409);
  assert.deepEqual((await call(ringing)).body.callState, ringing);
  assert.equal((await get(trip.id)).body.trip.trackingStartedAt, trackingStartedAt);
  assert.ok(events.some((event) => event.channel === 'user:' + winner &&
    event.type === 'TRIP_CALL_STATE' && event.data.callState.callId === ringing.callId));
  assert.ok(events.some((event) => event.channel === 'user:r1' &&
    event.type === 'TRIP_CALL_STATE' && event.data.callState.callId === ringing.callId));
  assert.equal((await call({ ...ringing, status: 'connected' })).status, 200);
  assert.equal((await call(ringing)).status, 409);
  assert.equal((await call({ ...ringing, status: 'ended' })).status, 200);
  assert.equal((await call({ ...ringing, status: 'connected' })).status, 409);
  assert.equal((await call({ ...ringing, callId: 'second-call', startedAt: 101 })).status, 200);
  assert.equal((await call({ ...ringing, status: 'ended' })).status, 409);
  assert.equal((await get(trip.id)).body.trip.callState.callId, 'second-call');
  const completions = await Promise.all(Array.from({ length: 4 }, () =>
    change(trip.id, 'completed', winner, null, { fare: 9000 })
  ));
  assert.ok(completions.every((response) => response.status === 200));
  assert.equal(events.filter((event) => event.type === 'RIDE_COMPLETED' && event.channel === 'user:r1').length, 1);
  assert.equal(messages.rider.some((event) => event.type === 'RIDE_COMPLETED' && event.data.rideId === trip.id), true);
  assert.equal(messages.other.some((event) => event.type === 'RIDE_COMPLETED'), false);
  assert.equal((await open()).body.trips.some((row) => row.id === trip.id), false);
  assert.equal((await get(trip.id)).body.trip.status, 'completed');
  assert.equal((await get(trip.id)).body.trip.callState, null);
  assert.equal(await change(trip.id, 'accepted', loser).then((result) => result.status), 409);
  assert.equal((await create(trip.id, 'r1', '1234')).status, 409);
  await assert.rejects(pool.query(`DELETE FROM active_trips WHERE id = $1`, [trip.id]), { code: '23514' });

  assert.equal((await create('new', 'r1', '9812')).status, 201);
  assert.equal((await get('new')).body.trip.pin, '9812');
  assert.equal((await get('new')).body.trip.driverId, null);
  assert.equal((await change('new', 'accepted', winner)).status, 200);

  const settle = (role, participantId, payment) =>
    http('/active-trips/' + trip.id + '/settle', 'POST', { role, participantId, payment });
  const first = await settle('rider', 'r1', { method: 'cash', tip: 25 });
  const second = await settle('rider', 'r1', { method: 'card', tip: 50 });
  assert.equal(second.body.trip.riderSettledAt, first.body.trip.riderSettledAt);
  assert.deepEqual(second.body.trip.riderPayment, { method: 'cash', tip: 25 });
  const driverSettlements = await Promise.all([settle('driver', winner), settle('driver', winner)]);
  assert.ok(driverSettlements[0].body.trip.driverSettledAt);
  assert.equal(driverSettlements[0].body.trip.driverSettledAt, driverSettlements[1].body.trip.driverSettledAt);
  assert.equal((await settle('driver', loser)).status, 409);
  await change(trip.id, 'completed', winner);
  const after = await driver(winner);
  assert.equal(after.status, 'inRide');
  assert.equal(after.trips, baseline.trips + 1);
  assert.equal(after.todayTrips, baseline.todayTrips + 1);
  assert.equal(Number(after.todayEarnings), Number(baseline.todayEarnings) + 110.25);
  assert.equal((await http('/drivers/' + winner + '/credit-trip', 'POST', { fare: 9000 })).status, 400);

  await http('/active-trips/new', 'DELETE');
  assert.equal((await get('new')).body.trip.status, 'cancelled');
  assert.equal((await driver(winner)).status, 'available');
  assert.equal((await create('new', 'r1', '8547')).status, 409);

  const stalled = await fare.create({ riderId: 'stalled-rider', fare: 20, eta: 2, source: {}, destination: {} });
  await rideService.requestRide('stalled-rider', stalled.id);
  await rideService.internalUpdate(stalled.id, { driverId: winner, expectedDriverId: null });
  await pool.query(`UPDATE rides SET offer_expires_at = now() - interval '1 second' WHERE id = $1`, [stalled.id]);
  assert.ok((await fare.findStalledSearches()).some((entry) => entry.id === stalled.id));
  await assert.rejects(rideService.respond(stalled.id, winner, 'accept'), { status: 409 });
  const matchingPath = '../matching-service/src/';
  const stub = (path, exports) => { require.cache[require.resolve(matchingPath + path)] = { exports }; };
  const declines = new Set();
  stub('models/declinedDriversModel', {
    add: async (_rideId, driverId) => declines.add(driverId),
    all: async () => declines
  });
  const releases = [];
  stub('models/offerLockModel', { release: async (...args) => releases.push(args) });
  stub('clients/locationClient', { nearbyDrivers: async () => ({ drivers: [] }) });
  stub('utils/notify', () => {});
  stub('clients/rideClient', {
    getRide: async (id) => require('../ride-service/src/views/rideView').present(await fare.findById(id)),
    assignDriver: (id, driverId, expectedDriverId, expiredOnly) =>
      rideService.internalUpdate(id, { driverId, expectedDriverId, expiredOnly }),
    markNoDriverFound: (id) =>
      rideService.internalUpdate(id, { driverId: null, expectedDriverId: null, status: 'no-driver-found' })
  });
  const matching = require(matchingPath + 'services/matchingService');
  await matching.findAndOffer(stalled.id);
  assert.equal((await fare.findById(stalled.id)).status, 'no-driver-found');
  assert.deepEqual(releases, [[winner, stalled.id]]);
  await matching.findAndOffer(stalled.id);
  assert.equal(releases.length, 1);
});

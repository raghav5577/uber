const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const { publisher, subscriber } = require('../config/redis');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-jwt-secret-change-me';

// Maps userId -> Set of active WebSocket connections
const userSockets = new Map();

function initWebSocketServer(httpServer) {
    const wss = new WebSocketServer({ noServer: true });

    // Handle HTTP -> WebSocket protocol upgrade
    httpServer.on('upgrade', (req, socket, head) => {
        // Only handle upgrades on /ws
        const url = new URL(req.url, `http://${req.headers.host}`);
        if (url.pathname !== '/ws') {
            return;
        }

        const token = url.searchParams.get('token');
        if (!token) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
        }

        try {
            const payload = jwt.verify(token, JWT_SECRET);
            req.user = { id: String(payload.sub), role: String(payload.role) };

            wss.handleUpgrade(req, socket, head, (ws) => {
                wss.emit('connection', ws, req);
            });
        } catch {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
        }
    });

    // Client connected
    wss.on('connection', (ws, req) => {
        const { id: userId, role } = req.user;
        console.log(`[ws] Client connected: user=${userId} (${role})`);

        if (!userSockets.has(userId)) {
            userSockets.set(userId, new Set());
            // Subscribe to Redis channel for this user
            subscriber.subscribe(`user:${userId}`).catch(console.error);
        }
        userSockets.get(userId).add(ws);

        // Send welcome confirmation
        ws.send(JSON.stringify({
            type: 'CONNECTED',
            data: { userId, role, message: 'Real-time WebSocket connected successfully' }
        }));

        // Allow client to join ride-specific room or publish real-time events
        ws.on('message', async (raw) => {
            try {
                const msg = JSON.parse(raw);
                if (msg.action === 'SUBSCRIBE_RIDE' && msg.rideId) {
                    subscriber.subscribe(`ride:${msg.rideId}`).catch(console.error);
                    ws.send(JSON.stringify({ type: 'SUBSCRIBED', rideId: msg.rideId }));
                }

                // Chat message exchange between rider and driver
                if (msg.type === 'CHAT_MESSAGE') {
                    const { targetId, rideId } = msg;
                    const eventPayload = {
                        type: 'CHAT_MESSAGE',
                        rideId,
                        fromRole: msg.fromRole || role,
                        senderId: userId,
                        senderName: msg.senderName || (role === 'rider' ? 'Rider' : 'Driver'),
                        targetId,
                        text: msg.text,
                        timestamp: msg.timestamp || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    };
                    const jsonPayload = JSON.stringify(eventPayload);

                    if (targetId) {
                        await publisher.publish(`user:${targetId}`, jsonPayload).catch(() => {});
                        if (userSockets.has(targetId)) {
                            for (const targetWs of userSockets.get(targetId)) {
                                if (targetWs.readyState === ws.OPEN) {
                                    targetWs.send(jsonPayload);
                                }
                            }
                        }
                    }

                    if (rideId) {
                        await publisher.publish(`ride:${rideId}`, jsonPayload).catch(() => {});
                    }
                }

                // In-App Call Signaling: Initiate Call
                if (msg.type === 'CALL_INITIATE') {
                    const { targetId, rideId } = msg;
                    const callPayload = JSON.stringify({
                        type: 'INCOMING_CALL',
                        rideId,
                        callerId: userId,
                        callerRole: msg.callerRole || role,
                        callerName: msg.callerName || (role === 'rider' ? 'Rider' : 'Driver'),
                        callerPhone: msg.callerPhone || '+91 98100 11223',
                        callerVehicle: msg.callerVehicle || '',
                        targetId
                    });

                    if (targetId) {
                        await publisher.publish(`user:${targetId}`, callPayload).catch(() => {});
                        if (userSockets.has(targetId)) {
                            for (const targetWs of userSockets.get(targetId)) {
                                if (targetWs.readyState === ws.OPEN) {
                                    targetWs.send(callPayload);
                                }
                            }
                        }
                    }
                }

                // In-App Call Signaling: Accept Call
                if (msg.type === 'CALL_ACCEPT') {
                    const { targetId, rideId } = msg;
                    const acceptPayload = JSON.stringify({
                        type: 'CALL_CONNECTED',
                        rideId,
                        acceptedBy: userId,
                        targetId
                    });

                    if (targetId) {
                        await publisher.publish(`user:${targetId}`, acceptPayload).catch(() => {});
                        if (userSockets.has(targetId)) {
                            for (const targetWs of userSockets.get(targetId)) {
                                if (targetWs.readyState === ws.OPEN) {
                                    targetWs.send(acceptPayload);
                                }
                            }
                        }
                    }
                }

                // In-App Call Signaling: End or Decline Call
                if (msg.type === 'CALL_END' || msg.type === 'CALL_DECLINE') {
                    const { targetId, rideId } = msg;
                    const endPayload = JSON.stringify({
                        type: 'CALL_ENDED',
                        rideId,
                        endedBy: userId,
                        reason: msg.type === 'CALL_DECLINE' ? 'declined' : 'completed',
                        targetId
                    });

                    if (targetId) {
                        await publisher.publish(`user:${targetId}`, endPayload).catch(() => {});
                        if (userSockets.has(targetId)) {
                            for (const targetWs of userSockets.get(targetId)) {
                                if (targetWs.readyState === ws.OPEN) {
                                    targetWs.send(endPayload);
                                }
                            }
                        }
                    }
                }

                // Driver starts ride via OTP verification
                if (msg.type === 'START_RIDE' || msg.type === 'TRIP_STARTED' || msg.action === 'START_RIDE') {
                    const targetRiderId = msg.riderId || msg.data?.riderId || msg.data?.rider_id;
                    const rideId = msg.rideId || msg.data?.rideId || msg.data?.id;
                    const eventPayload = {
                        type: 'TRIP_STARTED',
                        data: {
                            ...(msg.data || {}),
                            status: 'in_progress',
                            driverId: userId,
                            rideId: rideId,
                            timestamp: new Date().toISOString()
                        }
                    };
                    const jsonPayload = JSON.stringify(eventPayload);

                    if (targetRiderId) {
                        await publisher.publish(`user:${targetRiderId}`, jsonPayload).catch(console.error);
                    }
                    if (rideId) {
                        await publisher.publish(`ride:${rideId}`, jsonPayload).catch(console.error);
                    }

                    // Directly deliver to connected rider WebSocket(s) in this instance
                    if (targetRiderId && userSockets.has(targetRiderId)) {
                        const rSockets = userSockets.get(targetRiderId);
                        for (const rws of rSockets) {
                            if (rws.readyState === ws.OPEN) {
                                rws.send(jsonPayload);
                            }
                        }
                    }
                }

                // Driver completes ride
                if (msg.type === 'RIDE_COMPLETED') {
                    const targetRiderId = msg.riderId || msg.data?.riderId || msg.data?.rider_id;
                    const rideId = msg.rideId || msg.data?.rideId || msg.data?.id;
                    const eventPayload = {
                        type: 'RIDE_COMPLETED',
                        data: {
                            ...(msg.data || {}),
                            status: 'completed',
                            driverId: userId,
                            rideId: rideId,
                            fare: msg.fare || msg.data?.fare,
                            timestamp: new Date().toISOString()
                        }
                    };
                    const jsonPayload = JSON.stringify(eventPayload);

                    if (targetRiderId) {
                        await publisher.publish(`user:${targetRiderId}`, jsonPayload).catch(() => {});
                        if (userSockets.has(targetRiderId)) {
                            for (const rws of userSockets.get(targetRiderId)) {
                                if (rws.readyState === ws.OPEN) {
                                    rws.send(jsonPayload);
                                }
                            }
                        }
                    }
                    if (rideId) {
                        await publisher.publish(`ride:${rideId}`, jsonPayload).catch(() => {});
                    }
                }

                // Driver accepts ride
                if (msg.type === 'RIDE_ACCEPTED' || msg.type === 'RIDE_OFFER_ACCEPTED') {
                    const targetRiderId = msg.riderId || msg.data?.riderId || msg.data?.rider_id;
                    const rideId = msg.rideId || msg.data?.rideId || msg.data?.id;
                    const eventPayload = {
                        type: 'RIDE_ACCEPTED',
                        data: {
                            ...(msg.data || {}),
                            status: 'accepted',
                            driverId: userId,
                            rideId: rideId,
                            timestamp: new Date().toISOString()
                        }
                    };
                    const jsonPayload = JSON.stringify(eventPayload);

                    if (targetRiderId) {
                        await publisher.publish(`user:${targetRiderId}`, jsonPayload).catch(() => {});
                        if (userSockets.has(targetRiderId)) {
                            for (const rws of userSockets.get(targetRiderId)) {
                                if (rws.readyState === ws.OPEN) {
                                    rws.send(jsonPayload);
                                }
                            }
                        }
                    }
                    if (rideId) {
                        await publisher.publish(`ride:${rideId}`, jsonPayload).catch(() => {});
                    }
                }
            } catch (_) { }
        });

        // Cleanup on disconnect
        ws.on('close', () => {
            console.log(`[ws] Client disconnected: user=${userId}`);
            const sockets = userSockets.get(userId);
            if (sockets) {
                sockets.delete(ws);
                if (sockets.size === 0) {
                    userSockets.delete(userId);
                    subscriber.unsubscribe(`user:${userId}`).catch(console.error);
                }
            }
        });
    });

    // Listen for broadcasted events from microservices via Redis
    subscriber.on('message', (channel, message) => {
        try {
            const parsed = JSON.parse(message);

            // 1. User-specific message (e.g. user:driver_101)
            if (channel.startsWith('user:')) {
                const targetUserId = channel.replace('user:', '');
                const sockets = userSockets.get(targetUserId);
                if (sockets) {
                    for (const ws of sockets) {
                        if (ws.readyState === ws.OPEN) {
                            ws.send(JSON.stringify(parsed));
                        }
                    }
                }
            }

            // 2. Ride broadcast (e.g. ride:58a53e83-...)
            if (channel.startsWith('ride:')) {
                wss.clients.forEach((client) => {
                    if (client.readyState === client.OPEN) {
                        client.send(JSON.stringify(parsed));
                    }
                });
            }
        } catch (err) {
            console.error('[ws:redis] Error dispatching message:', err);
        }
    });

    return wss;
}

module.exports = {
    initWebSocketServer
};
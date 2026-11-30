const { WebSocketServer } = require('ws');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { publisher, subscriber } = require('../config/redis');
const { pool } = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-jwt-secret-change-me';

// Maps userId -> Set of active WebSocket connections
const userSockets = new Map();
const userSubscriptions = new Map();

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
            userSubscriptions.set(userId, subscriber.subscribe(`user:${userId}`).catch(console.error));
        }
        userSockets.get(userId).add(ws);

        // A client can request the latest call once its notification channel is ready.
        userSubscriptions.get(userId).then(() => {
            if (ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({ type: 'CONNECTED', data: { userId, role } }));
            }
        });

        const rideRooms = new Set();
        ws.rideRooms = rideRooms;

        // Allow client to join ride-specific room or publish real-time events
        ws.on('message', async (raw) => {
            try {
                const msg = JSON.parse(raw);
                if (msg.action === 'SUBSCRIBE_RIDE' && msg.rideId) {
                    const { rows } = await pool.query(
                        `SELECT 1 FROM trip_reservations
                         WHERE trip_id = $1 AND (rider_id = $2 OR driver_id = $2)`,
                        [msg.rideId, userId]
                    );
                    if (!rows.length) return;
                    const channel = `ride:${msg.rideId}`;
                    if (!rideRooms.has(channel)) {
                        rideRooms.add(channel);
                        await subscriber.subscribe(channel);
                    }
                    ws.send(JSON.stringify({ type: 'SUBSCRIBED', rideId: msg.rideId }));
                }

                // Chat message exchange between rider and driver
                if (msg.type === 'CHAT_MESSAGE') {
                    const { targetId, rideId, text } = msg;
                    if (typeof rideId !== 'string' || typeof targetId !== 'string' ||
                        typeof text !== 'string' || !text.trim() || !['rider', 'driver'].includes(role)) return;
                    const { rows } = await pool.query(
                        `SELECT 1 FROM trip_reservations WHERE trip_id = $1 AND
                         CASE $4::text WHEN 'rider' THEN rider_id = $2 AND driver_id = $3
                                      ELSE driver_id = $2 AND rider_id = $3 END`,
                        [rideId, userId, targetId, role]
                    );
                    if (!rows.length) return;

                    const eventPayload = {
                        type: 'CHAT_MESSAGE',
                        id: typeof msg.id === 'string' && msg.id ? msg.id : randomUUID(),
                        rideId,
                        fromRole: role,
                        senderId: userId,
                        senderName: msg.senderName || (role === 'rider' ? 'Rider' : 'Driver'),
                        targetId,
                        text: text.trim(),
                        timestamp: msg.timestamp || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    };
                    const jsonPayload = JSON.stringify(eventPayload);

                    await Promise.all(
                        [userId, targetId].map((id) => publisher.publish(`user:${id}`, jsonPayload))
                    );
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
                    }
                }

            } catch (_) { }
        });

        // Cleanup on disconnect
        ws.on('close', () => {
            for (const channel of rideRooms) {
                if (![...wss.clients].some((client) => client !== ws && client.rideRooms?.has(channel))) {
                    subscriber.unsubscribe(channel).catch(console.error);
                }
            }
            console.log(`[ws] Client disconnected: user=${userId}`);
            const sockets = userSockets.get(userId);
            if (sockets) {
                sockets.delete(ws);
                if (sockets.size === 0) {
                    userSockets.delete(userId);
                    userSubscriptions.delete(userId);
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
                    if (client.rideRooms?.has(channel) && client.readyState === client.OPEN) {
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

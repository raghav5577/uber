const amqp = require('amqplib');
const matchingService = require('../services/matchingService');

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const QUEUE_NAME = 'ride.match.queue';

async function startConsumer() {
    try {
        const conn = await amqp.connect(RABBITMQ_URL);
        conn.on('error', (err) => console.error('[matching-service:rabbitmq] Connection error:', err.message));
        conn.on('close', () => {
            console.warn('[matching-service:rabbitmq] Connection closed. Reconnecting in 3s...');
            setTimeout(startConsumer, 3000);
        });

        const channel = await conn.createChannel();
        await channel.assertQueue(QUEUE_NAME, { durable: true });

        // Fair dispatch: process 1 ride at a time per worker instance
        channel.prefetch(1);

        console.log(`[matching-service:rabbitmq] Consumer worker listening on queue: ${QUEUE_NAME}`);

        channel.consume(QUEUE_NAME, async (msg) => {
            if (!msg) return;

            try {
                const content = JSON.parse(msg.content.toString());
                console.log(`[matching-service:rabbitmq] Received ${content.event} -> rideId: ${content.rideId}`);

                if (content.rideId) {
                    // Trigger the matching engine loop
                    await matchingService.findAndOffer(content.rideId);
                }

                // Acknowledge message delivery
                channel.ack(msg);
            } catch (err) {
                console.error('[matching-service:rabbitmq] Error processing ride message:', err.message);
                // Reject message without re-queueing to prevent endless crash loops
                channel.nack(msg, false, false);
            }
        });
    } catch (err) {
        console.warn('[matching-service:rabbitmq] Broker connection failed, retrying in 3s...', err.message);
        setTimeout(startConsumer, 3000);
    }
}

module.exports = {
    startConsumer
};
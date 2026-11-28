// Automatically load root .env if running locally outside Docker
const path = require('path');
const fs = require('fs');
const envPath = path.resolve(__dirname, '../../.env');
if (fs.existsSync(envPath)) {
    try {
        process.loadEnvFile(envPath);
    } catch (_) {
        const content = fs.readFileSync(envPath, 'utf8');
        content.split('\n').forEach(line => {
            const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
            if (match) {
                const key = match[1];
                let value = match[2] || '';
                process.env[key] = value.trim().replace(/^['"]|['"]$/g, '');
            }
        });
    }
}

const http = require('http');
const app = require('./app');
const { initWebSocketServer } = require('./realtime/webSocketServer');
const { startDriverLocationSimulator } = require('./services/driverLocationSimulator');

const PORT = process.env.PORT || 3000;

process.on('unhandledRejection', (err) => {
    console.error('[gateway] unhandledRejection:', err);
});

// Create standard HTTP server wrapping Express
const server = http.createServer(app);

// Attach the WebSocket server
initWebSocketServer(server);

server.listen(PORT, () => {
    console.log(`[gateway] listening on :${PORT} (HTTP + WebSockets)`);
    startDriverLocationSimulator();
});
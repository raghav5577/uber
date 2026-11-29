const express = require('express');
const rateLimiter = require('./middleware/rateLimiter');
const authenticate = require('./middleware/authenticate');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Enable Cross-Origin Resource Sharing (CORS) for frontend clients
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, Cache-Control, Pragma');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Health check
app.get('/health', (_req, res) => res.json({ service: 'gateway', ok: true }));

// Global middleware pipeline
app.use(rateLimiter);
app.use('/auth', require('./routes/authRoutes')); // Public auth endpoints
app.use('/fleet', require('./routes/fleetRoutes')); // Fleet & user DB persistence endpoints
app.get('/users', require('./controllers/fleetController').getAllUsers); // Public users list endpoint
app.use(authenticate);                             // Everything below requires valid JWT
app.use(require('./routes/proxyRoutes'));           // Upstream reverse proxy
app.use(notFound);
app.use(errorHandler);

module.exports = app;
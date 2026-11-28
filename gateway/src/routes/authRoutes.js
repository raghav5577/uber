const router = require('express').Router();
const express = require('express');
const ctrl = require('../controllers/authController');

const jsonParser = express.json();

// Real PostgreSQL + Bcrypt Authentication Endpoints
router.post('/register', jsonParser, ctrl.register);
router.post('/login', jsonParser, ctrl.login);
router.get('/me', ctrl.me);

// Legacy/Dev Token Endpoint
router.post('/token', jsonParser, ctrl.issueDevToken);

module.exports = router;

const router = require('express').Router();
const express = require('express');
const ctrl = require('../controllers/fleetController');

const jsonParser = express.json();

// Fleet Drivers Database Persistence
router.get('/drivers', ctrl.getAllDrivers);
router.get('/drivers/:id', ctrl.getDriverById);
router.patch('/drivers/:id', jsonParser, ctrl.updateDriver);
router.post('/drivers/:id/credit-trip', jsonParser, ctrl.creditTrip);

// Fleet Riders Database Persistence
router.get('/riders', ctrl.getAllRiders);
router.patch('/riders/:id', jsonParser, ctrl.updateRider);

module.exports = router;

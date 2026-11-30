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

// Cross-Device Active Trips Persistence
router.get('/active-trips', ctrl.getAllActiveTrips);
router.get('/active-trips/:id', ctrl.getActiveTripById);
router.post('/active-trips/:id/settle', jsonParser, ctrl.settleActiveTrip);
router.post('/active-trips', jsonParser, ctrl.saveActiveTrip);
router.patch('/active-trips/:id', jsonParser, ctrl.updateActiveTrip);
router.delete('/active-trips/:id', ctrl.clearActiveTrip);

// Cross-Device Voice Call Signaling
router.post('/active-trips/:id/call', jsonParser, ctrl.setCallState);
router.delete('/active-trips/:id/call', ctrl.endCallState);

module.exports = router;

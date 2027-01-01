
//this file is responsible for handling the location service logic, including updating driver locations, finding nearby drivers, and removing driver locations from the database.
const driverLocation = require('../models/driverLocation');

async function updateLocation(driverId, lat,lng){
    return driverLocation.updateDriverLocation(driverId, lat, lng);
}
async function findNearby(lat,lng,radiusKm){
    return driverLocation.getNearbyDrivers(lat, lng, radiusKm);
}
async function removeDriver(driverId){
    return driverLocation.removeDriverLocation(driverId);
}
//update find and remove functions 

module.exports = {
    updateLocation,
    findNearby,
    removeDriver,
}
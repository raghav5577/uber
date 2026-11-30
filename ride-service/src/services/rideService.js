const rideModel = require('../models/rideModel');
const matchingClient = require('../clients/matchingClient');
const AppError = require('../utils/AppError');
const notify = require('../utils/notify');
const rabbitmq = require('../config/rabbitmq');
async function lifecycleChange(change) {
    try {
        return await change();
    } catch (err) {
        if (err.code === '23505' || err.code === '23514') {
            throw new AppError(409, 'Rider or driver already has an open trip, or is unavailable');
        }
        throw err;
    }
}

// Rider requests the ride (fare-estimated -> requested)
async function requestRide(riderId, fareId) {
    const ride = await lifecycleChange(() => rideModel.markRequested(fareId, riderId));
    if (!ride) {
        throw new AppError(409, 'fare not found, not yours, or already requested');
    }

    // 1. Asynchronous Decoupled Dispatch: Publish event to RabbitMQ queue
    const published = await rabbitmq.publishRideRequested(ride.id);

    // 2. Resilient Fallback: If message broker is unavailable, fallback to direct HTTP
    if (!published) {
        console.log('[ride-service] RabbitMQ broker unavailable, falling back to direct HTTP matching call');
        matchingClient.startMatch(ride.id).catch((err) => {
            console.error('[ride-service] HTTP matching call failed:', err.message);
        });
    }

    return ride;
}

// Fetch ride (accessible only to the rider or assigned driver)
async function getForUser(rideId, user) {
    const ride = await rideModel.findById(rideId);
    if (!ride || (ride.rider_id !== user.id && ride.driver_id !== user.id)) {
        throw new AppError(404, 'not found');
    }
    return ride;
}

// Driver responds to an offer: accept or deny
async function respond(rideId, driverId, action) {
    return action === 'accept' ? accept(rideId, driverId) : deny(rideId, driverId);
}

// Atomic acceptance: ride -> accepted AND driver -> inRide
async function accept(rideId, driverId) {
    const ride = await lifecycleChange(() => rideModel.markAccepted(rideId, driverId));
    if (!ride) {
        const existing = await rideModel.findById(rideId);
        if (existing?.status === 'accepted' && existing.driver_id === driverId) return existing;
        throw new AppError(409, 'ride is not currently offered to you');
    }
    notify(ride.rider_id, 'RIDE_ACCEPTED', { rideId, driverId });
    notify.releaseDriverOffer(driverId, rideId);
    return ride;
}

// Driver denies the offer -> inform matching-service to forward to next driver
async function deny(rideId, driverId) {
    const ride = await rideModel.findOfferedTo(rideId, driverId);
    if (!ride) {
        throw new AppError(409, 'ride is not currently offered to you');
    }

    await matchingClient.decline(rideId, driverId);
    return { ...ride, driver_id: null, status: 'requested' };
}

// Driver completes ride -> reset driver to available
async function complete(rideId, driverId) {
    const ride = await rideModel.markCompleted(rideId, driverId);
    if (!ride) {
        const existing = await rideModel.findById(rideId);
        if (existing?.status === 'completed' && existing.driver_id === driverId) return existing;
        throw new AppError(409, 'no active ride to complete');
    }

    notify(ride.rider_id, 'RIDE_COMPLETED', { rideId, driverId, fare: Number(ride.fare) });
    return ride;
}

// Check if driver currently has an active incoming offer
async function currentOfferFor(driverId) {
    return rideModel.findCurrentOfferFor(driverId);
}

// Used by matching-service via internal routes
async function getById(rideId) {
    const ride = await rideModel.findById(rideId);
    if (!ride) throw new AppError(404, 'not found');
    return ride;
}

async function internalUpdate(rideId, fields) {
    const ride = await lifecycleChange(() => rideModel.updateOffer(rideId, fields));
    if (!ride) throw new AppError(409, 'offer changed');
    return ride;
}

async function resumeMatching() {
    await rideModel.expireAbandonedSearches();
    const searches = await rideModel.findStalledSearches();
    await Promise.allSettled(searches.map(({ id }) => matchingClient.startMatch(id)));
}

module.exports = {
    resumeMatching,
    requestRide,
    getForUser,
    respond,
    complete,
    currentOfferFor,
    getById,
    internalUpdate,
};
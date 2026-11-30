import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Car,
  Navigation,
  Smartphone,
  Split,
  Maximize2,
  Zap,
  ArrowLeft
} from 'lucide-react';
import RiderView from '../components/RiderView';
import DriverView from '../components/DriverView';
import { FLEET_DRIVERS, RIDERS, getDriverForTier, getDriverById } from '../constants/fleet';
import { getAuthToken, updateDriverLocation, setDriverStatus } from '../services/api';

export default function SplitDemoPage() {
  const [viewMode, setViewMode] = useState('split');
  const [activeRider, setActiveRider] = useState(RIDERS[0]);
  const [activeDriver, setActiveDriver] = useState(FLEET_DRIVERS[0]);

  const [riderToken, setRiderToken] = useState('mock_rider_token');
  const [driverToken, setDriverToken] = useState('mock_driver_token');

  const [sharedRide, setSharedRide] = useState(null);
  const [incomingDriverOffer, setIncomingDriverOffer] = useState(null);
  const [sharedDriverLocation, setSharedDriverLocation] = useState({
    lat: 28.4541,
    lng: 77.5881
  });

  useEffect(() => {
    async function initAuth() {
      try {
        const rRes = await getAuthToken('rider', activeRider.id);
        if (rRes?.token) setRiderToken(rRes.token);
        const dRes = await getAuthToken('driver', activeDriver.id);
        if (dRes?.token) setDriverToken(dRes.token);
      } catch (e) {
        console.warn('[SplitDemo] Dev auth token fallback:', e);
      }
    }
    initAuth();
  }, [activeRider.id, activeDriver.id]);

  const handleRideCreated = (ride) => {
    const assignedDriver = ride.driver || getDriverForTier(ride.tier) || activeDriver;
    setActiveDriver(assignedDriver);

    const pin = ride.pin || ride.otp || Math.floor(1000 + Math.random() * 9000).toString();
    const enrichedRide = {
      ...ride,
      pin,
      otp: pin,
      routeCoordinates: ride.routeCoordinates || null,
      driver: assignedDriver,
      driverId: assignedDriver.id,
      driverName: assignedDriver.name,
      vehicle: assignedDriver.vehicle,
      plate: assignedDriver.plate,
      rating: assignedDriver.rating,
      riderName: activeRider.name,
      riderId: activeRider.id,
      riderPhone: activeRider.phone,
      riderRating: activeRider.rating
    };

    setSharedRide(enrichedRide);
    setIncomingDriverOffer({
      rideId: enrichedRide.id,
      id: enrichedRide.id,
      fare: enrichedRide.fare,
      source: enrichedRide.source,
      destination: enrichedRide.destination,
      riderName: activeRider.name,
      riderRating: activeRider.rating,
      riderPhone: activeRider.phone,
      tier: enrichedRide.tier || 'uber_go',
      distanceKm: enrichedRide.distanceKm || 48.3,
      durationMin: enrichedRide.durationMin || 48,
      otp: pin,
      pin: pin,
      driver: assignedDriver,
      driverId: assignedDriver.id
    });

    if (enrichedRide.source?.lat && enrichedRide.source?.lng) {
      const nearLat = enrichedRide.source.lat + (assignedDriver.dLat || 0.0035);
      const nearLng = enrichedRide.source.lng + (assignedDriver.dLng || 0.0035);
      setSharedDriverLocation({ lat: nearLat, lng: nearLng });
    }
  };

  const handleOfferAccepted = (offer) => {
    const acceptingDriver =
      offer.driver || (offer.driverId ? getDriverById(offer.driverId) : null) || activeDriver;
    setActiveDriver(acceptingDriver);
    setIncomingDriverOffer(null);
    setSharedRide((prev) => ({
      ...(prev || {}),
      id: offer.rideId || offer.id,
      driverId: acceptingDriver.id,
      driver: acceptingDriver,
      driverName: acceptingDriver.name,
      vehicle: acceptingDriver.vehicle,
      plate: acceptingDriver.plate,
      status: 'accepted'
    }));
  };

  const handleTripCompleted = (result) => {
    if (!result) return;
    setSharedRide((prev) => ({
      ...(prev || {}),
      status: 'completed'
    }));
  };

  const handleResetRide = () => {
    setSharedRide(null);
    setIncomingDriverOffer(null);
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-neutral-900 text-white font-sans overflow-hidden">
      {/* Top Header */}
      <header className="h-14 bg-black border-b border-neutral-800 px-4 sm:px-6 flex items-center justify-between z-30 shrink-0">
        <div className="flex items-center space-x-4">
          <Link to="/" className="text-xl font-extrabold tracking-tighter text-white">
            Uber
          </Link>
          <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 border border-neutral-700">
            Interactive Split Demo
          </span>
        </div>

        {/* Center: View Switcher */}
        <div className="flex items-center bg-neutral-900 p-1 rounded-xl border border-neutral-800">
          <button
            onClick={() => setViewMode('split')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'split' ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'
            }`}
          >
            Split Screen
          </button>
          <button
            onClick={() => setViewMode('rider')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'rider' ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'
            }`}
          >
            Rider App
          </button>
          <button
            onClick={() => setViewMode('driver')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'driver' ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'
            }`}
          >
            Driver Partner
          </button>
        </div>

        <div className="flex items-center space-x-3 text-xs">
          <Link to="/ride" className="text-neutral-400 hover:text-white">
            Full Rider View
          </Link>
          <Link to="/driver" className="text-neutral-400 hover:text-white">
            Full Driver View
          </Link>
        </div>
      </header>

      {/* Main Split Area */}
      <main className="flex-1 flex overflow-hidden relative">
        <div
          className={`h-full flex flex-col relative transition-all duration-300 ${
            viewMode === 'split'
              ? 'w-full md:w-1/2 border-r border-neutral-800'
              : viewMode === 'rider'
              ? 'w-full'
              : 'hidden'
          }`}
        >
          <div className="flex-1 relative overflow-hidden bg-white">
            <RiderView
              localDemo
              token={riderToken}
              riderId={activeRider.id}
              activeRider={activeRider}
              onRiderChange={(r) => setActiveRider(r)}
              rideState={sharedRide}
              onRideCreated={handleRideCreated}
              onRideCompleted={handleTripCompleted}
              onRideReset={handleResetRide}
              driverLocation={sharedDriverLocation}
              onTripStateChange={(nextStatus) => {
                setSharedRide((prev) => ({ ...(prev || {}), status: nextStatus }));
              }}
            />
          </div>
        </div>

        <div
          className={`h-full flex flex-col relative transition-all duration-300 ${
            viewMode === 'split'
              ? 'w-full md:w-1/2'
              : viewMode === 'driver'
              ? 'w-full'
              : 'hidden'
          }`}
        >
          <div className="flex-1 relative overflow-hidden bg-neutral-950">
            <DriverView
              token={driverToken}
              driverId={activeDriver.id}
              activeDriver={activeDriver}
              onDriverChange={(d) => setActiveDriver(d)}
              incomingOffer={incomingDriverOffer}
              activeRide={sharedRide}
              onOfferAccepted={handleOfferAccepted}
              onOfferDeclined={() => setIncomingDriverOffer(null)}
              onTripCompleted={handleTripCompleted}
              onTripReset={handleResetRide}
              onTripStateChange={(nextStatus) => {
                setSharedRide((prev) => ({ ...(prev || {}), status: nextStatus }));
              }}
              onLocationUpdate={(loc) => {
                setSharedDriverLocation(loc);
              }}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

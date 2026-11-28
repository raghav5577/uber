import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Car,
  Clock,
  Calendar,
  MapPin,
  ChevronRight,
  ArrowLeft,
  User,
  Star,
  RotateCcw
} from 'lucide-react';
import { getRideHistory, getCurrentRider } from '../services/auth';

export default function ActivityPage() {
  const currentRider = getCurrentRider();
  const [history, setHistory] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'past'

  useEffect(() => {
    if (currentRider?.id) {
      setHistory(getRideHistory(currentRider.id));
    } else {
      setHistory([]);
    }
  }, [currentRider?.id]);

  return (
    <div className="min-h-screen bg-[#eeeeee] text-black font-sans flex flex-col page-transition">
      {/* Top Header */}
      <header className="h-16 bg-black text-white px-6 sm:px-12 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-6">
          <Link to="/" className="text-2xl font-black tracking-tight text-white">
            Uber
          </Link>
          <span className="text-xs font-bold text-neutral-400">Activity & Trip History</span>
        </div>

        <div className="flex items-center space-x-4">
          <Link
            to="/ride"
            className="text-xs font-bold px-3 py-1.5 rounded-full bg-white text-black hover:bg-neutral-200 transition"
          >
            Book a Ride
          </Link>
          <Link
            to="/account"
            className="w-8 h-8 rounded-full bg-neutral-800 text-white flex items-center justify-center text-xs font-bold"
          >
            {currentRider?.avatar || 'RK'}
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-6 sm:p-10 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-neutral-900">
              Activity
            </h1>
            <p className="text-xs text-neutral-500 mt-1">
              Past trips for {currentRider?.name || 'Rider'}
            </p>
          </div>

          <Link
            to="/ride"
            className="text-xs font-bold text-black underline underline-offset-4"
          >
            + Request New Trip
          </Link>
        </div>

        {/* Trips List */}
        <div className="space-y-4">
          {history.length === 0 ? (
            <div className="bg-white rounded-2xl p-10 text-center border border-neutral-200">
              <p className="text-sm font-bold text-neutral-700">No past trips found.</p>
              <Link
                to="/ride"
                className="mt-3 inline-block px-4 py-2 bg-black text-white rounded-xl text-xs font-bold"
              >
                Book your first ride
              </Link>
            </div>
          ) : (
            history.map((trip) => (
              <div
                key={trip.id}
                className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-black transition"
              >
                <div className="flex items-start space-x-4">
                  <div className="w-12 h-12 rounded-xl bg-neutral-100 flex items-center justify-center shrink-0">
                    <Car className="w-6 h-6 text-neutral-800" />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-extrabold text-sm text-neutral-900">
                        {trip.sourceName || 'Pickup Location'}
                      </span>
                      <span className="text-neutral-400">→</span>
                      <span className="font-extrabold text-sm text-neutral-900">
                        {trip.destinationName || 'Dropoff Location'}
                      </span>
                    </div>

                    <div className="text-xs text-neutral-500 flex items-center space-x-2">
                      <span>{trip.date} • {trip.time}</span>
                      <span>•</span>
                      <span className="font-medium text-neutral-700">{trip.tierName || 'Uber Go'}</span>
                    </div>

                    <div className="text-[11px] text-neutral-400">
                      Driver: {trip.driverName} ({trip.vehicle || 'Maruti Dzire'})
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end sm:space-x-6 border-t sm:border-t-0 pt-3 sm:pt-0 border-neutral-100">
                  <div className="text-right">
                    <div className="text-base font-black text-neutral-900">
                      ₹{trip.fare}
                    </div>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      {trip.status || 'Completed'}
                    </span>
                  </div>

                  <Link
                    to={`/ride?pickup=${encodeURIComponent(trip.sourceName)}&dropoff=${encodeURIComponent(trip.destinationName)}`}
                    className="p-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 hover:text-black transition flex items-center space-x-1 text-xs font-bold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Rebook</span>
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}

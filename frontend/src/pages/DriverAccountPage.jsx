import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Car,
  TrendingUp,
  Star,
  Users,
  ShieldCheck,
  CheckCircle2,
  ChevronRight,
  ArrowLeft,
  LogOut
} from 'lucide-react';
import { FLEET_DRIVERS } from '../constants/fleet';
import { getDriverPartnerAuth, setActiveFleetDriver, logoutDriverPartner, getDriverCompletedEarnings } from '../services/auth';
import { fetchDbFleetDrivers } from '../services/api';

export default function DriverAccountPage() {
  const navigate = useNavigate();
  const [partnerAuth, setPartnerAuth] = useState(getDriverPartnerAuth());
  const [activeDriverId, setActiveDriverId] = useState(
    partnerAuth.activeDriverId || FLEET_DRIVERS[0].id
  );

  const applyEarningsOverrides = (list) => {
    return list.map((d) => {
      const { addedEarnings, addedTrips } = getDriverCompletedEarnings(d.id);
      if (!addedEarnings && !addedTrips) return d;
      const baseEarn = parseFloat(String(d.todayEarnings || '0').replace(/[^0-9.]/g, '')) || 0;
      const baseTrips = parseInt(d.todayTrips || 0, 10) || 0;
      const baseLifetime = parseInt(d.trips || 0, 10) || 0;
      return {
        ...d,
        todayEarnings: (baseEarn + addedEarnings).toFixed(2),
        todayTrips: baseTrips + addedTrips,
        trips: baseLifetime + addedTrips
      };
    });
  };

  const [fleetList, setFleetList] = useState(() => applyEarningsOverrides(FLEET_DRIVERS));

  useEffect(() => {
    let active = true;
    fetchDbFleetDrivers().then((drivers) => {
      if (active && Array.isArray(drivers) && drivers.length > 0) {
        setFleetList(applyEarningsOverrides(drivers));
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const handleAuth = () => setPartnerAuth(getDriverPartnerAuth());
    window.addEventListener('uber_driver_changed', handleAuth);
    return () => window.removeEventListener('uber_driver_changed', handleAuth);
  }, []);

  // Listen for real-time driver trip earnings credits
  useEffect(() => {
    const handleEarningsUpdate = (e) => {
      const { driverId, fare } = e.detail || {};
      if (!driverId) return;
      setFleetList((prev) =>
        prev.map((d) => {
          if (d.id === driverId) {
            const currentEarn = parseFloat(String(d.todayEarnings || '0').replace(/[^0-9.]/g, '')) || 0;
            const currentTrips = parseInt(d.todayTrips || 0, 10) || 0;
            const currentLifetime = parseInt(d.trips || 0, 10) || 0;
            return {
              ...d,
              todayEarnings: (currentEarn + fare).toFixed(2),
              todayTrips: currentTrips + 1,
              trips: currentLifetime + 1
            };
          }
          return d;
        })
      );
    };
    window.addEventListener('uber_driver_earnings_updated', handleEarningsUpdate);
    return () => window.removeEventListener('uber_driver_earnings_updated', handleEarningsUpdate);
  }, []);

  // Strict RBAC: redirect to Driver Login if not authenticated
  useEffect(() => {
    if (!partnerAuth.isLoggedIn) {
      navigate('/driver/login');
    }
  }, [partnerAuth.isLoggedIn, navigate]);

  const handleSelectDriver = (id) => {
    setActiveDriverId(id);
    setActiveFleetDriver(id);
  };

  const handleLogout = () => {
    logoutDriverPartner();
    navigate('/driver/login');
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white font-sans flex flex-col">
      {/* Top Header */}
      <header className="h-16 bg-black border-b border-neutral-800 px-6 sm:px-12 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-6">
          <Link to="/" className="text-2xl font-black tracking-tight text-white">
            Uber
          </Link>
          <span className="text-xs font-bold text-neutral-400">
            Fleet Partner Hub
          </span>
        </div>

        <div className="flex items-center space-x-4">
          <Link
            to="/driver"
            className="text-xs font-bold px-3 py-1.5 rounded-full bg-emerald-500 text-black hover:bg-emerald-400 transition"
          >
            Go to Dispatch Console
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs font-bold text-neutral-400 hover:text-red-400 flex items-center space-x-1 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-6 sm:p-10 space-y-6">
        {/* Partner Header Card */}
        <div className="p-6 sm:p-8 rounded-2xl bg-neutral-900 border border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
              Fleet Partner Account
            </span>
            <h1 className="text-2xl font-black text-white mt-1">
              Delhi-NCR Regional Fleet
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              Unified management for 6 commercial vehicles and drivers across Delhi, Noida & Greater Noida.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-black border border-neutral-800 text-right">
            <div className="text-[10px] text-neutral-500 uppercase font-bold">
              Weekly Fleet Payout
            </div>
            <div className="text-xl font-black text-emerald-400 mt-0.5">
              ₹48,250.00
            </div>
          </div>
        </div>

        {/* All 6 Fleet Drivers Breakdown */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-white">
              Fleet Drivers (Select to Switch Active Driver)
            </h2>
            <span className="text-xs text-neutral-400">
              {fleetList.length} drivers currently registered
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {fleetList.map((d) => {
              const isActive = d.id === activeDriverId;
              const formattedEarnings = `₹${parseFloat(String(d.todayEarnings || 0).replace(/[^0-9.]/g, '') || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
              return (
                <div
                  key={d.id}
                  onClick={() => handleSelectDriver(d.id)}
                  className={`p-5 rounded-2xl border-2 cursor-pointer transition flex flex-col justify-between space-y-3 ${
                    isActive
                      ? 'bg-neutral-900 border-emerald-500 shadow-xl'
                      : 'bg-neutral-900/60 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 rounded-xl bg-neutral-800 flex items-center justify-center font-black text-base text-white">
                        {d.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')}
                      </div>
                      <div>
                        <div className="font-extrabold text-sm text-white flex items-center space-x-2">
                          <span>{d.name}</span>
                          {isActive && (
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500 text-black">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-neutral-400 mt-0.5">
                          {d.vehicle} ({d.plate})
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-bold text-amber-400">★ {d.rating}</div>
                      <div className="text-[10px] text-neutral-500">{d.trips} trips</div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-neutral-800/80 flex items-center justify-between text-xs text-neutral-400">
                    <span>Today: <strong className="text-emerald-400 font-bold">{formattedEarnings}</strong> ({d.todayTrips} trips • {d.acceptanceRate})</span>
                    <span className="text-emerald-400 font-bold hover:underline">
                      {isActive ? 'Currently Active' : 'Switch to this driver →'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}

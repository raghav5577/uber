import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Car,
  ShieldCheck,
  KeyRound,
  ArrowRight,
  Users,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { loginDriverPartner, OFFICIAL_DRIVER_CREDENTIALS } from '../services/auth';
import { FLEET_DRIVERS } from '../constants/fleet';

export default function DriverLoginPage() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState(OFFICIAL_DRIVER_CREDENTIALS.email);
  const [password, setPassword] = useState(OFFICIAL_DRIVER_CREDENTIALS.password);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!identifier.trim()) {
      setError('Please enter your driver partner email or fleet ID.');
      return;
    }
    if (!password) {
      setError('Please enter your driver account password.');
      return;
    }

    setLoading(true);
    try {
      loginDriverPartner(identifier.trim(), password);
      navigate('/driver');
    } catch (err) {
      setError(err?.message || 'Driver authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleUseOfficialCredentials = () => {
    setIdentifier(OFFICIAL_DRIVER_CREDENTIALS.email);
    setPassword(OFFICIAL_DRIVER_CREDENTIALS.password);
    setError('');
    loginDriverPartner(OFFICIAL_DRIVER_CREDENTIALS.email, OFFICIAL_DRIVER_CREDENTIALS.password);
    navigate('/driver');
  };

  return (
    <div className="min-h-screen bg-black text-white font-sans flex flex-col page-transition">
      {/* Top Header */}
      <header className="h-16 bg-neutral-950 border-b border-neutral-800 px-6 sm:px-12 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-4">
          <Link to="/" className="text-2xl font-black tracking-tight text-white hover:opacity-90 transition">
            Uber
          </Link>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-300">
            Driver Partner Portal
          </span>
        </div>
      </header>

      {/* Main Login Area */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-neutral-950 rounded-2xl p-8 sm:p-10 shadow-2xl border border-neutral-800 space-y-6">
          <div className="space-y-1.5 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-3">
              <Car className="w-6 h-6 text-emerald-400" />
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white">
              Driver Partner Portal
            </h1>
            <p className="text-xs text-neutral-400">
              Sign in to manage and dispatch your vehicle fleet
            </p>
          </div>

          {/* Official Driver Partner Credentials Badge */}
          <div className="p-4 rounded-xl bg-neutral-900/90 border border-emerald-500/30 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5 text-xs font-bold text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Master Driver Credentials</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                RBAC DRIVER
              </span>
            </div>

            <div className="text-xs space-y-1 font-mono text-neutral-300 bg-black/60 p-2.5 rounded-lg border border-neutral-800">
              <div className="flex justify-between">
                <span className="text-neutral-500">Email:</span>
                <span className="font-bold text-white">{OFFICIAL_DRIVER_CREDENTIALS.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Password:</span>
                <span className="font-bold text-white">{OFFICIAL_DRIVER_CREDENTIALS.password}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-neutral-800/80 text-[11px] text-neutral-400 font-sans">
                <span>Fleet Access:</span>
                <span className="text-emerald-400 font-semibold">All 6 fleet drivers at once</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleUseOfficialCredentials}
              className="w-full py-2 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-lg text-xs font-bold transition flex items-center justify-center space-x-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>One-Click Sign In with Master Account</span>
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-300 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1.5">
                Driver Partner Email / ID
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setError('');
                }}
                placeholder="driver@uber.com"
                className="w-full h-12 px-4 rounded-xl border border-neutral-800 bg-neutral-900 focus:bg-neutral-850 focus:border-emerald-500 focus:outline-none text-sm text-white font-medium transition"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                placeholder="••••••••"
                className="w-full h-12 px-4 rounded-xl border border-neutral-800 bg-neutral-900 focus:bg-neutral-850 focus:border-emerald-500 focus:outline-none text-sm text-white font-medium transition"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-extrabold text-sm transition shadow-lg flex items-center justify-center space-x-2 cursor-pointer mt-2"
            >
              <span>Sign In to Driver Partner Portal</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Single Driver Accounts Selection */}
          <div className="pt-2 border-t border-neutral-900">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] uppercase font-bold text-neutral-400">
                Or Sign In to Individual Driver Account (Password: password123)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {FLEET_DRIVERS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    const email = d.email || `${d.name.toLowerCase().split(' ')[0]}@uber.com`;
                    setIdentifier(email);
                    setPassword('password123');
                    loginDriverPartner(email, 'password123');
                    navigate('/driver');
                  }}
                  className="p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-emerald-500/50 text-left transition cursor-pointer group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white truncate group-hover:text-emerald-400">
                      {d.name}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-bold shrink-0 ml-1">
                      {d.todayEarnings}
                    </span>
                  </div>
                  <div className="text-[10px] text-neutral-400 truncate mt-0.5">
                    {d.vehicle} • {d.todayTrips} trips
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

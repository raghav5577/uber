import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  User,
  Shield,
  CreditCard,
  MapPin,
  Settings,
  LogOut,
  ChevronRight,
  Plus,
  Star,
  Check,
  Smartphone,
  Mail,
  Lock,
  ArrowRightLeft
} from 'lucide-react';
import { getCurrentRider, logoutRider } from '../services/auth';

export default function AccountPage() {
  const navigate = useNavigate();
  const [currentRider, setCurrentRider] = useState(getCurrentRider());

  useEffect(() => {
    const handleAuthChange = () => {
      setCurrentRider(getCurrentRider());
    };
    window.addEventListener('uber_auth_changed', handleAuthChange);
    return () => window.removeEventListener('uber_auth_changed', handleAuthChange);
  }, []);

  const handleSwitchAccount = () => {
    logoutRider();
    navigate('/login');
  };

  const handleLogout = () => {
    logoutRider();
    navigate('/login');
  };

  if (!currentRider) {
    return (
      <div className="min-h-screen bg-[#eeeeee] flex flex-col items-center justify-center p-6 text-black">
        <div className="bg-white p-8 rounded-2xl border border-neutral-200 shadow-sm max-w-sm w-full text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-neutral-100 flex items-center justify-center">
            <User className="w-7 h-7 text-neutral-600" />
          </div>
          <h2 className="text-xl font-bold text-neutral-900">No Active Session</h2>
          <p className="text-xs text-neutral-500">
            Please log in or create an account to view and manage your profile.
          </p>
          <div className="pt-2 space-y-2">
            <Link
              to="/login"
              className="block w-full py-2.5 bg-black text-white text-xs font-bold rounded-xl"
            >
              Sign in
            </Link>
            <Link
              to="/signup"
              className="block w-full py-2.5 bg-neutral-100 text-black text-xs font-bold rounded-xl"
            >
              Sign up
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#eeeeee] text-black font-sans flex flex-col page-transition">
      {/* Top Black Header */}
      <header className="h-16 bg-black text-white px-6 sm:px-12 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-6">
          <Link to="/" className="text-2xl font-black tracking-tight text-white">
            Uber
          </Link>
          <span className="text-xs font-bold text-neutral-400">Account Management</span>
        </div>

        <div className="flex items-center space-x-4">
          <Link
            to="/ride"
            className="text-xs font-bold px-3 py-1.5 rounded-full bg-white text-black hover:bg-neutral-200 transition"
          >
            Go to Rides
          </Link>
          <Link
            to="/activity"
            className="text-xs font-bold text-neutral-300 hover:text-white"
          >
            Activity
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-3xl w-full mx-auto p-6 sm:p-10 space-y-6">
        {/* User Card */}
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-neutral-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-4">
            <div className="w-16 h-16 rounded-full bg-black text-white font-black text-xl flex items-center justify-center">
              {currentRider.avatar || 'UB'}
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-neutral-900">
                {currentRider.name}
              </h1>
              <div className="text-xs text-neutral-500 font-medium">
                {currentRider.phone} • {currentRider.email}
              </div>
              <div className="flex items-center space-x-2 text-xs font-bold text-neutral-700 mt-1">
                <span className="text-amber-500">★ {currentRider.rating || '5.00'} Rating</span>
                <span>•</span>
                <span>Uber One Member</span>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 text-right">
            <div className="text-[10px] text-neutral-500 font-bold uppercase">Uber Cash</div>
            <div className="text-lg font-black text-neutral-900">₹450.00</div>
          </div>
        </div>

        {/* Personal Info Box */}
        <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm space-y-4">
          <h2 className="text-base font-extrabold text-neutral-900">Personal Information</h2>
          <div className="divide-y divide-neutral-100">
            <div className="py-3 flex items-center justify-between text-xs">
              <span className="text-neutral-500 font-medium">Full Name</span>
              <span className="font-bold text-neutral-900">{currentRider.name}</span>
            </div>
            <div className="py-3 flex items-center justify-between text-xs">
              <span className="text-neutral-500 font-medium">Phone Number</span>
              <span className="font-bold text-neutral-900">{currentRider.phone || 'Not added'}</span>
            </div>
            <div className="py-3 flex items-center justify-between text-xs">
              <span className="text-neutral-500 font-medium">Email Address</span>
              <span className="font-bold text-neutral-900">{currentRider.email || 'Not added'}</span>
            </div>
            <div className="py-3 flex items-center justify-between text-xs">
              <span className="text-neutral-500 font-medium">Account ID</span>
              <span className="font-mono text-neutral-600">{currentRider.id}</span>
            </div>
          </div>
        </div>

        {/* Saved Places */}
        <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm space-y-3">
          <h2 className="text-base font-extrabold text-neutral-900 mb-2">Saved Places</h2>
          <div className="space-y-2">
            <div className="flex items-center justify-between p-3 rounded-xl bg-neutral-50 border border-neutral-200">
              <div className="flex items-center space-x-3">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <div>
                  <div className="text-xs font-bold text-neutral-900">Home</div>
                  <div className="text-[11px] text-neutral-500">Bennett University, Greater Noida</div>
                </div>
              </div>
              <span className="text-xs font-bold text-neutral-400">Default</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-neutral-50 border border-neutral-200">
              <div className="flex items-center space-x-3">
                <MapPin className="w-4 h-4 text-neutral-700" />
                <div>
                  <div className="text-xs font-bold text-neutral-900">Work</div>
                  <div className="text-[11px] text-neutral-500">Connaught Place, New Delhi</div>
                </div>
              </div>
              <span className="text-xs font-bold text-neutral-400">Edit</span>
            </div>
          </div>
        </div>

        {/* Account Authentication & Switcher Actions */}
        <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm space-y-4">
          <h2 className="text-base font-extrabold text-neutral-900">Account Security & Access</h2>
          <p className="text-xs text-neutral-500">
            Sign in with a different account or create a brand new profile to test signup authentication.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="flex-1 h-12 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-900 font-bold text-xs flex items-center justify-center space-x-2 transition border border-neutral-200"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>Switch Account (Sign in)</span>
            </button>

            <Link
              to="/signup"
              className="flex-1 h-12 rounded-xl bg-black hover:bg-neutral-800 text-white font-bold text-xs flex items-center justify-center space-x-2 transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Account (Sign Up)</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="px-6 h-12 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center justify-center space-x-2 transition border border-rose-200"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

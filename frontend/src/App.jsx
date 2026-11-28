import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import RiderPage from './pages/RiderPage';
import DriverPage from './pages/DriverPage';
import DriverAccountPage from './pages/DriverAccountPage';
import DriverLoginPage from './pages/DriverLoginPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import ActivityPage from './pages/ActivityPage';
import AccountPage from './pages/AccountPage';
import SplitDemoPage from './pages/SplitDemoPage';
import GoogleOAuthPage from './pages/GoogleOAuthPage';
import GoogleOAuthCallback from './pages/GoogleOAuthCallback';
import AppleOAuthPage from './pages/AppleOAuthPage';
import FloatingOngoingRide from './components/FloatingOngoingRide';

export default function App() {
  const isOAuthPopup = typeof window !== 'undefined' && window.location.pathname.startsWith('/auth/');

  return (
    <BrowserRouter>
      <Routes>
        {/* Uber Official Landing / Home Route */}
        <Route path="/" element={<LandingPage />} />

        {/* Uber Rider "Choose a ride" & Booking Route */}
        <Route path="/ride" element={<RiderPage />} />
        <Route path="/rider" element={<RiderPage />} />

        {/* Uber Driver Partner Portal (Access all 6 drivers in 1 account) */}
        <Route path="/driver/login" element={<DriverLoginPage />} />
        <Route path="/driver" element={<DriverPage />} />
        <Route path="/driver/account" element={<DriverAccountPage />} />

        {/* Authentication Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />

        {/* Genuine Google & Apple OAuth Routes */}
        <Route path="/auth/google/callback" element={<GoogleOAuthCallback />} />
        <Route path="/auth/google" element={<GoogleOAuthPage />} />
        <Route path="/auth/apple" element={<AppleOAuthPage />} />

        {/* Rider Activity & Account Pages */}
        <Route path="/activity" element={<ActivityPage />} />
        <Route path="/rider/activity" element={<ActivityPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/rider/account" element={<AccountPage />} />

        {/* Interactive Split Screen Demo */}
        <Route path="/split" element={<SplitDemoPage />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {/* Persistent Floating Ongoing Ride Widget (Appears on non-ride screens, hidden in OAuth popups) */}
      {!isOAuthPopup && <FloatingOngoingRide />}
    </BrowserRouter>
  );
}

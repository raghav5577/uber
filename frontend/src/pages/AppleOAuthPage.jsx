import React, { useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, CheckCircle2, Shield, Eye, EyeOff } from 'lucide-react';
import { loginRider } from '../services/auth';

export default function AppleOAuthPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const redirectPath = searchParams.get('redirect') || '/ride';

  const [appleId, setAppleId] = useState('raghavmil425@gmail.com');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [hideEmail, setHideEmail] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleContinue = (e) => {
    e.preventDefault();
    if (!appleId.trim()) {
      setError('Please enter your Apple ID');
      return;
    }

    setLoading(true);
    setError('');

    setTimeout(() => {
      try {
        const emailToUse = hideEmail
          ? `${appleId.split('@')[0]}_privaterelay@appleid.com`
          : appleId.trim();

        const loggedIn = loginRider(emailToUse, 'password123', true);

        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(
            {
              type: 'UBER_OAUTH_SUCCESS',
              provider: 'apple',
              rider: loggedIn,
              redirect: redirectPath
            },
            '*'
          );
          window.close();
        } else {
          navigate(redirectPath);
        }
      } catch (err) {
        setError(err.message || 'Apple ID authorization failed.');
        setLoading(false);
      }
    }, 800);
  };

  const handleCancel = () => {
    if (window.opener && !window.opener.closed) {
      window.close();
    } else {
      navigate('/login');
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f7] flex flex-col justify-between font-sans text-[#1d1d1f] p-4 select-none">
      {/* Top Header */}
      <div className="flex items-center justify-between px-2 pt-2">
        <div className="flex items-center space-x-1 text-xs font-semibold text-neutral-500">
          <span>appleid.apple.com</span>
        </div>
        <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-white border border-neutral-300 text-[11px] font-bold text-neutral-700 shadow-xs">
          <Lock className="w-3 h-3 text-neutral-600" />
          <span>Encrypted Apple OAuth</span>
        </div>
      </div>

      {/* Main Apple Modal Card */}
      <div className="w-full max-w-[420px] mx-auto bg-white rounded-2xl p-8 sm:p-10 shadow-lg border border-neutral-200/80 my-auto space-y-6">
        {/* Apple Logo Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center mx-auto shadow-inner">
            <svg className="w-6 h-6 fill-black" viewBox="0 0 24 24">
              <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.61-.75 1.04-1.8 1.01-2.87-1 .04-2.15.67-2.78 1.41-.55.63-1.03 1.68-.9 2.7 1.11.09 2.06-.59 2.67-1.24z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1d1d1f]">
            Sign in with Apple ID
          </h1>
          <p className="text-xs text-[#86868b]">
            Use your Apple ID to sign in to <strong className="text-black">Uber</strong>.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600 font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-10 text-center space-y-4">
            <div className="w-10 h-10 border-3 border-neutral-300 border-t-black rounded-full animate-spin mx-auto"></div>
            <div className="text-sm font-semibold text-neutral-800">
              Authorizing with Apple ID...
            </div>
          </div>
        ) : (
          <form onSubmit={handleContinue} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">
                Apple ID
              </label>
              <input
                type="text"
                value={appleId}
                onChange={(e) => setAppleId(e.target.value)}
                placeholder="name@example.com"
                className="w-full h-12 px-3.5 rounded-xl border border-neutral-300 bg-neutral-50/50 focus:bg-white focus:border-black focus:outline-none text-sm text-neutral-900 transition"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Required for Apple sign-in"
                  className="w-full h-12 px-3.5 pr-10 rounded-xl border border-neutral-300 bg-neutral-50/50 focus:bg-white focus:border-black focus:outline-none text-sm text-neutral-900 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Apple Relay: Hide My Email toggle */}
            <div className="pt-2 border-t border-neutral-100">
              <label className="flex items-start space-x-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideEmail}
                  onChange={(e) => setHideEmail(e.target.checked)}
                  className="mt-0.5 rounded border-neutral-300 text-black focus:ring-black cursor-pointer"
                />
                <div className="text-xs">
                  <span className="font-semibold text-neutral-800 block">Hide My Email</span>
                  <span className="text-[11px] text-neutral-500">
                    Forward messages to your real address using an Apple Private Relay address.
                  </span>
                </div>
              </label>
            </div>

            {/* Apple Privacy Icon */}
            <div className="flex items-center space-x-2 text-[11px] text-neutral-500 pt-1">
              <Shield className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
              <span>Uber will receive your authorized profile information.</span>
            </div>

            {/* Buttons */}
            <div className="flex items-center justify-end space-x-3 pt-3">
              <button
                type="button"
                onClick={handleCancel}
                className="px-5 py-2.5 rounded-full border border-neutral-300 hover:bg-neutral-100 text-xs font-semibold text-neutral-700 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-full bg-black hover:bg-neutral-800 text-white text-xs font-semibold transition cursor-pointer shadow-sm flex items-center space-x-1.5"
              >
                <span>Continue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Apple Footer */}
      <footer className="w-full max-w-[420px] mx-auto text-center text-[11px] text-[#86868b] space-y-1 pt-2">
        <div>Copyright &copy; {new Date().getFullYear()} Apple Inc. All rights reserved.</div>
        <div className="flex items-center justify-center space-x-3">
          <a href="#" className="hover:underline">
            Privacy Policy
          </a>
          <span>•</span>
          <a href="#" className="hover:underline">
            Terms of Use
          </a>
          <span>•</span>
          <a href="#" className="hover:underline">
            Support
          </a>
        </div>
      </footer>
    </div>
  );
}

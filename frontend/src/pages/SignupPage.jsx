import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { signupRider } from '../services/auth';

export default function SignupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectPath = searchParams.get('redirect') || '/ride';
  const isFromPricing = searchParams.get('from') === 'pricing';
  const prefill = searchParams.get('prefill') || '';

  const [formData, setFormData] = useState(() => {
    const isEmail = prefill.includes('@');
    return {
      name: '',
      phone: !isEmail ? prefill : '',
      email: isEmail ? prefill : '',
      password: ''
    };
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!formData.phone.trim() && !formData.email.trim()) {
      setError('Please enter a valid phone number or email address.');
      return;
    }
    if (!formData.password || formData.password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const newRider = await signupRider({
        name: formData.name.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        password: formData.password
      });
      console.log('[Signup] Created and logged into rider account:', newRider);
      // Seamlessly navigate to the requested trip route or account
      navigate(redirectPath);
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#eeeeee] flex flex-col font-sans text-black page-transition">
      {/* Top Black Bar */}
      <header className="h-16 bg-black px-6 sm:px-12 flex items-center justify-between shrink-0">
        <Link to="/" className="text-2xl font-extrabold tracking-tight text-white hover:opacity-90 transition">
          Uber
        </Link>
        <Link
          to={`/login?redirect=${encodeURIComponent(redirectPath)}${isFromPricing ? '&from=pricing' : ''}`}
          className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white text-black hover:bg-neutral-200 transition"
        >
          Sign in
        </Link>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[440px] bg-white rounded-2xl p-8 sm:p-10 shadow-sm border border-neutral-200">
          {/* Seamless Auth Tab Switcher */}
          <div className="flex border-b border-neutral-200 mb-6">
            <Link
              to={`/login?redirect=${encodeURIComponent(redirectPath)}${isFromPricing ? '&from=pricing' : ''}`}
              className="flex-1 pb-3 text-sm font-medium text-neutral-400 hover:text-black border-b-2 border-transparent text-center transition"
            >
              Sign in
            </Link>
            <button
              type="button"
              className="flex-1 pb-3 text-sm font-bold border-b-2 border-black text-black transition"
            >
              Sign up
            </button>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 mb-2">
            Create your account
          </h1>
          <p className="text-xs text-neutral-500 mb-6">
            Sign up to request rides, track live drivers, and explore Delhi-NCR.
          </p>

          {(isFromPricing || redirectPath.includes('/ride')) && (
            <div className="mb-5 p-3 rounded-xl bg-neutral-100 border border-neutral-300 text-xs text-neutral-800 flex items-center space-x-2">
              <span className="text-base">🔒</span>
              <span className="font-medium">
                Create an account to confirm and book your ride seamlessly.
              </span>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-600 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-neutral-700 uppercase tracking-wider mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Raghav Sharma"
                className="w-full h-12 px-4 rounded-xl border border-neutral-300 bg-neutral-50 focus:bg-white focus:border-black focus:outline-none text-sm text-neutral-900 transition"
                required
                autoFocus
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 uppercase tracking-wider mb-1.5">
                Phone Number
              </label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+91 98123 45678"
                className="w-full h-12 px-4 rounded-xl border border-neutral-300 bg-neutral-50 focus:bg-white focus:border-black focus:outline-none text-sm text-neutral-900 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="name@example.com"
                className="w-full h-12 px-4 rounded-xl border border-neutral-300 bg-neutral-50 focus:bg-white focus:border-black focus:outline-none text-sm text-neutral-900 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <input
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder="At least 6 characters"
                className="w-full h-12 px-4 rounded-xl border border-neutral-300 bg-neutral-50 focus:bg-white focus:border-black focus:outline-none text-sm text-neutral-900 transition"
                required
                minLength={6}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 bg-black hover:bg-neutral-800 text-white font-bold text-sm rounded-xl transition flex items-center justify-center shadow-sm disabled:opacity-50 mt-2 cursor-pointer"
            >
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <p className="mt-6 text-[11px] text-neutral-500 leading-relaxed text-center">
            By signing up, you agree to Uber's Terms of Service and acknowledge the Privacy Notice.
          </p>

          <div className="mt-4 pt-4 border-t border-neutral-100 text-center text-xs text-neutral-600">
            Already have an account?{' '}
            <Link
              to={`/login?redirect=${encodeURIComponent(redirectPath)}${isFromPricing ? '&from=pricing' : ''}`}
              className="text-black font-bold underline hover:text-neutral-700"
            >
              Sign in
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

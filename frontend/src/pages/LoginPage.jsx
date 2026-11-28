import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { X, QrCode, CheckCircle2, ShieldCheck, KeyRound, ExternalLink, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { loginRider, getAllRiders } from '../services/auth';
import { initiateRealGoogleOAuth, getGoogleClientId, setGoogleClientId } from '../services/googleAuth';

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectPath = searchParams.get('redirect') || '/ride';
  const isFromPricing = searchParams.get('from') === 'pricing';

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Modals for OAuth & QR
  const [showQrModal, setShowQrModal] = useState(false);
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleClientIdInput, setGoogleClientIdInput] = useState(() => getGoogleClientId());

  const existingRiders = getAllRiders();

  // Listen for OAuth completion from Google / Apple popup windows
  useEffect(() => {
    const handleOAuthMessage = (event) => {
      if (event.data?.type === 'UBER_OAUTH_SUCCESS') {
        const target = event.data.redirect || redirectPath;
        navigate(target);
      }
    };
    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, [redirectPath, navigate]);

  const [showPasswordText, setShowPasswordText] = useState(false);

  const handleContinue = async (e) => {
    e.preventDefault();
    if (!identifier.trim()) {
      setError('Please enter your email or phone number.');
      return;
    }
    if (!password) {
      setError('Please enter your account password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      // autoCreate is strictly false for sign-in: requires an existing registered account
      const user = await loginRider(identifier.trim(), password, false);
      if (user?.role === 'driver') {
        navigate('/driver');
      } else {
        navigate(redirectPath);
      }
    } catch (err) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    initiateRealGoogleOAuth({
      redirectPath,
      onSuccess: () => {
        navigate(redirectPath);
      },
      onError: (errMsg) => {
        setError(errMsg);
      },
      onRequireClientId: () => {
        setShowGoogleModal(true);
      }
    });
  };

  const handleSaveGoogleClientId = (e) => {
    e.preventDefault();
    if (!googleClientIdInput.trim()) {
      setError('Please provide a valid Google Cloud Client ID.');
      return;
    }
    setGoogleClientId(googleClientIdInput.trim());
    setShowGoogleModal(false);
    // Immediately execute real Google OAuth handshake
    initiateRealGoogleOAuth({
      redirectPath,
      onSuccess: () => {
        navigate(redirectPath);
      },
      onError: (errMsg) => {
        setError(errMsg);
      }
    });
  };

  const openAppleOAuthPopup = () => {
    const width = 480;
    const height = 600;
    const left = Math.max(0, Math.round(window.screen.width / 2 - width / 2));
    const top = Math.max(0, Math.round(window.screen.height / 2 - height / 2));
    const url = `/auth/apple?redirect=${encodeURIComponent(redirectPath)}`;
    const popup = window.open(
      url,
      'apple_oauth_popup',
      `width=${width},height=${height},top=${top},left=${left},status=no,menubar=no,toolbar=no`
    );
    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      navigate(url);
    }
  };

  const handleQrAuth = () => {
    try {
      const email = identifier.trim() && identifier.includes('@') ? identifier.trim() : 'raghav@uber.com';
      loginRider(email, 'password123', false);
      setShowQrModal(false);
      navigate(redirectPath);
    } catch (err) {
      setError(err.message || 'QR authentication failed.');
      setShowQrModal(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#eeeeee] flex flex-col font-sans text-black page-transition">
      {/* Black Top Header */}
      <header className="h-16 bg-black px-6 sm:px-12 flex items-center justify-between shrink-0">
        <Link to="/" className="text-2xl font-extrabold tracking-tight text-white hover:opacity-90 transition">
          Uber
        </Link>
        <div className="flex items-center space-x-4">
          <Link
            to={`/signup?redirect=${encodeURIComponent(redirectPath)}${isFromPricing ? '&from=pricing' : ''}`}
            className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white text-black hover:bg-neutral-200 transition"
          >
            Sign up
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[420px] bg-white rounded-2xl p-8 sm:p-10 shadow-sm border border-neutral-200">
          {/* Seamless Auth Tab Switcher */}
          <div className="flex border-b border-neutral-200 mb-6">
            <button
              type="button"
              className="flex-1 pb-3 text-sm font-bold border-b-2 border-black text-black transition"
            >
              Sign in
            </button>
            <Link
              to={`/signup?redirect=${encodeURIComponent(redirectPath)}${isFromPricing ? '&from=pricing' : ''}`}
              className="flex-1 pb-3 text-sm font-medium text-neutral-400 hover:text-black border-b-2 border-transparent text-center transition"
            >
              Sign up
            </Link>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 mb-6">
            What's your phone number or email?
          </h1>

          {(isFromPricing || redirectPath.includes('/ride')) && (
            <div className="mb-5 p-3 rounded-xl bg-neutral-100 border border-neutral-300 text-xs text-neutral-800 flex items-center space-x-2">
              <span className="text-base">🔒</span>
              <span className="font-medium">
                Please sign in or create an account to confirm and book your ride.
              </span>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600 font-medium flex flex-col space-y-2">
              <span>{error}</span>
              {error.toLowerCase().includes('sign up') && (
                <Link
                  to={`/signup?redirect=${encodeURIComponent(redirectPath)}&prefill=${encodeURIComponent(identifier)}&from=pricing`}
                  className="inline-flex items-center text-xs font-bold text-black underline hover:opacity-80"
                >
                  Create an account now &rarr;
                </Link>
              )}
            </div>
          )}

          <form onSubmit={handleContinue} className="space-y-4">
            <div>
              <input
                type="text"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setError('');
                }}
                placeholder="Enter email or phone number"
                className="w-full h-12 px-4 rounded-xl border border-neutral-300 bg-neutral-50 focus:bg-white focus:border-black focus:outline-none text-sm text-neutral-900 transition"
                autoFocus
              />
            </div>

            <div className="relative">
              <input
                type={showPasswordText ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                placeholder="Enter password"
                className="w-full h-12 pl-4 pr-11 rounded-xl border border-neutral-300 bg-neutral-50 focus:bg-white focus:border-black focus:outline-none text-sm text-neutral-900 transition"
              />
              <button
                type="button"
                onClick={() => setShowPasswordText(!showPasswordText)}
                className="absolute right-3.5 top-3.5 text-neutral-400 hover:text-black transition"
                tabIndex={-1}
              >
                {showPasswordText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 bg-black hover:bg-neutral-800 text-white font-bold text-sm rounded-xl transition flex items-center justify-center shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Verifying credentials...' : 'Continue'}
            </button>
          </form>

          {/* Social Logins */}
          <div className="relative my-6 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-neutral-200"></div>
            </div>
            <span className="relative px-3 bg-white text-xs text-neutral-500 font-medium uppercase tracking-wider">
              or
            </span>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="w-full h-12 rounded-xl bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 text-sm font-semibold text-neutral-800 transition flex items-center justify-center space-x-3 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3h3.88c2.27-2.09 3.665-5.17 3.665-9.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.1C3.27 21.43 7.33 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.32c-.25-.72-.38-1.49-.38-2.32s.13-1.6.38-2.32V6.58H1.25C.45 8.17 0 9.99 0 12s.45 3.83 1.25 5.42l4.03-3.1z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.27 2.57 1.25 6.58l4.03 3.1c.95-2.83 3.6-4.93 6.72-4.93z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <button
              type="button"
              onClick={openAppleOAuthPopup}
              className="w-full h-12 rounded-xl bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 text-sm font-semibold text-neutral-800 transition flex items-center justify-center space-x-3 cursor-pointer"
            >
              <svg className="w-4 h-4 fill-black" viewBox="0 0 24 24">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.61-.75 1.04-1.8 1.01-2.87-1 .04-2.15.67-2.78 1.41-.55.63-1.03 1.68-.9 2.7 1.11.09 2.06-.59 2.67-1.24z" />
              </svg>
              <span>Continue with Apple</span>
            </button>
          </div>

          <div className="relative my-6 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-neutral-200"></div>
            </div>
            <span className="relative px-3 bg-white text-xs text-neutral-500 font-medium uppercase tracking-wider">
              or
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            className="w-full h-12 rounded-xl bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 text-sm font-semibold text-neutral-800 transition flex items-center justify-center space-x-2 cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
            <span>Log in with QR code</span>
          </button>

          <p className="mt-6 text-[11px] text-neutral-500 leading-relaxed text-center">
            You consent to receive a verification code by text or WhatsApp. Message and data rates may apply.
          </p>

          <div className="mt-4 pt-4 border-t border-neutral-100 text-center text-xs text-neutral-600">
            Don't have an account?{' '}
            <Link
              to={`/signup?redirect=${encodeURIComponent(redirectPath)}${isFromPricing ? '&from=pricing' : ''}`}
              className="text-black font-bold underline hover:text-neutral-700"
            >
              Sign up
            </Link>
          </div>

          <div className="mt-4 pt-4 border-t border-neutral-100 text-center">
            <Link
              to="/driver/login"
              className="text-xs text-neutral-500 hover:text-black transition inline-flex items-center space-x-1"
            >
              <span>Driver or Fleet Partner?</span>
              <span className="font-semibold underline">Driver Partner Sign in &rarr;</span>
            </Link>
          </div>
        </div>

        {/* QR Code Login Modal */}
        {showQrModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-neutral-200 text-center space-y-4 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                <span className="text-sm font-black text-neutral-900">Scan to Sign In</span>
                <button
                  type="button"
                  onClick={() => setShowQrModal(false)}
                  className="p-1 text-neutral-400 hover:text-black rounded-full transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-neutral-50 p-6 rounded-2xl border border-neutral-200 flex flex-col items-center justify-center">
                <div className="w-40 h-40 bg-white p-2 border-2 border-black rounded-xl shadow-inner flex items-center justify-center">
                  <svg className="w-full h-full text-black" viewBox="0 0 100 100">
                    <rect x="5" y="5" width="25" height="25" fill="black" />
                    <rect x="9" y="9" width="17" height="17" fill="white" />
                    <rect x="13" y="13" width="9" height="9" fill="black" />
                    <rect x="70" y="5" width="25" height="25" fill="black" />
                    <rect x="74" y="9" width="17" height="17" fill="white" />
                    <rect x="78" y="13" width="9" height="9" fill="black" />
                    <rect x="5" y="70" width="25" height="25" fill="black" />
                    <rect x="9" y="74" width="17" height="17" fill="white" />
                    <rect x="13" y="78" width="9" height="9" fill="black" />
                    <rect x="36" y="20" width="28" height="8" fill="black" />
                    <rect x="44" y="36" width="12" height="28" fill="black" />
                    <rect x="20" y="44" width="16" height="12" fill="black" />
                    <rect x="64" y="44" width="16" height="12" fill="black" />
                    <rect x="36" y="72" width="28" height="8" fill="black" />
                    <circle cx="50" cy="50" r="5" fill="#10b981" />
                  </svg>
                </div>
                <div className="text-xs font-bold text-neutral-900 mt-3">
                  Scan code with your Uber mobile camera
                </div>
                <div className="text-[11px] text-neutral-500 mt-0.5">
                  Point your camera at this QR code to sign in instantly
                </div>
              </div>

              <button
                type="button"
                onClick={handleQrAuth}
                className="w-full py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Simulate App Scan Confirmation</span>
              </button>
            </div>
          </div>
        )}

        {/* Real Google OAuth Setup Modal */}
        {showGoogleModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-neutral-200 space-y-5 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                <div className="flex items-center space-x-2.5">
                  <svg className="w-6 h-6" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3h3.88c2.27-2.09 3.665-5.17 3.665-9.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.1C3.27 21.43 7.33 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.32c-.25-.72-.38-1.49-.38-2.32s.13-1.6.38-2.32V6.58H1.25C.45 8.17 0 9.99 0 12s.45 3.83 1.25 5.42l4.03-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.27 2.57 1.25 6.58l4.03 3.1c.95-2.83 3.6-4.93 6.72-4.93z"
                    />
                  </svg>
                  <span className="text-sm font-black text-neutral-900">Connect Real Google OAuth</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGoogleModal(false)}
                  className="p-1 text-neutral-400 hover:text-black rounded-full transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 bg-blue-50 rounded-2xl border border-blue-100 text-xs text-blue-900 space-y-1.5">
                <div className="flex items-center space-x-1.5 font-bold">
                  <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Direct Google Identity Handshake</span>
                </div>
                <p className="text-[11px] leading-relaxed text-blue-800">
                  To authenticate genuine Google accounts on localhost, Google requires a Google Cloud OAuth Client ID (Web Application) with origin <code className="bg-blue-100 px-1 py-0.5 rounded font-mono font-bold text-blue-950">{window.location.origin}</code>.
                </p>
              </div>

              <form onSubmit={handleSaveGoogleClientId} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Google Client ID:
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 absolute left-3 top-3 text-neutral-400" />
                    <input
                      type="text"
                      value={googleClientIdInput}
                      onChange={(e) => setGoogleClientIdInput(e.target.value)}
                      placeholder="e.g. 123456789-abcdef.apps.googleusercontent.com"
                      className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-mono text-neutral-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      autoFocus
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full h-11 bg-[#1a73e8] hover:bg-[#1557b0] text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-sm cursor-pointer"
                >
                  <span>Connect &amp; Sign in with Google</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="pt-2 flex items-center justify-between text-[11px] text-neutral-500">
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 font-semibold hover:underline inline-flex items-center space-x-1"
                >
                  <span>Google Cloud Credentials</span>
                  <ExternalLink className="w-3 h-3" />
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setShowGoogleModal(false);
                    navigate(`/auth/google?redirect=${encodeURIComponent(redirectPath)}`);
                  }}
                  className="text-neutral-500 hover:text-black underline"
                >
                  Open Full Screen Gateway
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

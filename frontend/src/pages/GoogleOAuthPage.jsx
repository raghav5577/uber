import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ShieldCheck, ExternalLink, ArrowRight, KeyRound, AlertCircle } from 'lucide-react';
import { getGoogleClientId, setGoogleClientId } from '../services/googleAuth';

export default function GoogleOAuthPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const redirectPath = searchParams.get('redirect') || '/ride';

  const [clientIdInput, setClientIdInput] = useState(() => getGoogleClientId());
  const [error, setError] = useState('');
  const [isRedirecting, setIsRedirecting] = useState(false);

  useEffect(() => {
    const existingId = getGoogleClientId();
    if (existingId) {
      redirectToGoogleAccounts(existingId);
    }
  }, []);

  const redirectToGoogleAccounts = (clientId) => {
    if (!clientId.trim()) {
      setError('Please provide a Google OAuth Client ID.');
      return;
    }
    setError('');
    setIsRedirecting(true);

    // Save target redirect in session
    sessionStorage.setItem('uber_oauth_redirect', redirectPath);

    const redirectUri = window.location.origin + '/auth/google/callback';
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
      clientId.trim()
    )}&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&response_type=token&scope=openid%20email%20profile&prompt=select_account`;

    // Direct redirect to genuine accounts.google.com
    window.location.href = authUrl;
  };

  const handleSaveAndConnect = (e) => {
    e.preventDefault();
    if (!clientIdInput.trim()) {
      setError('Please paste your Google Cloud OAuth Client ID.');
      return;
    }
    setGoogleClientId(clientIdInput.trim());
    redirectToGoogleAccounts(clientIdInput.trim());
  };

  return (
    <div className="min-h-screen bg-[#f0f4f9] flex flex-col items-center justify-center font-sans p-4 sm:p-6 text-neutral-900 select-none">
      <div className="w-full max-w-md bg-white rounded-3xl p-8 sm:p-10 shadow-xl border border-neutral-200">
        {/* Genuine Google Header */}
        <div className="flex flex-col items-center text-center space-y-3 mb-6">
          <svg className="w-10 h-10" viewBox="0 0 24 24">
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
          <div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              {isRedirecting ? 'Connecting to accounts.google.com...' : 'Sign in with Google'}
            </h1>
            <p className="text-xs text-neutral-500 mt-1">
              Genuine Google OAuth 2.0 Identity Gateway
            </p>
          </div>
        </div>

        {isRedirecting ? (
          <div className="py-8 flex flex-col items-center justify-center space-y-4 text-center">
            <div className="w-9 h-9 border-3 border-blue-500/20 border-t-blue-600 rounded-full animate-spin"></div>
            <p className="text-xs text-neutral-600 font-medium">
              Redirecting to official Google Accounts login...
            </p>
            <p className="text-[11px] text-neutral-400">
              Origin: {window.location.origin}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="p-3.5 bg-blue-50 rounded-2xl border border-blue-100 text-xs text-blue-900 space-y-1.5">
              <div className="flex items-center space-x-1.5 font-bold">
                <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Direct Google Cloud OAuth Connection</span>
              </div>
              <p className="text-[11px] leading-relaxed text-blue-800">
                Google requires a registered <strong>Google Cloud Client ID</strong> (Web application) with authorized origin <code className="bg-blue-100 px-1 py-0.5 rounded text-blue-950 font-mono">{window.location.origin}</code> and redirect URI <code className="bg-blue-100 px-1 py-0.5 rounded text-blue-950 font-mono">{window.location.origin}/auth/google/callback</code>.
              </p>
            </div>

            {error && (
              <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs text-red-600 flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSaveAndConnect} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Google Client ID:
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3 top-3.5 text-neutral-400" />
                  <input
                    type="text"
                    value={clientIdInput}
                    onChange={(e) => {
                      setClientIdInput(e.target.value);
                      setError('');
                    }}
                    placeholder="e.g. 123456789-abcdefg.apps.googleusercontent.com"
                    className="w-full pl-9 pr-3 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-mono text-neutral-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-11 bg-[#1a73e8] hover:bg-[#1557b0] text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-sm cursor-pointer"
              >
                <span>Continue to accounts.google.com</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-3 border-t border-neutral-100 flex items-center justify-between text-[11px] text-neutral-500">
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 font-semibold hover:underline inline-flex items-center space-x-1"
              >
                <span>Google Cloud Console</span>
                <ExternalLink className="w-3 h-3" />
              </a>

              <button
                type="button"
                onClick={() => navigate('/login')}
                className="text-neutral-500 hover:text-black underline"
              >
                Return to Login
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

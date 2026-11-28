import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loginRider } from '../services/auth';

export default function GoogleOAuthCallback() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('Verifying Google credentials...');
  const [error, setError] = useState('');

  useEffect(() => {
    async function processGoogleAuth() {
      try {
        // 1. Check for access_token in URL hash (Implicit Flow)
        const hash = window.location.hash.substring(1);
        const params = new URLSearchParams(hash);
        const accessToken = params.get('access_token');

        // 2. Or check for code/token in search params
        const searchParams = new URLSearchParams(window.location.search);
        const code = searchParams.get('code');
        const tokenFromSearch = searchParams.get('token');

        const token = accessToken || tokenFromSearch;

        if (token) {
          setStatus('Fetching your Google account profile...');
          // Call official Google userinfo endpoint with the real Google Access Token
          const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: {
              Authorization: `Bearer ${token}`
            }
          });

          if (!response.ok) {
            throw new Error(`Google UserInfo failed: ${response.statusText}`);
          }

          const profile = await response.json();
          console.log('[Google OAuth] Authenticated user profile:', profile);

          const rider = loginRider(profile.email, 'password123', true);
          if (profile.name) rider.name = profile.name;
          if (profile.picture) rider.avatarUrl = profile.picture;

          const targetRedirect = sessionStorage.getItem('uber_oauth_redirect') || '/ride';
          sessionStorage.removeItem('uber_oauth_redirect');

          // Notify opener if opened as popup
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(
              {
                type: 'UBER_OAUTH_SUCCESS',
                provider: 'google',
                rider,
                redirect: targetRedirect
              },
              '*'
            );
            window.close();
            return;
          }

          navigate(targetRedirect);
          return;
        }

        // If no token, check for errors from Google
        const googleError = searchParams.get('error') || params.get('error');
        if (googleError) {
          throw new Error(`Google OAuth error: ${googleError}`);
        }

        throw new Error('No authorization token received from Google.');
      } catch (err) {
        console.error('[Google OAuth Error]', err);
        setError(err.message || 'Failed to complete Google authentication.');
      }
    }

    processGoogleAuth();
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[#f0f4f9] flex flex-col items-center justify-center font-sans p-6 text-center select-none">
      <div className="w-full max-w-sm bg-white rounded-3xl p-8 shadow-xl border border-neutral-200 space-y-4">
        {/* Google Logo */}
        <div className="w-12 h-12 mx-auto flex items-center justify-center">
          <svg className="w-8 h-8" viewBox="0 0 24 24">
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
        </div>

        {error ? (
          <div className="space-y-3">
            <h2 className="text-base font-bold text-red-600">Google Authentication Error</h2>
            <p className="text-xs text-neutral-600">{error}</p>
            <button
              onClick={() => navigate('/login')}
              className="px-4 py-2 bg-black text-white rounded-xl text-xs font-bold hover:bg-neutral-800 transition"
            >
              Back to Login
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="w-8 h-8 border-3 border-blue-500/20 border-t-blue-600 rounded-full animate-spin mx-auto"></div>
            <h2 className="text-sm font-semibold text-neutral-800">{status}</h2>
            <p className="text-xs text-neutral-400">Secure Google OAuth 2.0 handshake</p>
          </div>
        )}
      </div>
    </div>
  );
}

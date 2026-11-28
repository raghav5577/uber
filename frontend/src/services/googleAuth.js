import { loginRider } from './auth';

export function getGoogleClientId() {
  return (
    import.meta.env.VITE_GOOGLE_CLIENT_ID ||
    localStorage.getItem('uber_google_client_id') ||
    ''
  );
}

export function setGoogleClientId(clientId) {
  if (clientId) {
    localStorage.setItem('uber_google_client_id', clientId.trim());
  } else {
    localStorage.removeItem('uber_google_client_id');
  }
}

/**
 * Initiates authentic Google OAuth 2.0 flow
 * - Uses Google Identity Services (GIS) tokenClient if loaded
 * - Or redirects directly to accounts.google.com/o/oauth2/v2/auth
 */
export function initiateRealGoogleOAuth({ redirectPath = '/ride', onSuccess, onError, onRequireClientId }) {
  const clientId = getGoogleClientId();

  if (!clientId) {
    if (onRequireClientId) {
      onRequireClientId();
      return;
    }
  }

  // Save the target return URL
  sessionStorage.setItem('uber_oauth_redirect', redirectPath);

  // If Google Identity Services script is ready in window
  if (window.google?.accounts?.oauth2?.initTokenClient && clientId) {
    try {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        prompt: 'select_account',
        callback: async (tokenResponse) => {
          if (tokenResponse?.error) {
            console.error('[GIS OAuth Error]', tokenResponse);
            onError?.(tokenResponse.error_description || tokenResponse.error);
            return;
          }

          if (tokenResponse?.access_token) {
            try {
              // Call genuine Google API to fetch the authenticated user profile
              const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: {
                  Authorization: `Bearer ${tokenResponse.access_token}`
                }
              });

              if (!res.ok) {
                throw new Error(`Google profile request failed (${res.status})`);
              }

              const profile = await res.json();
              console.log('[Google Auth] Authenticated real user:', profile);

              const rider = loginRider(profile.email, 'password123', true);
              if (profile.name) rider.name = profile.name;
              if (profile.picture) rider.avatarUrl = profile.picture;

              onSuccess?.(rider);
            } catch (err) {
              console.error('[Google UserInfo Error]', err);
              onError?.(err.message || 'Failed to retrieve Google profile.');
            }
          }
        }
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
      return;
    } catch (gisError) {
      console.warn('[GIS Failed, falling back to redirect]', gisError);
    }
  }

  // Fallback: Direct Browser Redirect to official accounts.google.com OAuth 2.0 endpoint
  const redirectUri = window.location.origin + '/auth/google/callback';
  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
    clientId
  )}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&response_type=token&scope=openid%20email%20profile&prompt=select_account`;

  window.location.href = googleAuthUrl;
}

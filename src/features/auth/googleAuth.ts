import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';

import { secretStore, StoredAuthSession } from '@/core/security';

WebBrowser.maybeCompleteAuthSession();

export const GOOGLE_MINIMAL_SCOPES = ['openid', 'profile', 'email'];

export async function fetchGoogleUserInfo(accessToken: string): Promise<StoredAuthSession> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Google userinfo request failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    email?: string;
    name?: string;
    picture?: string;
  };
  if (!data.email) {
    throw new Error('Google account response did not include an email address.');
  }
  return {
    email: data.email,
    name: data.name ?? data.email,
    picture: data.picture,
    signedInAt: new Date().toISOString(),
    idTokenVerifiedNote:
      'Local identity session only. No backend server or cloud database verifies or syncs this account.',
  };
}

export function useGoogleSignInRequest(params: {
  androidClientId: string;
  webClientId: string;
}) {
  const hasAnyClientId = Boolean(params.androidClientId.trim() || params.webClientId.trim());

  const [request, response, promptAsync] = Google.useAuthRequest(
    {
      androidClientId: params.androidClientId.trim() || undefined,
      webClientId: params.webClientId.trim() || undefined,
      scopes: GOOGLE_MINIMAL_SCOPES,
    },
    {}
  );

  return {
    hasAnyClientId,
    request,
    response,
    promptAsync,
  };
}

export { secretStore };

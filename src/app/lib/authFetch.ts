import { useAuth } from '@clerk/react';

export function useAuthFetch() {
  const { getToken } = useAuth();
  return async (input: RequestInfo, init: RequestInit = {}) => {
    const token = await getToken();
    const headers = new Headers(init.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return fetch(input, { ...init, headers });
  };
}

export async function authFetch(input: RequestInfo, init: RequestInit = {}) {
  // Non-hook variant: caller must pass token via headers or use useAuthFetch.
  return fetch(input, init);
}
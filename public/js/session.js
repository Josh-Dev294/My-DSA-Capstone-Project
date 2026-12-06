const TOKEN_KEY = "event-ticketing-token";
const USER_KEY = "event-ticketing-user";

export function getToken() {
  return globalThis.localStorage?.getItem(TOKEN_KEY) ?? null;
}

export function getSessionUser() {
  const value = globalThis.localStorage?.getItem(USER_KEY);
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    clearSession();
    return null;
  }
}

export function setSession(token, user) {
  globalThis.localStorage?.setItem(TOKEN_KEY, token);
  globalThis.localStorage?.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  globalThis.localStorage?.removeItem(TOKEN_KEY);
  globalThis.localStorage?.removeItem(USER_KEY);
}

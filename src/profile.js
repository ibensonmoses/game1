// Local player profile (nickname + equipped costume) stored in the browser.
// This is a device-local sign-in, not a remote account.

import { DEFAULT_COSTUME_ID, isCostumeId } from './costumes.js';

export const PROFILE_STORAGE_KEY = 'mcw.profile.v1';
export const USERNAME_MIN = 2;
export const USERNAME_MAX = 16;

export function validateUsername(raw) {
  const value = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (value.length === 0) return { ok: false, error: 'Enter a player name to sign in.' };
  if (value.length < USERNAME_MIN) return { ok: false, error: `Use at least ${USERNAME_MIN} characters.` };
  if (value.length > USERNAME_MAX) return { ok: false, error: `Use at most ${USERNAME_MAX} characters.` };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(value)) {
    return { ok: false, error: 'Use letters, numbers, spaces, - or _.' };
  }
  return { ok: true, value, error: '' };
}

export function defaultProfile() {
  return { username: '', costume: DEFAULT_COSTUME_ID };
}

export function sanitizeProfile(raw) {
  const base = defaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  const name = validateUsername(raw.username);
  return {
    username: name.ok ? name.value : '',
    costume: isCostumeId(raw.costume) ? raw.costume : base.costume,
  };
}

export function loadProfile(storage) {
  if (!storage || typeof storage.getItem !== 'function') return defaultProfile();
  try {
    const text = storage.getItem(PROFILE_STORAGE_KEY);
    if (!text) return defaultProfile();
    return sanitizeProfile(JSON.parse(text));
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(storage, profile) {
  const clean = sanitizeProfile(profile);
  if (!storage || typeof storage.setItem !== 'function') return clean;
  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* private mode or storage full: keep the in-memory profile */
  }
  return clean;
}

export function clearStoredProfile(storage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function isSignedIn(profile) {
  return !!profile && validateUsername(profile.username).ok;
}

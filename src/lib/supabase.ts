import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://kzxwjujjvnehhthazicc.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Iu3sQGl9gq_VsVYxR3j_7g_SLvgqp_9';

export const CLOUDINARY_CLOUD_NAME = 'dhjrnv1ba';
export const CLOUDINARY_UPLOAD_PRESET = 'vajra_unsigned';
export const CLOUDINARY_FOLDER = 'vajra-products';

const REMEMBER_KEY = 'vajra_remember_me';
const SAVED_NAME_KEY = 'vajra_saved_full_name';
const CACHED_AUTH_KEY = 'vajra_cached_auth_v1';
const SAVED_CREDS_KEY = 'vajra_saved_creds_v1';

interface NativePrefsBridge {
  getPref?: (key: string) => string | null | undefined;
  setPref?: (key: string, value: string) => void;
  removePref?: (key: string) => void;
}

function getNativeBridge(): NativePrefsBridge | null {
  try {
    const w = window as unknown as { VajraAndroid?: NativePrefsBridge };
    if (w?.VajraAndroid && typeof w.VajraAndroid.getPref === 'function') {
      return w.VajraAndroid;
    }
  } catch {
    // ignore
  }
  return null;
}

function persistentGet(key: string): string | null {
  try {
    const fromLocal = localStorage.getItem(key);
    if (fromLocal !== null && fromLocal !== '') return fromLocal;
  } catch {
    // ignore
  }
  try {
    const native = getNativeBridge();
    if (native?.getPref) {
      const fromNative = native.getPref(key);
      if (typeof fromNative === 'string' && fromNative !== '') {
        // Re-hydrate localStorage from Android SharedPreferences backup!
        try {
          localStorage.setItem(key, fromNative);
        } catch {
          // ignore
        }
        return fromNative;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function persistentSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
  try {
    getNativeBridge()?.setPref?.(key, value);
  } catch {
    // ignore
  }
}

function persistentRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
  try {
    getNativeBridge()?.removePref?.(key);
  } catch {
    // ignore
  }
}

export function getRememberMe(): boolean {
  const val = persistentGet(REMEMBER_KEY);
  return val === null ? true : val === 'true';
}

export function setRememberMe(remember: boolean): void {
  persistentSet(REMEMBER_KEY, remember ? 'true' : 'false');
}

export function getCachedAuthState<T>(): T | null {
  try {
    const raw = persistentGet(CACHED_AUTH_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function setCachedAuthState(val: unknown | null): void {
  if (val === null) {
    persistentRemove(CACHED_AUTH_KEY);
  } else {
    try {
      persistentSet(CACHED_AUTH_KEY, JSON.stringify(val));
    } catch {
      // ignore
    }
  }
}

export function getSavedFullName(): string {
  return persistentGet(SAVED_NAME_KEY) || '';
}

export function setSavedFullName(name: string): void {
  if (name.trim()) {
    persistentSet(SAVED_NAME_KEY, name.trim().toUpperCase());
  } else {
    persistentRemove(SAVED_NAME_KEY);
  }
}

export interface SavedAutoLoginCreds {
  fullName: string;
  email: string;
  password: string;
}

function encodeUTF8Base64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeUTF8Base64(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function getSavedAutoLoginCreds(): SavedAutoLoginCreds | null {
  if (!getRememberMe()) return null;
  try {
    const raw = persistentGet(SAVED_CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(decodeUTF8Base64(raw)) as SavedAutoLoginCreds;
    if (parsed?.email && parsed?.password) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function setSavedAutoLoginCreds(creds: SavedAutoLoginCreds | null): void {
  if (!creds) {
    persistentRemove(SAVED_CREDS_KEY);
    return;
  }
  try {
    const encoded = encodeUTF8Base64(JSON.stringify(creds));
    persistentSet(SAVED_CREDS_KEY, encoded);
  } catch {
    // ignore
  }
}

/**
 * Dual-layer Adaptive Storage Adapter (localStorage + Native Android SharedPreferences):
 * - When Remember Me is ON (default): mirrors Supabase auth session to BOTH localStorage and
 *   OS-backed Android SharedPreferences so ColorOS/Android WebView NEVER forgets the session!
 * - When Remember Me is OFF: uses sessionStorage so closing the app signs out.
 */
const adaptiveStorage = {
  getItem: (key: string): string | null => {
    const fromPersist = persistentGet(key);
    if (fromPersist !== null) return fromPersist;
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    if (getRememberMe()) {
      persistentSet(key, value);
      try {
        sessionStorage.removeItem(key);
      } catch {
        // ignore
      }
    } else {
      try {
        sessionStorage.setItem(key, value);
      } catch {
        // ignore
      }
      persistentRemove(key);
    }
  },
  removeItem: (key: string): void => {
    persistentRemove(key);
    try {
      sessionStorage.removeItem(key);
    } catch {
      // ignore
    }
  },
};

export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storage: adaptiveStorage,
  },
});

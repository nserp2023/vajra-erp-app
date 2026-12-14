import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://kzxwjujjvnehhthazicc.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Iu3sQGl9gq_VsVYxR3j_7g_SLvgqp_9';

export const CLOUDINARY_CLOUD_NAME = 'dhjrnv1ba';
export const CLOUDINARY_UPLOAD_PRESET = 'vajra_unsigned';
export const CLOUDINARY_FOLDER = 'vajra-products';

const REMEMBER_KEY = 'vajra_remember_me';
const SAVED_NAME_KEY = 'vajra_saved_full_name';
const CACHED_AUTH_KEY = 'vajra_cached_auth_v1';

export function getRememberMe(): boolean {
  try {
    const val = localStorage.getItem(REMEMBER_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setRememberMe(remember: boolean): void {
  try {
    localStorage.setItem(REMEMBER_KEY, remember ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedAuthState<T>(): T | null {
  try {
    const raw = localStorage.getItem(CACHED_AUTH_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function setCachedAuthState(val: unknown | null): void {
  try {
    if (val === null) {
      localStorage.removeItem(CACHED_AUTH_KEY);
    } else {
      localStorage.setItem(CACHED_AUTH_KEY, JSON.stringify(val));
    }
  } catch {
    // ignore
  }
}

export function getSavedFullName(): string {
  try {
    return localStorage.getItem(SAVED_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedFullName(name: string): void {
  try {
    if (name.trim()) {
      localStorage.setItem(SAVED_NAME_KEY, name.trim().toUpperCase());
    } else {
      localStorage.removeItem(SAVED_NAME_KEY);
    }
  } catch {
    // ignore
  }
}

/**
 * Adaptive storage adapter:
 * - When Remember Me is ON (default): persists Supabase auth session in localStorage
 *   so installed Android/iOS PWA reopens straight into the dashboard.
 * - When Remember Me is OFF: uses sessionStorage so closing the app signs out.
 */
const adaptiveStorage = {
  getItem: (key: string): string | null => {
    try {
      const fromLocal = localStorage.getItem(key);
      if (fromLocal !== null) return fromLocal;
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      if (getRememberMe()) {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  },
  removeItem: (key: string): void => {
    try {
      localStorage.removeItem(key);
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

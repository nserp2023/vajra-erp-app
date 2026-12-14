import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  getCachedAuthState,
  getRememberMe,
  sb,
  setCachedAuthState,
  setRememberMe,
  setSavedFullName,
} from './supabase';
import { UserProfile } from './types';

interface CachedAuthPayload {
  profile: UserProfile;
  permissions: Record<string, boolean>;
}

interface AuthContextValue {
  profile: UserProfile | null;
  permissions: Record<string, boolean>;
  loading: boolean;
  isAdminOrOwner: boolean;
  canApproveCash: boolean;
  hasAccess: (pageKey: string) => boolean;
  login: (fullName: string, password: string, remember: boolean) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isHardAuthInvalidError(err: { message?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  if (err.status === 401 || err.status === 403) return true;
  return (
    msg.includes('invalid_grant') ||
    msg.includes('refresh_token_not_found') ||
    msg.includes('invalid refresh token') ||
    msg.includes('user not found') ||
    msg.includes('user from sub claim in jwt does not exist')
  );
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const cachedInit = getRememberMe() ? getCachedAuthState<CachedAuthPayload>() : null;
  const [profile, setProfile] = useState<UserProfile | null>(cachedInit?.profile || null);
  const [permissions, setPermissions] = useState<Record<string, boolean>>(cachedInit?.permissions || {});
  const [loading, setLoading] = useState(true);
  const verifyingRef = useRef(false);

  const loadUserAndPermissions = useCallback(async (): Promise<UserProfile | null> => {
    if (verifyingRef.current) return null;
    verifyingRef.current = true;
    try {
      const { data: sessionRes, error: sessErr } = await sb.auth.getSession();
      let session = sessionRes?.session || null;

      if (!session) {
        // Only clear session if there truly is no stored session (not on transient network error)
        if (!sessErr) {
          setCachedAuthState(null);
          setProfile(null);
          setPermissions({});
        }
        return null;
      }

      // If access token is expired or expiring within 3 minutes, proactively refresh FIRST
      // so sleeping phones / background PWAs NEVER fail getUser() and get logged out!
      const expiresAtMs = (session.expires_at || 0) * 1000;
      if (expiresAtMs > 0 && expiresAtMs < Date.now() + 180_000) {
        const { data: refreshed, error: refreshErr } = await sb.auth.refreshSession();
        if (refreshed?.session) {
          session = refreshed.session;
        } else if (isHardAuthInvalidError(refreshErr)) {
          await sb.auth.signOut().catch(() => {});
          setCachedAuthState(null);
          setProfile(null);
          setPermissions({});
          return null;
        }
        // If refreshErr was a network/timeout glitch, keep existing cached profile & do NOT signOut!
      }

      const userId = session.user?.id;
      if (!userId) {
        return null;
      }

      const { data: prof, error: profErr } = await sb
        .from('user_profiles')
        .select('id, email, full_name, role, approved')
        .eq('id', userId)
        .maybeSingle();

      // Network / temporary Supabase hiccup: NEVER destroy Remember Me session! Keep cached profile.
      if (profErr) {
        if (isHardAuthInvalidError(profErr as unknown as { message?: string; status?: number })) {
          await sb.auth.signOut().catch(() => {});
          setCachedAuthState(null);
          setProfile(null);
          setPermissions({});
          return null;
        }
        const fallback = getRememberMe() ? getCachedAuthState<CachedAuthPayload>() : null;
        if (fallback?.profile && fallback.profile.id === userId) {
          setProfile(fallback.profile);
          setPermissions(fallback.permissions || {});
          return fallback.profile;
        }
        return null;
      }

      // Only sign out if server explicitly confirmed account does not exist or was unapproved
      if (!prof || !prof.approved) {
        await sb.auth.signOut().catch(() => {});
        setCachedAuthState(null);
        setProfile(null);
        setPermissions({});
        return null;
      }

      const userProfile: UserProfile = {
        id: prof.id,
        email: prof.email || '',
        full_name: prof.full_name || prof.email || 'USER',
        role: (prof.role || 'PENDING').toUpperCase(),
        approved: !!prof.approved,
      };

      const { data: accessRows } = await sb
        .from('user_page_access')
        .select('page_key, allowed')
        .eq('user_id', userProfile.id);

      const permMap: Record<string, boolean> = {};
      (accessRows || []).forEach((r: { page_key: string; allowed: boolean }) => {
        permMap[r.page_key] = r.allowed === true;
      });

      setProfile(userProfile);
      setPermissions(permMap);
      if (getRememberMe()) {
        setCachedAuthState({ profile: userProfile, permissions: permMap });
      }
      return userProfile;
    } catch {
      // Transient offline / network exception: keep cached session intact instead of logging out!
      const fallback = getRememberMe() ? getCachedAuthState<CachedAuthPayload>() : null;
      if (fallback?.profile) {
        setProfile(fallback.profile);
        setPermissions(fallback.permissions || {});
        return fallback.profile;
      }
      return null;
    } finally {
      verifyingRef.current = false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await loadUserAndPermissions();
      if (active) setLoading(false);
    })();

    const { data: sub } = sb.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setCachedAuthState(null);
        setProfile(null);
        setPermissions({});
      } else if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') {
        loadUserAndPermissions();
      }
    });

    // Proactively keep session alive when returning from background, waking phone, or regaining network
    const keepSessionFresh = async () => {
      try {
        const { data } = await sb.auth.getSession();
        const sess = data?.session;
        if (!sess) return;
        const expMs = (sess.expires_at || 0) * 1000;
        if (expMs > 0 && expMs < Date.now() + 600_000) {
          await sb.auth.refreshSession().catch(() => {});
        }
      } catch {
        // ignore offline errors
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        keepSessionFresh();
      }
    };
    const onOnline = () => {
      keepSessionFresh().then(() => loadUserAndPermissions());
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    const keepAliveTimer = window.setInterval(keepSessionFresh, 20 * 60 * 1000);

    return () => {
      active = false;
      sub.subscription.unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.clearInterval(keepAliveTimer);
    };
  }, [loadUserAndPermissions]);

  const login = useCallback(
    async (fullNameInput: string, password: string, remember: boolean) => {
      const fullName = fullNameInput.trim().toUpperCase();
      if (!fullName || !password) {
        return { ok: false, error: 'Please enter full name and password.' };
      }

      setRememberMe(remember);
      if (remember) {
        setSavedFullName(fullName);
      } else {
        setSavedFullName('');
        setCachedAuthState(null);
      }

      try {
        // Clear any stale expired token before looking up profile by full_name
        await sb.auth.signOut().catch(() => {});

        const { data: profileByName, error: lookupErr } = await sb
          .from('user_profiles')
          .select('id, email, full_name, role, approved')
          .eq('full_name', fullName)
          .maybeSingle();

        if (lookupErr) {
          return { ok: false, error: `Could not verify name: ${lookupErr.message}` };
        }
        if (!profileByName || !profileByName.email) {
          return { ok: false, error: 'Full name not found. Check exact spelling.' };
        }

        const { data: signInData, error: signInErr } = await sb.auth.signInWithPassword({
          email: String(profileByName.email).trim().toLowerCase(),
          password,
        });

        if (signInErr) {
          const msg = signInErr.message.toLowerCase();
          if (msg.includes('invalid login credentials')) {
            return { ok: false, error: 'Wrong password or invalid full name.' };
          }
          return { ok: false, error: signInErr.message };
        }

        if (!signInData?.user) {
          return { ok: false, error: 'Sign in failed. Try again.' };
        }

        const { data: freshProfile, error: freshErr } = await sb
          .from('user_profiles')
          .select('id, email, full_name, role, approved')
          .eq('id', signInData.user.id)
          .maybeSingle();

        if (freshErr || !freshProfile) {
          await sb.auth.signOut().catch(() => {});
          return { ok: false, error: 'User profile not found.' };
        }

        if (!freshProfile.approved) {
          await sb.auth.signOut().catch(() => {});
          return { ok: false, error: 'Your account is waiting for Owner/Admin approval.' };
        }

        await loadUserAndPermissions();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unexpected login error.' };
      }
    },
    [loadUserAndPermissions]
  );

  const logout = useCallback(async () => {
    setCachedAuthState(null);
    await sb.auth.signOut().catch(() => {});
    setProfile(null);
    setPermissions({});
  }, []);

  const role = (profile?.role || '').toUpperCase();
  const isAdminOrOwner = role === 'OWNER' || role === 'ADMIN';
  const canApproveCash = isAdminOrOwner || role === 'MANAGER';

  const hasAccess = useCallback(
    (pageKey: string) => {
      if (!profile) return false;
      if (isAdminOrOwner) return true;
      return permissions[pageKey] === true;
    },
    [profile, isAdminOrOwner, permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        profile,
        permissions,
        loading,
        isAdminOrOwner,
        canApproveCash,
        hasAccess,
        login,
        logout,
        refreshProfile: async () => {
          await loadUserAndPermissions();
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

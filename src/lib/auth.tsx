import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { sb, setRememberMe, setSavedFullName } from './supabase';
import { UserProfile } from './types';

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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  const loadUserAndPermissions = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const { data: sessionRes } = await sb.auth.getSession();
      if (!sessionRes?.session) {
        setProfile(null);
        setPermissions({});
        return null;
      }

      const { data: userRes, error: userErr } = await sb.auth.getUser();
      if (userErr || !userRes?.user) {
        await sb.auth.signOut().catch(() => {});
        setProfile(null);
        setPermissions({});
        return null;
      }

      const { data: prof, error: profErr } = await sb
        .from('user_profiles')
        .select('id, email, full_name, role, approved')
        .eq('id', userRes.user.id)
        .maybeSingle();

      if (profErr || !prof || !prof.approved) {
        await sb.auth.signOut().catch(() => {});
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
      return userProfile;
    } catch {
      setProfile(null);
      setPermissions({});
      return null;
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
        setProfile(null);
        setPermissions({});
      } else if (event === 'TOKEN_REFRESHED') {
        loadUserAndPermissions();
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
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

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  RecaptchaVerifier,
  onAuthStateChanged,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
  type ConfirmationResult,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirebaseClientAuth,
  isFirebaseClientConfigured,
} from '@/lib/auth/firebaseClient';
import type { Channel, UserProfile } from '@/lib/types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  channel: Channel | null;
  loading: boolean;
  configured: boolean;
  error: string | null;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendPhoneOtp: (phoneNumber: string, recaptchaContainerId: string) => Promise<ConfirmationResult>;
  confirmPhoneOtp: (confirmation: ConfirmationResult, code: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isFirebaseClientConfigured();
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [loading, setLoading] = useState<boolean>(configured);
  const [error, setError] = useState<string | null>(null);

  const syncSession = useCallback(async (user: FirebaseUser) => {
    setError(null);
    const idToken = await user.getIdToken();
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        display_name: user.displayName || undefined,
        avatar_url: user.photoURL || null,
      }),
    });

    if (!res.ok) {
      const payload = await res.json().catch(() => ({ error: 'Session sync failed' }));
      throw new Error(payload.error || 'Session sync failed');
    }

    const data = (await res.json()) as {
      user: UserProfile;
      channel: Channel | null;
      claimUpdated?: boolean;
    };

    if (data.claimUpdated) {
      // Force-refresh Firebase JWT so the new { role: "authenticated" } custom claim is present
      await user.getIdToken(true);
    }

    setProfile(data.user);
    setChannel(data.channel);
  }, []);

  useEffect(() => {
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setChannel(null);
        setLoading(false);
        return;
      }

      try {
        await syncSession(user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load profile');
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [syncSession]);

  const getIdToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      if (!firebaseUser) return null;
      return firebaseUser.getIdToken(forceRefresh);
    },
    [firebaseUser]
  );

  const refreshProfile = useCallback(async () => {
    if (!firebaseUser) return;
    const token = await firebaseUser.getIdToken();
    const res = await fetch('/api/users/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error('Failed to refresh profile');
    }
    const data = (await res.json()) as { user: UserProfile; channel: Channel | null };
    setProfile(data.user);
    setChannel(data.channel);
  }, [firebaseUser]);

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseClientAuth();
    if (!auth) throw new Error('Firebase Auth is not configured');
    setError(null);
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  }, []);

  const sendPhoneOtp = useCallback(
    async (phoneNumber: string, recaptchaContainerId: string): Promise<ConfirmationResult> => {
      const auth = getFirebaseClientAuth();
      if (!auth) throw new Error('Firebase Auth is not configured');
      setError(null);
      const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
        size: 'invisible',
      });
      try {
        return await signInWithPhoneNumber(auth, phoneNumber, verifier);
      } catch (err) {
        verifier.clear();
        throw err;
      }
    },
    []
  );

  const confirmPhoneOtp = useCallback(
    async (confirmation: ConfirmationResult, code: string) => {
      setError(null);
      await confirmation.confirm(code);
    },
    []
  );

  const signOut = useCallback(async () => {
    const auth = getFirebaseClientAuth();
    if (auth) {
      await firebaseSignOut(auth);
    }
    setProfile(null);
    setChannel(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      channel,
      loading,
      configured,
      error,
      getIdToken,
      refreshProfile,
      signInWithGoogle,
      sendPhoneOtp,
      confirmPhoneOtp,
      signOut,
    }),
    [
      firebaseUser,
      profile,
      channel,
      loading,
      configured,
      error,
      getIdToken,
      refreshProfile,
      signInWithGoogle,
      sendPhoneOtp,
      confirmPhoneOtp,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

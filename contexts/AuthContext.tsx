'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  loginUser,
  signupUser,
  googleLogin as googleLoginAPI,
  storeAuthToken,
  getAuthToken,
  clearAuthToken,
  storeUser,
  getStoredUser,
  clearUserData,
} from '@/lib/api/auth';
import type { User } from '../types';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
  pendingVerification: { email: string; role: string } | null;
  login: (email: string, password: string) => Promise<boolean>;
  signup: (data: any) => Promise<boolean>;
  googleLogin: (googleToken: string) => Promise<boolean>;
  logout: () => void;
  updateUser: (data: Partial<User>) => void;
  clearError: () => void;
}

/**
 * Normalize the backend user response to match the frontend User type.
 * Backend returns firstName/lastName; frontend expects fullName too.
 */
function normalizeUser(backendUser: any): User {
  return {
    id: backendUser.id,
    email: backendUser.email,
    username: backendUser.email?.split('@')[0] ?? '',
    role: backendUser.role,
    fullName: `${backendUser.firstName ?? ''} ${backendUser.lastName ?? ''}`.trim(),
    firstName: backendUser.firstName,
    lastName: backendUser.lastName,
    avatar: backendUser.avatar ?? undefined,
    banner: backendUser.banner ?? undefined,
    bio: backendUser.bio ?? undefined,
    phoneNumber: backendUser.phoneNumber ?? undefined,
    storeName: backendUser.storeName ?? undefined,
    subdomain: backendUser.subdomain ?? undefined,
    bankName: backendUser.bankName ?? undefined,
    accountNumber: backendUser.accountNumber ?? undefined,
    accountName: backendUser.accountName ?? undefined,
    bankCode: backendUser.bankCode ?? undefined,
    isEmailVerified: backendUser.isEmailVerified ?? false,
  };
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] = useState<{ email: string; role: string } | null>(null);

  // Rehydrate auth state from localStorage on mount
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const token = getAuthToken();
        if (!token) {
          setIsAuthenticated(false);
          setUser(null);
          return;
        }
        // Validate token against server to catch expired/revoked tokens
        try {
          const res = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const data = await res.json();
            if (data.success && data.data?.user) {
              // IMPORTANT: normalize the raw backend shape so fullName,
              // isEmailVerified, etc. are always present — identical to login/signup flow
              const freshUser = normalizeUser(data.data.user);
              storeUser(freshUser);
              setUser(freshUser);
              setIsAuthenticated(true);
              return;
            }
          }
          // Token invalid or revoked — clear auth
          clearAuthToken();
          clearUserData();
          setIsAuthenticated(false);
          setUser(null);
        } catch {
          // Network error — trust localStorage to avoid logging out offline users
          // Normalize the stored user so the shape is always consistent,
          // regardless of what legacy format was cached in localStorage
          const storedUser = getStoredUser();
          if (storedUser) {
            const normalizedStored = normalizeUser(storedUser);
            storeUser(normalizedStored); // update cache with fresh normalized shape
            setUser(normalizedStored);
            setIsAuthenticated(true);
          } else {
            setIsAuthenticated(false);
            setUser(null);
          }
        }
      } catch (err) {
        console.error('Auth check failed:', err);
        clearAuthToken();
        clearUserData();
        setIsAuthenticated(false);
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();
  }, []);

  // Sync when a direct-API login/signup page fires auth-state-changed
  // (e.g. customer login, vendor signup calling setAuthSession from lib/api/auth)
  useEffect(() => {
    const handleAuthChanged = () => {
      const token = getAuthToken();
      const storedUser = getStoredUser();
      if (token && storedUser) {
        setUser(normalizeUser(storedUser));
        setIsAuthenticated(true);
      } else {
        setUser(null);
        setIsAuthenticated(false);
      }
    };
    window.addEventListener('auth-state-changed', handleAuthChanged);
    return () => window.removeEventListener('auth-state-changed', handleAuthChanged);
  }, []);

  const login = async (email: string, password: string): Promise<boolean> => {
    try {
      setError(null);
      setPendingVerification(null);
      setIsLoading(true);

      const response = await loginUser({ email, password });

      if (!response.success || !response.data) {
        if (response.errors?.requiresEmailVerification === 'true') {
          setPendingVerification({
            email: response.errors.email || email,
            role: response.errors.role || 'customer',
          });
        }
        setError(response.message || 'Login failed. Please check your credentials.');
        return false;
      }

      const normalizedUser = normalizeUser(response.data.user);
      if (response.data.token) storeAuthToken(response.data.token);
      storeUser(normalizedUser);
      setUser(normalizedUser);
      setIsAuthenticated(true);
      setError(null);

      return true;
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred during login');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const signup = async (data: any): Promise<boolean> => {
    try {
      setError(null);
      setIsLoading(true);

      const response = await signupUser(data);

      if (!response.success || !response.data) {
        // Show the most specific error: first field error > message > fallback
        // e.g. backend returns errors.password = "Password must be at least 8 chars"
        const fieldError = response.errors
          ? (Object.values(response.errors)[0] as string)
          : null;
        setError(fieldError || response.message || 'Signup failed');
        return false;
      }

      const normalizedUser = normalizeUser(response.data.user);
      if (
        response.data.requiresEmailVerification ||
        normalizedUser.isEmailVerified === false ||
        !response.data.token
      ) {
        setPendingVerification({
          email: normalizedUser.email,
          role: normalizedUser.role,
        });
        setError(null);
        return false;
      }

      storeAuthToken(response.data.token);
      storeUser(normalizedUser);
      setUser(normalizedUser);
      setIsAuthenticated(true);
      setError(null);

      return true;
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred during signup');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const googleLogin = async (googleToken: string): Promise<boolean> => {
    try {
      setError(null);
      setIsLoading(true);

      const response = await googleLoginAPI(googleToken);

      if (!response.success || !response.data) {
        setError(response.message || 'Google sign-in failed. Please try again.');
        return false;
      }

      const normalizedUser = normalizeUser(response.data.user);
      if (response.data.token) storeAuthToken(response.data.token);
      storeUser(normalizedUser);
      setUser(normalizedUser);
      setIsAuthenticated(true);
      setError(null);

      return true;
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred during Google sign-in');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    clearAuthToken();
    clearUserData();
    setUser(null);
    setIsAuthenticated(false);
    setError(null);
  };

  const updateUser = (data: Partial<User>) => {
    if (user) {
      const updatedUser = { ...user, ...data };
      setUser(updatedUser);
      storeUser(updatedUser);
    }
  };

  const clearError = () => {
    setError(null);
    setPendingVerification(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated,
        error,
        pendingVerification,
        login,
        signup,
        googleLogin,
        logout,
        updateUser,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

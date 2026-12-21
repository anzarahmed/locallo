import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode, type JSX } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Admin, AuthState, PermissionMap, PermissionModule, PermissionAction } from '../types';
import * as authService from '../services/authService';
import type { AdminSession, CaptchaVersion, MfaChallenge } from '../services/authService';
import { apiGet } from '../lib/axios';
import { PATHS } from '../api/paths';

interface AuthContextType extends AuthState {
  isRestoring: boolean;
  permissions: PermissionMap;
  hasPermission: (module: PermissionModule, action: PermissionAction) => boolean;
  refreshPermissions: () => Promise<void>;
  beginLogin: (email: string, password: string, captchaToken?: string, captchaVersion?: CaptchaVersion) => Promise<MfaChallenge>;
  completeLogin: (session: AdminSession) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

async function fetchPermissions(): Promise<PermissionMap> {
  try {
    return await apiGet<PermissionMap>(PATHS.ME.PERMISSIONS);
  } catch {
    return {};
  }
}

export function AuthProvider({ children }: { children: ReactNode }): JSX.Element {
  const [state, setState] = useState<AuthState>({ admin: null, token: null });
  const [permissions, setPermissions] = useState<PermissionMap>({});
  const [isRestoring, setIsRestoring] = useState<boolean>(true);
  const navigate = useNavigate();
  const clearSessionRef = useRef<() => void>(() => undefined);

  // On mount: restore session and fetch permissions fresh from API (no localStorage cache)
  useEffect((): void => {
    const token = localStorage.getItem('admin_token');
    const adminJson = localStorage.getItem('admin_user');
    if (token && adminJson) {
      setState({ token, admin: JSON.parse(adminJson) as Admin });
      fetchPermissions().then(perms => {
        setPermissions(perms);
        setIsRestoring(false);
      });
    } else {
      setIsRestoring(false);
    }
  }, []);

  // Re-fetch permissions when the tab regains focus
  useEffect((): (() => void) => {
    function onVisibilityChange(): void {
      if (document.visibilityState === 'visible' && localStorage.getItem('admin_token')) {
        void fetchPermissions().then(setPermissions);
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const refreshPermissions = useCallback(async (): Promise<void> => {
    if (!localStorage.getItem('admin_token')) return;
    const perms = await fetchPermissions();
    setPermissions(perms);
  }, []);

  function beginLogin(
    email: string,
    password: string,
    captchaToken?: string,
    captchaVersion?: CaptchaVersion,
  ): Promise<MfaChallenge> {
    return authService.beginLogin(email, password, captchaToken, captchaVersion);
  }

  async function completeLogin(session: AdminSession): Promise<void> {
    const { token, admin } = session;
    localStorage.setItem('admin_token', token);
    localStorage.setItem('admin_user', JSON.stringify(admin));
    setState({ token, admin });
    const perms = await fetchPermissions();
    setPermissions(perms);
  }

  function clearSession(): void {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    setState({ token: null, admin: null });
    setPermissions({});
  }

  function logout(): void {
    const token = localStorage.getItem('admin_token');
    clearSession();
    if (token) authService.logout(token).catch(() => undefined);
  }

  clearSessionRef.current = clearSession;

  useEffect((): (() => void) => {
    function onUnauthorized(): void {
      clearSessionRef.current();
      navigate('/login', { replace: true });
    }
    window.addEventListener('admin:unauthorized', onUnauthorized);
    return () => window.removeEventListener('admin:unauthorized', onUnauthorized);
  }, [navigate]);

  function hasPermission(module: PermissionModule, action: PermissionAction): boolean {
    if (state.admin?.role === 'super_admin') return true;
    return permissions[module]?.includes(action) ?? false;
  }

  return (
    <AuthContext.Provider value={{ ...state, isRestoring, permissions, hasPermission, refreshPermissions, beginLogin, completeLogin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

import { createContext, useState, useCallback, useMemo } from 'react';
import axios from 'axios';

export const AuthContext = createContext(null);

// ── Module-level token store (memory only — never localStorage/sessionStorage) ──
let _token = null;

/** Returns the current in-memory JWT. Called by useSocket and api.js. */
export function getToken() {
  return _token;
}

/** Sets the in-memory JWT. Called after login / token refresh. */
export function setToken(token) {
  _token = token;
}

/** Clears the in-memory JWT. Called on logout. */
export function clearToken() {
  _token = null;
}

// ─────────────────────────────────────────────────────────────
export function AuthProvider({ children }) {
  const [user, setUser]   = useState(null);   // { username, role }
  const [error, setError] = useState(null);

  const login = useCallback(async (username, password) => {
    setError(null);
    const res = await axios.post('http://localhost:3000/auth/login', {
      username,
      password,
    });
    // Store token in memory
    setToken(res.data.token);
    setUser(res.data.user);
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  const value = useMemo(() => ({
    user,
    token:           _token,           // snapshot — components should use getToken() for live value
    login,
    logout,
    isAuthenticated: !!user,
    isAdmin:         user?.role === 'ADMIN',
    getToken,
    setToken,
    clearToken,
  }), [user, login, logout]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

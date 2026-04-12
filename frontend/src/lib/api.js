import axios from 'axios';
import { getToken, setToken, clearToken } from '../context/AuthContext';

const api = axios.create({
  baseURL: import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000',
});

// ── Request: attach Bearer token if available ─────────────────
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Response: silent token refresh on 401 ─────────────────────
api.interceptors.response.use(
  (res) => res,
  async (err) => {
    // Only attempt refresh once per request
    if (err.response?.status === 401 && !err.config._retry) {
      err.config._retry = true;
      try {
        const { data } = await api.post('/auth/refresh');
        setToken(data.token);
        err.config.headers.Authorization = `Bearer ${data.token}`;
        return api(err.config);
      } catch {
        // Refresh failed — force logout and redirect
        clearToken();
        window.location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

export default api;

import axios from 'axios';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '/api').trim().replace(/\/+$/, '');
const API_BASE = rawApiBase === '/api' || rawApiBase.endsWith('/api') ? rawApiBase : `${rawApiBase}/api`;

export const TOKEN_KEY = 'ms_auth_token';
export const USER_KEY = 'ms_auth_user';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export async function fetchProtectedBlobUrl(apiPath) {
  // Normalize path in case backend returned /api/visits/attachments/1
  const relative = apiPath.startsWith('/api/') ? apiPath.slice(4) : apiPath;
  const resp = await api.get(relative, { responseType: 'blob' });
  return URL.createObjectURL(resp.data);
}

export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d.msg || JSON.stringify(d)).join(', ');
  }
  if (!navigator.onLine) {
    return 'You appear to be offline. Drafts are saved locally and marked Pending Sync.';
  }
  return err?.message || fallback;
}

export default api;

import axios from 'axios';
import type {
  CarePagesResponse,
  Category,
  GoogleAccountsWindow,
  Product,
  StoreHighlights,
  TrackedOrderResponse,
  UserProfile,
} from './types';
import { resolveMediaUrl as resolveMediaUrlWithBase } from './utils/safeFormat';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8000/api' : '/api');

const rawGoogleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
export const GOOGLE_CLIENT_ID =
  rawGoogleClientId &&
  !rawGoogleClientId.includes('YOUR_GOOGLE_CLIENT_ID') &&
  !rawGoogleClientId.startsWith('GOCSPX-') &&
  rawGoogleClientId.endsWith('.apps.googleusercontent.com')
    ? rawGoogleClientId
    : '';

export const resolveMediaUrl = (url?: string | null): string =>
  resolveMediaUrlWithBase(url, API_BASE_URL);

const GOOGLE_GSI_SRC = 'https://accounts.google.com/gsi/client';

export function loadGoogleGsiScript(onReady: () => void): () => void {
  let cancelled = false;
  const invoke = () => {
    if (!cancelled) onReady();
  };

  if (typeof window !== 'undefined' && (window as GoogleAccountsWindow).google?.accounts?.id) {
    invoke();
    return () => { cancelled = true; };
  }

  let script = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_GSI_SRC}"]`);
  if (!script) {
    script = document.createElement('script');
    script.src = GOOGLE_GSI_SRC;
    script.async = true;
    script.defer = true;
    document.body.appendChild(script);
  }

  script.addEventListener('load', invoke);
  return () => {
    cancelled = true;
    script?.removeEventListener('load', invoke);
  };
}

export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: unknown; detail?: unknown } | undefined;
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error;
    }
    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return data.detail;
    }
    if (typeof err.message === 'string' && err.message.trim()) {
      return err.message;
    }
  } else if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' }
});

function getCookie(name: string): string | null {
  let cookieValue = null;
  if (document.cookie && document.cookie !== '') {
    const cookies = document.cookie.split(';');
    for (let i = 0; i < cookies.length; i++) {
      const cookie = cookies[i].trim();
      if (cookie.substring(0, name.length + 1) === (name + '=')) {
        cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
        break;
      }
    }
  }
  return cookieValue;
}

api.interceptors.request.use((config) => {
  const method = config.method?.toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method || '')) {
    const csrfToken = getCookie('csrftoken');
    if (csrfToken) {
      config.headers['X-CSRFToken'] = csrfToken;
    }
    cacheGeneration += 1;
    shortGetCache.clear();
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

const inFlightRequests = new Map<string, Promise<unknown>>();
const shortGetCache = new Map<string, { data: unknown; timestamp: number }>();
const BURST_TTL_MS = 2500;
let cacheGeneration = 0;

function deduplicatedGet<T = unknown>(url: string, params?: Record<string, unknown>): Promise<T> {
  const key = `${url}::${JSON.stringify(params || {})}`;
  const now = Date.now();
  const startGen = cacheGeneration;

  const cached = shortGetCache.get(key);
  if (cached && now - cached.timestamp < BURST_TTL_MS) {
    return Promise.resolve(cached.data as T);
  }

  const existingPromise = inFlightRequests.get(key);
  if (existingPromise) {
    return existingPromise as Promise<T>;
  }

  const reqPromise = api
    .get<T>(url, { params })
    .then(res => {
      if (cacheGeneration === startGen) {
        shortGetCache.set(key, { data: res.data, timestamp: Date.now() });
      }
      inFlightRequests.delete(key);
      return res.data;
    })
    .catch(err => {
      inFlightRequests.delete(key);
      throw err;
    });

  inFlightRequests.set(key, reqPromise);
  return reqPromise;
}

const isJsonObject = (val: unknown): val is Record<string, unknown> =>
  typeof val === 'object' && val !== null && !Array.isArray(val);

export const fetchProducts = (categorySlug?: string, search?: string, ordering?: string) =>
  deduplicatedGet<Product[]>('/products/', { category: categorySlug, search, ordering })
    .then((data) => (Array.isArray(data) ? data : []));

export const fetchStoreHighlights = () =>
  deduplicatedGet<StoreHighlights>('/store-highlights/')
    .then((data) => (isJsonObject(data) ? data : { in_stock_products: 0, active_categories: 0, top_brands: [], average_store_rating: null }));

export const fetchCategories = () =>
  deduplicatedGet<Category[]>('/categories/')
    .then((data) => (Array.isArray(data) ? data : []));

export const fetchProfile = () =>
  deduplicatedGet<UserProfile>('/auth/profile/')
    .then((data) => {
      if (!isJsonObject(data) || !('id' in data)) {
        throw new Error('Unauthenticated');
      }
      return data;
    });

export const fetchAuthConfig = () =>
  deduplicatedGet<{ google_client_id?: string }>('/auth/config/')
    .then((data) => ({
      google_client_id:
        isJsonObject(data) && typeof data.google_client_id === 'string'
          ? data.google_client_id.trim()
          : '',
    }))
    .catch(() => ({ google_client_id: '' }));

export const createProduct = (formData: FormData) =>
  api.post('/products/', formData, { headers: { 'Content-Type': 'multipart/form-data' } }).then(res => res.data);

export const updateProduct = (id: number, formData: FormData) =>
  api.put(`/products/${id}/`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }).then(res => res.data);

export const patchProduct = (id: number, data: Record<string, unknown>) =>
  api.patch(`/products/${id}/`, data).then(res => res.data);

export const deleteProduct = (id: number) => api.delete(`/products/${id}/`).then(res => res.data);

export const createCategory = (name: string) => api.post('/categories/', { name }).then(res => res.data);

export const deleteCategory = (id: number) => api.delete(`/categories/${id}/`).then(res => res.data);

export const submitReview = (review: Record<string, unknown>) => api.post('/reviews/', review).then(res => res.data);

export const createOrder = (orderData: Record<string, unknown>) => api.post('/orders/', orderData).then(res => res.data);

export const cancelCustomerOrder = (orderId: number) => api.post(`/orders/${orderId}/cancel/`).then(res => res.data);

export const validateDiscountCode = (code: string, subtotal: number) =>
  api.post('/discounts/validate/', { code, subtotal }).then(res => res.data);

export const loginUser = (credentials: { email?: string; phone?: string; identifier?: string; username?: string; password?: string }) =>
  api.post('/auth/login/', credentials).then(res => res.data);

export const googleLogin = (token: string) =>
  api.post('/auth/google/', { token }).then(res => res.data);

export const signupUser = (userData: { name: string; phone: string; email: string; password?: string; shipping_address?: string }) =>
  api.post('/auth/signup/', userData).then(res => res.data);

export const logoutUser = () => api.post('/auth/logout/').then(res => res.data);

export const updateProfile = (data: FormData | Record<string, unknown>) => {
  const isFormData = data instanceof FormData;
  return api.put('/auth/profile/', data, {
    headers: isFormData ? { 'Content-Type': 'multipart/form-data' } : { 'Content-Type': 'application/json' }
  }).then(res => res.data);
};

export const fetchAllUsers = () => api.get('/admin/users/').then(res => res.data);

export const deleteUserAccount = (id: number) => api.delete(`/admin/users/${id}/`).then(res => res.data);

export const fetchAdminAnalytics = () => api.get('/admin/analytics/').then(res => res.data);

export const analyzeProductAI = (id: number) => api.post(`/products/${id}/analyze-ai/`).then(res => res.data);

export const sendSupportChatMessage = (history: unknown[], message: string, context?: string) =>
  api.post('/chat/support/', { history, message, product_context: context }).then(res => res.data);

export const createAdminUser = (data: { name: string; phone: string; email: string; password?: string }) =>
  api.post('/admin/users/create-admin/', data).then(res => res.data);

export const bulkImportCSV = (file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post('/admin/products/bulk-csv/', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }).then(res => res.data);
};

export const bulkDeleteProducts = (productIds: number[]) =>
  api.post('/admin/products/bulk-delete/', { product_ids: productIds }).then(res => res.data);

// ============================================================================
// CUSTOMER SERVICE FAQ KNOWLEDGE BASE API (0-Token Database Guides)
// ============================================================================
export const fetchSupportGuides = () =>
  api.get('/support-guides/').then(res => res.data);

export const createSupportGuide = (data: { title: string; keywords: string; response_markdown: string; is_active?: boolean }) =>
  api.post('/support-guides/', data).then(res => res.data);

export const updateSupportGuide = (id: number, data: Partial<{ title: string; keywords: string; response_markdown: string; is_active: boolean }>) =>
  api.patch(`/support-guides/${id}/`, data).then(res => res.data);

export const deleteSupportGuide = (id: number) =>
  api.delete(`/support-guides/${id}/`).then(res => res.data);

// ============================================================================
// ORDERING & CARE PAGES + VERIFIED ORDER TRACKING
// ============================================================================
export const fetchCarePages = () =>
  deduplicatedGet<CarePagesResponse>('/care/pages/');

export const trackCareOrder = (payload: { reference: string; contact?: string }) =>
  api.post<TrackedOrderResponse>('/care/track-order/', payload).then(res => res.data);

export default api;
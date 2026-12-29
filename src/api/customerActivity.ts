import { http } from './client';

export interface ActivityPayload {
  [key: string]: unknown;
}

export type CustomerActivityTab = string;

export interface CustomerActivity {
  id: string | number;
  [key: string]: any;
}

export interface CustomerActivityEvent {
  id?: string | number;
  [key: string]: any;
}

const safeCall = async <T = any>(fn: () => Promise<{ data: T }>): Promise<T | null> => {
  try {
    const res = await fn();
    return res?.data ?? null;
  } catch {
    return null;
  }
};

// ---- Customer Search Activity APIs ----
export const startCustomerSearch = (payload: ActivityPayload = {}) =>
  safeCall(() => http.post('/customer-activities/search/start', payload));

export const updateCustomerSearch = (id: string | number, payload: ActivityPayload = {}) =>
  safeCall(() => http.patch(`/customer-activities/search/${encodeURIComponent(String(id))}`, payload));

export const submitCustomerSearch = (id: string | number, payload: ActivityPayload = {}) =>
  safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/submit`, payload));

export const heartbeatCustomerSearch = (id: string | number, payload: ActivityPayload = {}) =>
  safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/heartbeat`, payload));

export const endCustomerSearch = (id: string | number, payload: ActivityPayload = {}) =>
  safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/end`, payload));

// ---- Visit-Free Modal Activity APIs ----
export const startVisitModal = (payload: ActivityPayload = {}) =>
  safeCall(() => http.post('/customer-activities/visit-modal/start', payload));

export const recordVisitModalEvent = (id: string | number, payload: ActivityPayload = {}) =>
  safeCall(() => http.post(`/customer-activities/visit-modal/${encodeURIComponent(String(id))}/events`, payload));

export const heartbeatVisitModal = (id: string | number, payload: ActivityPayload = {}) =>
  safeCall(() => http.post(`/customer-activities/visit-modal/${encodeURIComponent(String(id))}/heartbeat`, payload));

// ---- Property View Tracking APIs ----
export const startPropertyViewActivity = (payload: ActivityPayload = {}) =>
  safeCall(() => http.post('/property-view-activities/start', payload));

export const heartbeatPropertyViewActivity = (sessionId: string | number, payload: ActivityPayload = {}) =>
  safeCall(() => http.post(`/property-view-activities/${encodeURIComponent(String(sessionId))}/heartbeat`, payload));

export const endPropertyViewActivity = (sessionId: string | number, payload: ActivityPayload = {}) =>
  safeCall(() => http.post(`/property-view-activities/${encodeURIComponent(String(sessionId))}/end`, payload));

// ---- Admin Customer Activity Viewer APIs ----
export const getCustomerActivityPage = async (
  tab?: string,
  params?: unknown,
  _extra?: unknown,
): Promise<any> =>
  safeCall(() =>
    http.get('/admin/customer-activities', {
      params: typeof params === 'object' && params !== null ? { tab, ...(params as Record<string, unknown>) } : { tab, page: params },
    }),
  );

export const getCustomerActivityEvents = async (
  id: string | number,
  _extra?: unknown,
): Promise<any> =>
  safeCall(() => http.get(`/admin/customer-activities/${encodeURIComponent(String(id))}/events`));

export const getCustomerActivityUnacknowledgedCount = async (_extra?: unknown): Promise<any> =>
  safeCall(() => http.get('/admin/customer-activities/unacknowledged-count'));

export const acknowledgeCustomerActivity = async (
  id: string | number,
  _extra?: unknown,
): Promise<any> =>
  safeCall(() => http.post(`/admin/customer-activities/${encodeURIComponent(String(id))}/acknowledge`));

export const customerActivityApi = {
  startSearch: startCustomerSearch,
  updateSearch: updateCustomerSearch,
  submitSearch: submitCustomerSearch,
  heartbeatSearch: heartbeatCustomerSearch,
  endSearch: endCustomerSearch,
  startVisitModal,
  recordVisitModalEvent,
  heartbeatVisitModal,
  startPropertyView: startPropertyViewActivity,
  heartbeatPropertyView: heartbeatPropertyViewActivity,
  endPropertyView: endPropertyViewActivity,
  getCustomerActivityPage,
  getCustomerActivityEvents,
  getCustomerActivityUnacknowledgedCount,
  acknowledgeCustomerActivity,
};

export default customerActivityApi;

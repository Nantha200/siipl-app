import { http } from './client';

export type ActivitySessionId = string | number;

export interface ActivityPayload {
  [key: string]: unknown;
}

export function extractSessionId(value: unknown): ActivitySessionId | null {
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  const candidate = obj.id ?? obj.sessionId ?? (obj.data as Record<string, unknown> | undefined)?.id ?? (obj.data as Record<string, unknown> | undefined)?.sessionId;
  return typeof candidate === 'string' || typeof candidate === 'number' ? candidate : null;
}

export type CustomerActivityTab = 'PROPERTY_VIEWING' | 'SEARCH' | 'VISIT_MODAL' | string;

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

// ---- Admin / Staff Customer Activity Viewer APIs ----
export const getCustomerActivityPage = async (
  tab?: string,
  params?: unknown,
  _extra?: unknown,
): Promise<any> => {
  const normalizedTab = String(tab || 'PROPERTY_VIEWING').toUpperCase();
  const queryParams =
    typeof params === 'object' && params !== null
      ? { ...(params as Record<string, unknown>) }
      : { page: typeof params === 'number' ? params : 0, size: 20 };

  if (normalizedTab === 'PROPERTY_VIEWING') {
    return safeCall(() => http.get('/property-view-activities/admin', { params: queryParams }));
  }
  return safeCall(() =>
    http.get('/customer-activities/admin', {
      params: { ...queryParams, activityType: normalizedTab },
    }),
  );
};

export const getCustomerActivityEvents = async (
  id: string | number,
  _extra?: unknown,
): Promise<any> =>
  safeCall(() => http.get(`/customer-activities/admin/${encodeURIComponent(String(id))}/events`));

export const getCustomerActivityUnacknowledgedCount = async (
  tab?: unknown,
): Promise<any> => {
  const normalizedTab = String(tab || 'PROPERTY_VIEWING').toUpperCase();
  if (normalizedTab === 'PROPERTY_VIEWING') {
    return safeCall(() => http.get('/property-view-activities/admin/unacknowledged-count'));
  }
  return safeCall(() =>
    http.get('/customer-activities/admin/unacknowledged-count', {
      params: { activityType: normalizedTab },
    }),
  );
};

export const getCustomerActivityCustomerCount = async (
  tab: 'SEARCH' | 'VISIT_MODAL' | string,
): Promise<any> =>
  safeCall(() =>
    http.get('/customer-activities/admin/customer-count', {
      params: { activityType: String(tab).toUpperCase() },
    }),
  );

export const acknowledgeCustomerActivity = async (
  id: string | number,
  tab?: unknown,
): Promise<any> => {
  const normalizedTab = String(tab || 'PROPERTY_VIEWING').toUpperCase();
  if (normalizedTab === 'PROPERTY_VIEWING') {
    return safeCall(() =>
      http.patch(`/property-view-activities/admin/${encodeURIComponent(String(id))}/acknowledge`),
    );
  }
  return safeCall(() =>
    http.patch(`/customer-activities/admin/${encodeURIComponent(String(id))}/acknowledge`),
  );
};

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
  getCustomerActivityCustomerCount,
  acknowledgeCustomerActivity,
};

export default customerActivityApi;

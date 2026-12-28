import { http } from './client';

export interface ActivityPayload {
  [key: string]: unknown;
}

const safeCall = async <T = any>(fn: () => Promise<{ data: T }>): Promise<T | null> => {
  try {
    const res = await fn();
    return res?.data ?? null;
  } catch {
    return null;
  }
};

export const customerActivityApi = {
  // ---- Customer Search Activity APIs ----
  startSearch: (payload: ActivityPayload = {}) =>
    safeCall(() => http.post('/customer-activities/search/start', payload)),

  updateSearch: (id: string | number, payload: ActivityPayload = {}) =>
    safeCall(() => http.patch(`/customer-activities/search/${encodeURIComponent(String(id))}`, payload)),

  submitSearch: (id: string | number, payload: ActivityPayload = {}) =>
    safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/submit`, payload)),

  heartbeatSearch: (id: string | number, payload: ActivityPayload = {}) =>
    safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/heartbeat`, payload)),

  endSearch: (id: string | number, payload: ActivityPayload = {}) =>
    safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/end`, payload)),

  // ---- Visit-Free Modal Activity APIs ----
  startVisitModal: (payload: ActivityPayload = {}) =>
    safeCall(() => http.post('/customer-activities/visit-modal/start', payload)),

  recordVisitModalEvent: (id: string | number, payload: ActivityPayload = {}) =>
    safeCall(() => http.post(`/customer-activities/visit-modal/${encodeURIComponent(String(id))}/events`, payload)),

  heartbeatVisitModal: (id: string | number, payload: ActivityPayload = {}) =>
    safeCall(() => http.post(`/customer-activities/visit-modal/${encodeURIComponent(String(id))}/heartbeat`, payload)),

  // ---- Property View Tracking APIs ----
  startPropertyView: (payload: ActivityPayload = {}) =>
    safeCall(() => http.post('/property-view-activities/start', payload)),

  heartbeatPropertyView: (sessionId: string | number, payload: ActivityPayload = {}) =>
    safeCall(() => http.post(`/property-view-activities/${encodeURIComponent(String(sessionId))}/heartbeat`, payload)),

  endPropertyView: (sessionId: string | number, payload: ActivityPayload = {}) =>
    safeCall(() => http.post(`/property-view-activities/${encodeURIComponent(String(sessionId))}/end`, payload)),
};

export default customerActivityApi;

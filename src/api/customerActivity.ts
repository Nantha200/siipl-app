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

export type ActivitySessionId = string | number;

const hasValidId = (id: ActivitySessionId | null | undefined): id is ActivitySessionId => {
  if (id === null || id === undefined) return false;
  if (typeof id === 'number') return Number.isFinite(id);
  const trimmed = String(id).trim();
  return trimmed !== '' && trimmed !== 'null' && trimmed !== 'undefined' && trimmed !== '[object Object]';
};

export function extractSessionId(payload: unknown): ActivitySessionId | null {
  if (payload === null || payload === undefined) return null;
  if (typeof payload === 'number') return Number.isFinite(payload) ? payload : null;
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof payload !== 'object' || Array.isArray(payload)) return null;

  const record = payload as Record<string, unknown>;
  const directKeys = ['sessionId', 'id', 'activityId', 'searchId', 'visitModalId'] as const;
  for (const key of directKeys) {
    const val = record[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim()) return val.trim();
  }

  const nestedKeys = ['data', 'result', 'activity', 'session'] as const;
  for (const key of nestedKeys) {
    if (record[key] && typeof record[key] === 'object') {
      const nested = extractSessionId(record[key]);
      if (nested !== null) return nested;
    }
  }

  return null;
}

// ---- Customer Search Activity APIs ----
export const startCustomerSearch = async (payload: ActivityPayload = {}): Promise<ActivitySessionId | null> => {
  const data = await safeCall(() => http.post('/customer-activities/search/start', payload));
  return extractSessionId(data);
};

export const updateCustomerSearch = (id: ActivitySessionId | null | undefined, payload: ActivityPayload = {}) => {
  if (!hasValidId(id)) return Promise.resolve(null);
  return safeCall(() => http.patch(`/customer-activities/search/${encodeURIComponent(String(id))}`, payload));
};

export const submitCustomerSearch = (id: ActivitySessionId | null | undefined, payload: ActivityPayload = {}) => {
  if (!hasValidId(id)) return Promise.resolve(null);
  return safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/submit`, payload));
};

export const heartbeatCustomerSearch = (id: ActivitySessionId | null | undefined, payload: ActivityPayload = {}) => {
  if (!hasValidId(id)) return Promise.resolve(null);
  return safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/heartbeat`, payload));
};

export const endCustomerSearch = (id: ActivitySessionId | null | undefined, payload: ActivityPayload = {}) => {
  if (!hasValidId(id)) return Promise.resolve(null);
  return safeCall(() => http.post(`/customer-activities/search/${encodeURIComponent(String(id))}/end`, payload));
};

// ---- Visit-Free Modal Activity APIs ----
export const startVisitModal = async (payload: ActivityPayload = {}): Promise<ActivitySessionId | null> => {
  const data = await safeCall(() => http.post('/customer-activities/visit-modal/start', payload));
  return extractSessionId(data);
};

export const recordVisitModalEvent = (id: ActivitySessionId | null | undefined, payload: ActivityPayload = {}) => {
  if (!hasValidId(id)) return Promise.resolve(null);
  return safeCall(() => http.post(`/customer-activities/visit-modal/${encodeURIComponent(String(id))}/events`, payload));
};

export const heartbeatVisitModal = (id: ActivitySessionId | null | undefined, payload: ActivityPayload = {}) => {
  if (!hasValidId(id)) return Promise.resolve(null);
  return safeCall(() => http.post(`/customer-activities/visit-modal/${encodeURIComponent(String(id))}/heartbeat`, payload));
};

// ---- Property View Tracking APIs ----
export const startPropertyViewActivity = async (payload: ActivityPayload = {}): Promise<ActivitySessionId | null> => {
  const data = await safeCall(() => http.post('/property-view-activities/start', payload));
  return extractSessionId(data);
};

export const heartbeatPropertyViewActivity = (
  sessionId: ActivitySessionId | null | undefined,
  payload: ActivityPayload = {},
) => {
  if (!hasValidId(sessionId)) return Promise.resolve(null);
  return safeCall(() =>
    http.post(`/property-view-activities/${encodeURIComponent(String(sessionId))}/heartbeat`, payload),
  );
};

export const endPropertyViewActivity = (
  sessionId: ActivitySessionId | null | undefined,
  payload: ActivityPayload = {},
) => {
  if (!hasValidId(sessionId)) return Promise.resolve(null);
  return safeCall(() =>
    http.post(`/property-view-activities/${encodeURIComponent(String(sessionId))}/end`, payload),
  );
};

// ---- Admin Customer Activity Viewer APIs ----
export const getCustomerActivityPage = async (
  tab?: string,
  pageOrParams?: unknown,
  size?: number,
): Promise<{ records: CustomerActivity[]; totalElements: number }> => {
  const params =
    typeof pageOrParams === 'object' && pageOrParams !== null
      ? { tab, ...(pageOrParams as Record<string, unknown>) }
      : { tab, page: pageOrParams ?? 0, ...(size !== undefined ? { size } : {}) };
  const res = await http.get('/admin/customer-activities', { params });
  const data = res?.data;
  const records = Array.isArray(data)
    ? data
    : Array.isArray(data?.records)
      ? data.records
      : Array.isArray(data?.content)
        ? data.content
        : Array.isArray(data?.data)
          ? data.data
          : [];
  const totalElements =
    typeof data?.totalElements === 'number'
      ? data.totalElements
      : typeof data?.total === 'number'
        ? data.total
        : records.length;
  return { records, totalElements };
};

export const getCustomerActivityEvents = async (
  id: string | number,
  _extra?: unknown,
): Promise<CustomerActivityEvent[]> => {
  const res = await http.get(`/admin/customer-activities/${encodeURIComponent(String(id))}/events`);
  const data = res?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.events)) return data.events;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.content)) return data.content;
  return [];
};

export const getCustomerActivityUnacknowledgedCount = async (tab?: string): Promise<number> => {
  const res = await http.get('/admin/customer-activities/unacknowledged-count', {
    params: tab ? { tab } : undefined,
  });
  const data = res?.data;
  if (typeof data === 'number') return data;
  if (typeof data?.count === 'number') return data.count;
  if (typeof data?.unacknowledgedCount === 'number') return data.unacknowledgedCount;
  return 0;
};

export const acknowledgeCustomerActivity = async (
  tabOrId: string | number,
  maybeId?: string | number,
): Promise<any> => {
  const targetId = maybeId !== undefined ? maybeId : tabOrId;
  const tab = maybeId !== undefined ? String(tabOrId) : undefined;
  const res = await http.post(
    `/admin/customer-activities/${encodeURIComponent(String(targetId))}/acknowledge`,
    tab ? { tab } : undefined,
  );
  return res?.data ?? null;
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
  acknowledgeCustomerActivity,
};

export default customerActivityApi;

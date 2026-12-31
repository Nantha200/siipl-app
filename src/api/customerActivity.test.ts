import { http } from './client';
import {
  acknowledgeCustomerActivity,
  endCustomerSearch,
  endPropertyViewActivity,
  extractSessionId,
  getCustomerActivityEvents,
  getCustomerActivityPage,
  getCustomerActivityUnacknowledgedCount,
  heartbeatCustomerSearch,
  heartbeatPropertyViewActivity,
  heartbeatVisitModal,
  recordVisitModalEvent,
  startCustomerSearch,
  startPropertyViewActivity,
  startVisitModal,
  submitCustomerSearch,
  updateCustomerSearch,
} from './customerActivity';

jest.mock('./client', () => ({
  http: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
  },
}));

describe('customerActivity API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('extractSessionId handles primitives, objects, and nested envelopes', () => {
    expect(extractSessionId(42)).toBe(42);
    expect(extractSessionId('sess-1')).toBe('sess-1');
    expect(extractSessionId({ id: 101 })).toBe(101);
    expect(extractSessionId({ sessionId: 'pv-99' })).toBe('pv-99');
    expect(extractSessionId({ data: { sessionId: 'nested-7' } })).toBe('nested-7');
    expect(extractSessionId(null)).toBeNull();
    expect(extractSessionId({})).toBeNull();
  });

  test('Customer Search Activity APIs call expected endpoints and extract ID', async () => {
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { id: 55 } });
    (http.patch as jest.Mock).mockResolvedValueOnce({ data: { ok: true } });
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { ok: true } });
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { ok: true } });
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { ok: true } });

    const id = await startCustomerSearch({ listingType: 'RENT' });
    expect(id).toBe(55);
    expect(http.post).toHaveBeenCalledWith('/customer-activities/search/start', { listingType: 'RENT' });

    await updateCustomerSearch(id, { propertyType: 'Apartment' });
    expect(http.patch).toHaveBeenCalledWith('/customer-activities/search/55', { propertyType: 'Apartment' });

    await submitCustomerSearch(id, { criteria: { propertyType: 'Apartment' } });
    expect(http.post).toHaveBeenCalledWith('/customer-activities/search/55/submit', {
      criteria: { propertyType: 'Apartment' },
    });

    await heartbeatCustomerSearch(id);
    expect(http.post).toHaveBeenCalledWith('/customer-activities/search/55/heartbeat', {});

    await endCustomerSearch(id);
    expect(http.post).toHaveBeenCalledWith('/customer-activities/search/55/end', {});
  });

  test('Visit-Free Modal Activity APIs call expected endpoints and extract ID', async () => {
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { sessionId: 'vm-12' } });
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { ok: true } });
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { ok: true } });

    const id = await startVisitModal({ propertyId: 10, modalType: 'BOOK_FREE_SITE_VISIT' });
    expect(id).toBe('vm-12');
    expect(http.post).toHaveBeenCalledWith('/customer-activities/visit-modal/start', {
      propertyId: 10,
      modalType: 'BOOK_FREE_SITE_VISIT',
    });

    await recordVisitModalEvent(id, { eventType: 'MODAL_OPENED' });
    expect(http.post).toHaveBeenCalledWith('/customer-activities/visit-modal/vm-12/events', {
      eventType: 'MODAL_OPENED',
    });

    await heartbeatVisitModal(id);
    expect(http.post).toHaveBeenCalledWith('/customer-activities/visit-modal/vm-12/heartbeat', {});
  });

  test('Property View Tracking APIs call expected endpoints and extract sessionId', async () => {
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { data: { sessionId: 'pv-88' } } });
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { ok: true } });
    (http.post as jest.Mock).mockResolvedValueOnce({ data: { ok: true } });

    const sessionId = await startPropertyViewActivity({ propertyId: 77, propertyType: 'BUY' });
    expect(sessionId).toBe('pv-88');
    expect(http.post).toHaveBeenCalledWith('/property-view-activities/start', {
      propertyId: 77,
      propertyType: 'BUY',
    });

    await heartbeatPropertyViewActivity(sessionId);
    expect(http.post).toHaveBeenCalledWith('/property-view-activities/pv-88/heartbeat', {});

    await endPropertyViewActivity(sessionId);
    expect(http.post).toHaveBeenCalledWith('/property-view-activities/pv-88/end', {});
  });

  test('session-scoped calls ignore null/undefined/invalid IDs without hitting HTTP', async () => {
    await updateCustomerSearch(null as any, { keyword: 'test' });
    await submitCustomerSearch(undefined as any, {});
    await heartbeatCustomerSearch('');
    await endCustomerSearch(null as any);
    await recordVisitModalEvent(null as any, { eventType: 'MODAL_OPENED' });
    await heartbeatVisitModal(undefined as any);
    await heartbeatPropertyViewActivity(null as any);
    await endPropertyViewActivity('[object Object]');

    expect(http.post).not.toHaveBeenCalled();
    expect(http.patch).not.toHaveBeenCalled();
  });

  test('Admin Customer Activity Viewer helpers normalize responses', async () => {
    (http.get as jest.Mock).mockResolvedValueOnce({
      data: { content: [{ id: 1 }], totalElements: 1 },
    });
    const page = await getCustomerActivityPage('SEARCH', 0, 20);
    expect(http.get).toHaveBeenCalledWith('/admin/customer-activities', {
      params: { tab: 'SEARCH', page: 0, size: 20 },
    });
    expect(page).toEqual({ records: [{ id: 1 }], totalElements: 1 });

    (http.get as jest.Mock).mockResolvedValueOnce({ data: { events: [{ id: 9 }] } });
    const events = await getCustomerActivityEvents(1);
    expect(events).toEqual([{ id: 9 }]);

    (http.get as jest.Mock).mockResolvedValueOnce({ data: { count: 4 } });
    const count = await getCustomerActivityUnacknowledgedCount('SEARCH');
    expect(count).toBe(4);

    (http.post as jest.Mock).mockResolvedValueOnce({ data: { acknowledged: true } });
    await acknowledgeCustomerActivity('SEARCH', 1);
    expect(http.post).toHaveBeenCalledWith('/admin/customer-activities/1/acknowledge', {
      tab: 'SEARCH',
    });
  });
});

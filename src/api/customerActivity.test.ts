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

  test('extractSessionId supports nested id and sessionId shapes', () => {
    expect(extractSessionId(42)).toBe(42);
    expect(extractSessionId('abc')).toBe('abc');
    expect(extractSessionId({ id: 55 })).toBe(55);
    expect(extractSessionId({ sessionId: 'vm-12' })).toBe('vm-12');
    expect(extractSessionId({ data: { sessionId: 'pv-88' } })).toBe('pv-88');
    expect(extractSessionId(null)).toBeNull();
  });

  test('Customer Search Activity APIs call expected endpoints', async () => {
    (http.post as jest.Mock).mockResolvedValue({ data: { id: 55 } });
    (http.patch as jest.Mock).mockResolvedValue({ data: { ok: true } });

    const res = await startCustomerSearch({ listingType: 'RENT' });
    expect(extractSessionId(res)).toBe(55);
    expect(http.post).toHaveBeenCalledWith('/customer-activities/search/start', { listingType: 'RENT' });

    await updateCustomerSearch(55, { propertyType: 'Apartment' });
    expect(http.patch).toHaveBeenCalledWith('/customer-activities/search/55', { propertyType: 'Apartment' });

    await submitCustomerSearch(55, { criteria: { propertyType: 'Apartment' } });
    expect(http.post).toHaveBeenCalledWith('/customer-activities/search/55/submit', {
      criteria: { propertyType: 'Apartment' },
    });

    await heartbeatCustomerSearch(55);
    expect(http.post).toHaveBeenCalledWith('/customer-activities/search/55/heartbeat', {});

    await endCustomerSearch(55);
    expect(http.post).toHaveBeenCalledWith('/customer-activities/search/55/end', {});
  });

  test('Visit-Free Modal Activity APIs call expected endpoints', async () => {
    (http.post as jest.Mock).mockResolvedValue({ data: { sessionId: 'vm-12' } });

    const res = await startVisitModal({ propertyId: 10, modalType: 'BOOK_FREE_SITE_VISIT' });
    expect(extractSessionId(res)).toBe('vm-12');
    expect(http.post).toHaveBeenCalledWith('/customer-activities/visit-modal/start', {
      propertyId: 10,
      modalType: 'BOOK_FREE_SITE_VISIT',
    });

    await recordVisitModalEvent('vm-12', { eventType: 'MODAL_OPENED' });
    expect(http.post).toHaveBeenCalledWith('/customer-activities/visit-modal/vm-12/events', {
      eventType: 'MODAL_OPENED',
    });

    await heartbeatVisitModal('vm-12');
    expect(http.post).toHaveBeenCalledWith('/customer-activities/visit-modal/vm-12/heartbeat', {});
  });

  test('Property View Tracking APIs call expected endpoints', async () => {
    (http.post as jest.Mock).mockResolvedValue({ data: { data: { sessionId: 'pv-88' } } });

    const res = await startPropertyViewActivity({ propertyId: 77, propertyType: 'BUY' });
    expect(extractSessionId(res)).toBe('pv-88');
    expect(http.post).toHaveBeenCalledWith('/property-view-activities/start', {
      propertyId: 77,
      propertyType: 'BUY',
    });

    await heartbeatPropertyViewActivity('pv-88');
    expect(http.post).toHaveBeenCalledWith('/property-view-activities/pv-88/heartbeat', {});

    await endPropertyViewActivity('pv-88');
    expect(http.post).toHaveBeenCalledWith('/property-view-activities/pv-88/end', {});
  });

  test('Admin Customer Activity Viewer helpers call expected live endpoints', async () => {
    (http.get as jest.Mock).mockResolvedValueOnce({
      data: { content: [{ id: 1 }], totalElements: 1 },
    });
    await getCustomerActivityPage('SEARCH', 0, 20);
    expect(http.get).toHaveBeenCalledWith('/customer-activities/admin', {
      params: { activityType: 'SEARCH', page: 0, size: 20 },
    });

    (http.get as jest.Mock).mockResolvedValueOnce({ data: { events: [{ id: 9 }] } });
    const events = await getCustomerActivityEvents(1);
    expect(events).toEqual({ events: [{ id: 9 }] });

    (http.get as jest.Mock).mockResolvedValueOnce({ data: { count: 4 } });
    await getCustomerActivityUnacknowledgedCount('SEARCH');
    expect(http.get).toHaveBeenCalledWith('/customer-activities/admin/unacknowledged-count', {
      params: { activityType: 'SEARCH' },
    });

    (http.patch as jest.Mock).mockResolvedValueOnce({ data: { acknowledged: true } });
    await acknowledgeCustomerActivity(1, 'SEARCH');
    expect(http.patch).toHaveBeenCalledWith('/customer-activities/admin/1/acknowledge');
  });
});

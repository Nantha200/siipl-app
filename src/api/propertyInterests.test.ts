import { apiGet, apiPost } from './client';
import { sessionStore } from './auth';
import {
  getMyPropertyInterests,
  removePropertyInterest,
  togglePropertyInterest,
} from './propertyInterests';

jest.mock('./client', () => ({
  apiGet: jest.fn(),
  apiPost: jest.fn(),
}));

describe('propertyInterests API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStore.setSession({
      token: 'jwt-customer-token',
      loginTime: new Date().toISOString(),
      user: { id: 101, name: 'Test Customer', email: 'c@example.com', role: 'CUSTOMER' },
    });
  });

  test('togglePropertyInterest requires logged-in customer and positive numeric propertyId', async () => {
    sessionStore.setSession(null);
    await expect(togglePropertyInterest(10023)).rejects.toThrow(/sign in/i);

    sessionStore.setSession({
      token: 'jwt-customer-token',
      loginTime: new Date().toISOString(),
      user: { id: 101, name: 'Test Customer', email: 'c@example.com', role: 'CUSTOMER' },
    });
    await expect(togglePropertyInterest(0)).rejects.toThrow(/positive numeric ID/i);
  });

  test('togglePropertyInterest returns isInterested=true when object with id is returned', async () => {
    (apiPost as jest.Mock).mockResolvedValueOnce({
      id: 77,
      userId: 101,
      propertyId: 10023,
      status: 'OPEN',
    });

    const result = await togglePropertyInterest('10023');
    expect(apiPost).toHaveBeenCalledWith('/property-interests', { propertyId: 10023 });
    expect(result).toEqual({
      isInterested: true,
      interest: {
        id: 77,
        userId: 101,
        propertyId: 10023,
        status: 'OPEN',
      },
    });
  });

  test('togglePropertyInterest / removePropertyInterest handle empty or null 201 body cleanly', async () => {
    (apiPost as jest.Mock).mockResolvedValueOnce(null);
    await expect(togglePropertyInterest(10023)).resolves.toEqual({
      isInterested: false,
      interest: null,
    });

    (apiPost as jest.Mock).mockResolvedValueOnce('');
    await expect(removePropertyInterest(10023)).resolves.toEqual({
      isInterested: false,
      interest: null,
    });
  });

  test('getMyPropertyInterests returns normalized list and empty array for guests', async () => {
    (apiGet as jest.Mock).mockResolvedValueOnce([
      { id: 1, propertyId: 10023, status: 'REFOLLOWUP' },
      { id: 2, propertyId: 10024, status: 'CONVERTED' },
    ]);

    const items = await getMyPropertyInterests();
    expect(apiGet).toHaveBeenCalledWith('/property-interests/my-interests');
    expect(items).toHaveLength(2);
    expect(items[0].status).toBe('REFOLLOWUP');

    sessionStore.setSession(null);
    await expect(getMyPropertyInterests()).resolves.toEqual([]);
  });
});

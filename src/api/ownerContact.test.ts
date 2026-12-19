import { http } from './client';
import { sessionStore } from './auth';
import {
  DEFAULT_FREE_UNLOCKS,
  isContactAccessActive,
  normalizePropertyType,
  ownerContactStore,
  unlockPropertyOwnerContact,
} from './ownerContact';

jest.mock('./client', () => ({
  http: {
    post: jest.fn(),
  },
}));

describe('ownerContact API and store', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ownerContactStore.clear();
    sessionStore.setSession({
      token: 'jwt-customer-token',
      loginTime: new Date().toISOString(),
      user: { id: 101, name: 'Test Customer', email: 'c@example.com', role: 'CUSTOMER' },
    });
  });

  test('normalizePropertyType strictly returns RENT or LEASE (never BUY/SALE)', () => {
    expect(normalizePropertyType('RENT')).toBe('RENT');
    expect(normalizePropertyType('rent')).toBe('RENT');
    expect(normalizePropertyType('LEASE')).toBe('LEASE');
    expect(normalizePropertyType('lease')).toBe('LEASE');
    expect(normalizePropertyType('SALE')).toBe('RENT');
    expect(normalizePropertyType('BUY')).toBe('RENT');
    expect(normalizePropertyType(undefined)).toBe('RENT');
  });

  test('isContactAccessActive respects accessActive and expiresAt', () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const past = new Date(Date.now() - 60 * 1000).toISOString();

    expect(isContactAccessActive({ propertyId: 1, propertyType: 'RENT', accessActive: true, expiresAt: future })).toBe(true);
    expect(isContactAccessActive({ propertyId: 1, propertyType: 'RENT', accessActive: false, expiresAt: future })).toBe(false);
    expect(isContactAccessActive({ propertyId: 1, propertyType: 'RENT', accessActive: true, expiresAt: past })).toBe(false);
  });

  test('unlockPropertyOwnerContact requires authenticated user and valid RENT/LEASE endpoint', async () => {
    sessionStore.setSession(null);
    await expect(unlockPropertyOwnerContact('RENT', 10023)).rejects.toThrow(/sign in/i);

    sessionStore.setSession({
      token: 'jwt-customer-token',
      loginTime: new Date().toISOString(),
      user: { id: 101, name: 'Test Customer', email: 'c@example.com', role: 'CUSTOMER' },
    });

    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    (http.post as jest.Mock).mockResolvedValueOnce({
      data: {
        propertyId: 10023,
        propertyType: 'LEASE',
        sellerName: 'Arun Owner',
        sellerPhone: '+919876543210',
        sellerEmail: 'owner@example.com',
        unlockedCount: 1,
        remainingCount: 4,
        expiresAt: future,
        accessActive: true,
      },
    });

    const res = await unlockPropertyOwnerContact('lease', 10023);
    expect(http.post).toHaveBeenCalledWith('/owner-contact/unlock/LEASE/10023');
    expect(res.sellerName).toBe('Arun Owner');
    expect(ownerContactStore.isUnlocked('LEASE', 10023)).toBe(true);
    expect(ownerContactStore.getQuota()).toEqual({ unlockedCount: 1, remainingCount: 4 });
  });

  test('enforces 5-property limit and 24-hour expiry', () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    for (let i = 1; i <= DEFAULT_FREE_UNLOCKS; i += 1) {
      ownerContactStore.registerUnlockedContact({
        propertyId: i,
        propertyType: 'RENT',
        sellerName: `Owner ${i}`,
        unlockedCount: i,
        remainingCount: DEFAULT_FREE_UNLOCKS - i,
        expiresAt: future,
        accessActive: true,
      });
    }

    // Re-opening an already unlocked property within 24h is allowed
    expect(ownerContactStore.canUnlock('RENT', 1)).toBe(true);
    // Unlocking a 6th distinct property is blocked
    expect(ownerContactStore.canUnlock('RENT', 99)).toBe(false);

    // Marking expired disables all unlocks
    ownerContactStore.markAccessExpired();
    expect(ownerContactStore.isAccessExpired()).toBe(true);
    expect(ownerContactStore.canUnlock('RENT', 1)).toBe(false);
  });
});

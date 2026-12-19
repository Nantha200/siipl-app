import {
  buildPropertyShareMessage,
  getAndroidPackageId,
} from './propertyShare';

describe('propertyShare', () => {
  it('resolves the Android package ID with fallback', () => {
    expect(getAndroidPackageId()).toBe('com.santhoshinfinityinfra.app');
  });

  it('formats RENT share message with monthly suffix and Infonest branding', () => {
    const payload = buildPropertyShareMessage({
      listingType: 'RENT',
      title: '2BHK Luxury Apartment',
      city: 'Bengaluru',
      price: 25000,
      description: 'Spacious east-facing flat near metro.',
      shareUrl: 'https://infonest.co.in/rent/42',
    });

    expect(payload.title).toBe('2BHK Luxury Apartment');
    expect(payload.url).toBe('https://infonest.co.in/rent/42');
    expect(payload.message).toContain('🏠 [RENT] 2BHK Luxury Apartment');
    expect(payload.message).toContain('📍 Bengaluru');
    expect(payload.message).toContain('💰 ₹25,000 / month');
    expect(payload.message).toContain('Spacious east-facing flat near metro.');
    expect(payload.message).toContain(
      'Published on Infonest — Verified Property & Management Portal.',
    );
    expect(payload.message).toContain(
      'https://play.google.com/store/apps/details?id=com.santhoshinfinityinfra.app',
    );
    expect(payload.message).toContain('https://infonest.co.in/rent/42');
  });

  it('formats LEASE and BUY / SALE messages without monthly suffix', () => {
    const leasePayload = buildPropertyShareMessage({
      listingType: 'LEASE',
      title: '5BHK Villa',
      city: 'Coimbatore',
      price: 150000,
      shareUrl: 'https://infonest.co.in/lease/7',
    });

    expect(leasePayload.message).toContain('🏠 [LEASE] 5BHK Villa');
    expect(leasePayload.message).toContain('💰 ₹1,50,000');
    expect(leasePayload.message).not.toContain('/ month');
    expect(leasePayload.message).toContain('Verified property listing on Infonest.');

    const buyPayload = buildPropertyShareMessage({
      listingType: 'BUY / SALE',
      title: 'Corner Villa Plot',
      city: 'Chennai',
      price: 4500000,
      shareUrl: 'https://infonest.co.in/property-details/99',
    });

    expect(buyPayload.message).toContain('🏠 [BUY / SALE] Corner Villa Plot');
    expect(buyPayload.message).toContain('💰 ₹45,00,000');
    expect(buyPayload.message).not.toContain('/ month');
  });

  it('omits empty city and zero/missing price and truncates long descriptions to 140 chars', () => {
    const longDesc = 'A'.repeat(180);
    const payload = buildPropertyShareMessage({
      listingType: 'RENT',
      title: '',
      city: '   ',
      price: 0,
      description: longDesc,
      shareUrl: 'https://infonest.co.in/rent/1',
    });

    expect(payload.title).toBe('Property');
    expect(payload.message).toContain('🏠 [RENT] Property');
    expect(payload.message).not.toContain('📍');
    expect(payload.message).not.toContain('💰');
    expect(payload.message).toContain(`${'A'.repeat(137)}...`);
  });
});

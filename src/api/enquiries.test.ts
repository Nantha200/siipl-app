import { apiPost } from './client';
import { ApiError } from './errors';
import { createEnquiry, resolveValidPropertyType } from './enquiries';

jest.mock('./client', () => ({
  apiPost: jest.fn(),
}));

describe('enquiries API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('resolveValidPropertyType returns only backend-accepted UserEnquiryService values', () => {
    expect(resolveValidPropertyType('Apartment')).toBe('Apartment');
    expect(resolveValidPropertyType('Independent House')).toBe('Independent house');
    expect(resolveValidPropertyType('Villa')).toBe('Villa');
    expect(resolveValidPropertyType('PG')).toBe('PG');
    expect(resolveValidPropertyType('Room')).toBe('Room');
    expect(resolveValidPropertyType('Commercial')).toBe('Other residential property');
    expect(resolveValidPropertyType('Plot')).toBe('Other residential property');
  });

  test('general enquiry posts to /enquiries with general fields', async () => {
    (apiPost as jest.Mock).mockResolvedValueOnce({ success: true });

    await createEnquiry({
      name: 'Kiran',
      phone: '9876543210',
      email: 'kiran@example.com',
      location: 'Bengaluru',
      message: 'Construction enquiry',
      enquiryType: 'GENERAL',
      projectId: 12,
    });

    expect(apiPost).toHaveBeenCalledWith('/enquiries', {
      name: 'Kiran',
      phone: '9876543210',
      email: 'kiran@example.com',
      location: 'Bengaluru',
      message: 'Construction enquiry',
      projectId: 12,
    });
  });

  test('rent/lease enquiry posts to /user-enquiries with exact backend schema and omits blank optionals', async () => {
    const futureDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    (apiPost as jest.Mock).mockResolvedValueOnce({
      success: true,
      message: 'Enquiry submitted',
      enquiryReference: 'ENQ-2026-1042',
      status: 'NEW',
      submittedAt: '2026-12-18T12:30:00Z',
    });

    const res = await createEnquiry({
      name: 'Ananya',
      phone: '9876543210',
      email: 'ananya@example.com',
      preferredCity: 'Coimbatore',
      lookingFor: 'lease',
      propertyType: 'Independent House',
      bedroomPreference: '2 BHK',
      monthlyBudget: 25000,
      preferredMoveInDate: futureDate,
      numberOfOccupants: 3,
      preferredFor: 'families',
      preferredContactMethod: 'both',
      message: 'Looking for a quiet neighborhood',
    });

    expect(apiPost).toHaveBeenCalledWith('/user-enquiries', {
      customerName: 'Ananya',
      email: 'ananya@example.com',
      mobileNumber: '+919876543210',
      lookingFor: 'LEASE',
      preferredCity: 'Coimbatore',
      propertyType: 'Independent house',
      bedroomPreference: '2 BHK',
      monthlyBudget: 25000,
      preferredMoveInDate: futureDate,
      numberOfOccupants: 3,
      preferredFor: 'FAMILIES',
      preferredContactMethod: 'BOTH',
      enquiryMessage: 'Looking for a quiet neighborhood',
    });
    expect(res.enquiryReference).toBe('ENQ-2026-1042');
  });

  test('surfaces backend 400 validation errors directly without falling back to /enquiries', async () => {
    (apiPost as jest.Mock).mockRejectedValueOnce(
      new ApiError('client', 'Preferred city is invalid.', 400),
    );

    await expect(
      createEnquiry({
        name: 'Ananya',
        phone: '9876543210',
        email: 'ananya@example.com',
        preferredCity: 'Coimbatore',
        lookingFor: 'RENT',
        propertyType: 'Villa',
        message: 'Need a 3BHK villa',
      }),
    ).rejects.toThrow('Preferred city is invalid.');

    expect(apiPost).toHaveBeenCalledTimes(1);
    expect(apiPost).toHaveBeenCalledWith('/user-enquiries', expect.any(Object));
  });
});

import type {
  BedroomPreference,
  EnquiryPayload,
  PreferredContactMethod,
  PreferredFor,
  UserEnquiryPropertyType,
  UserEnquiryResponse,
} from '../types/api';
import { ApiError, toApiError } from './errors';
import { apiPost } from './client';

export const USER_ENQUIRY_PROPERTY_TYPES: readonly UserEnquiryPropertyType[] = [
  'Apartment',
  'Independent house',
  'Villa',
  'PG',
  'Room',
  'Other residential property',
] as const;

export const BEDROOM_PREFERENCES: readonly BedroomPreference[] = [
  '1 BHK',
  '2 BHK',
  '3 BHK',
  '4+ BHK',
  'NO PREFERENCE',
] as const;

export const PREFERRED_FOR_OPTIONS: readonly PreferredFor[] = [
  'BOYS',
  'GIRLS',
  'FAMILIES',
] as const;

export const PREFERRED_CONTACT_METHODS: readonly PreferredContactMethod[] = [
  'PHONE',
  'EMAIL',
  'BOTH',
] as const;

const MOBILE_RE = /^\+?[0-9][0-9\s()-]{6,23}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalizes propertyType strictly to one of the 6 backend-accepted UserEnquiryService values:
 * 'Apartment' | 'Independent house' | 'Villa' | 'PG' | 'Room' | 'Other residential property'.
 */
export function resolveValidPropertyType(
  propertyType?: string,
  textContext?: string,
): UserEnquiryPropertyType {
  const norm = (propertyType || '').trim();
  const upper = norm.toUpperCase();
  if (upper === 'APARTMENT' || upper === 'FLAT') return 'Apartment';
  if (
    upper === 'INDEPENDENT HOUSE' ||
    upper === 'HOUSE' ||
    upper === 'INDIVIDUAL HOUSE'
  ) {
    return 'Independent house';
  }
  if (upper === 'VILLA') return 'Villa';
  if (upper === 'PG' || upper === 'PAYING GUEST') return 'PG';
  if (upper === 'ROOM' || upper === 'SINGLE ROOM') return 'Room';
  if (upper === 'OTHER RESIDENTIAL PROPERTY') return 'Other residential property';

  const text = `${textContext || ''} ${norm}`.toLowerCase();
  if (text.includes('villa')) return 'Villa';
  if (text.includes('independent') || text.includes('house')) return 'Independent house';
  if (/\bpg\b/.test(text) || text.includes('paying guest')) return 'PG';
  if (/\broom\b/.test(text)) return 'Room';
  if (text.includes('apartment') || text.includes('flat')) return 'Apartment';
  if (text.includes('commercial') || text.includes('plot') || text.includes('land')) {
    return 'Other residential property';
  }

  return 'Apartment';
}

function normalizeBedroomPreference(value?: string): BedroomPreference | undefined {
  if (!value || !value.trim()) return undefined;
  const upper = value.trim().toUpperCase().replace(/\s+/g, ' ');
  if (upper === '1 BHK' || upper === '1BHK') return '1 BHK';
  if (upper === '2 BHK' || upper === '2BHK') return '2 BHK';
  if (upper === '3 BHK' || upper === '3BHK') return '3 BHK';
  if (upper === '4+ BHK' || upper === '4+BHK' || upper === '4 BHK' || upper === '5 BHK') {
    return '4+ BHK';
  }
  if (upper === 'NO PREFERENCE') return 'NO PREFERENCE';
  return undefined;
}

function normalizePreferredFor(value?: string): PreferredFor | undefined {
  if (!value || !value.trim()) return undefined;
  const upper = value.trim().toUpperCase();
  if (upper === 'BOYS' || upper === 'GIRLS' || upper === 'FAMILIES') return upper;
  return undefined;
}

function normalizePreferredContactMethod(
  value?: string,
): PreferredContactMethod | undefined {
  if (!value || !value.trim()) return undefined;
  const upper = value.trim().toUpperCase();
  if (upper === 'PHONE' || upper === 'EMAIL' || upper === 'BOTH') return upper;
  return undefined;
}

function formatMobileNumber(phone: string): string {
  const trimmed = phone.trim();
  const compact = trimmed.replace(/\s+/g, '');
  if (!compact.startsWith('+')) {
    if (/^\d{10}$/.test(compact)) return `+91${compact}`;
    if (/^91\d{10}$/.test(compact)) return `+${compact}`;
  }
  return trimmed;
}

/**
 * Submits either:
 * - General / project enquiry (`POST /api/enquiries`) when `enquiryType === 'GENERAL'` or `projectId` is set, OR
 * - Rent/Lease customer requirement enquiry (`POST /api/user-enquiries`) with exact backend schema.
 */
export async function createEnquiry(
  payload: EnquiryPayload,
  options: { requireSuccessFlag?: boolean } = {},
): Promise<UserEnquiryResponse> {
  const name = payload.name.trim();
  const email = payload.email.trim();
  const phone = payload.phone.trim();
  const message = payload.message.trim();

  if (!name || !phone || !email) {
    throw new ApiError('client', 'Name, phone number, and email are required.');
  }

  const isGeneralOrProject =
    payload.projectId !== undefined ||
    String(payload.enquiryType || '').toUpperCase() === 'GENERAL';

  if (isGeneralOrProject && !payload.lookingFor) {
    const generalPayload: Record<string, unknown> = {
      name,
      phone,
      email,
      ...(payload.location?.trim() ? { location: payload.location.trim() } : {}),
      ...(message ? { message: message.slice(0, 1000) } : {}),
      ...(payload.projectId !== undefined ? { projectId: payload.projectId } : {}),
    };
    try {
      return (await apiPost<UserEnquiryResponse>('/enquiries', generalPayload)) ?? {};
    } catch (error) {
      throw toApiError(error);
    }
  }

  const mobileNumber = formatMobileNumber(phone);
  if (!MOBILE_RE.test(mobileNumber)) {
    throw new ApiError(
      'client',
      'Please enter a valid mobile number (7 to 24 digits).',
      400,
    );
  }

  const preferredCity = (payload.preferredCity || payload.location || '').trim();
  if (!preferredCity) {
    throw new ApiError('client', 'Preferred city is required.', 400);
  }

  const resolvedLookingFor: 'RENT' | 'LEASE' =
    String(payload.lookingFor || payload.enquiryType || '')
      .toUpperCase()
      .includes('LEASE') ||
    String(payload.propertyType || '').toUpperCase() === 'LEASE'
      ? 'LEASE'
      : 'RENT';

  const validPropType = resolveValidPropertyType(
    payload.propertyType &&
      payload.propertyType !== 'RENT' &&
      payload.propertyType !== 'LEASE'
      ? payload.propertyType
      : undefined,
    `${message} ${preferredCity}`,
  );

  const moveInDate = (payload.preferredMoveInDate || '').trim();
  if (moveInDate) {
    if (!ISO_DATE_RE.test(moveInDate)) {
      throw new ApiError('client', 'Preferred move-in date must be YYYY-MM-DD.', 400);
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    if (moveInDate < todayIso) {
      throw new ApiError(
        'client',
        'Preferred move-in date must be today or a future date.',
        400,
      );
    }
  }

  const bedroomPreference = normalizeBedroomPreference(payload.bedroomPreference);
  const preferredFor = normalizePreferredFor(payload.preferredFor);
  const preferredContactMethod = normalizePreferredContactMethod(
    payload.preferredContactMethod,
  );
  const monthlyBudget =
    typeof payload.monthlyBudget === 'number' &&
    Number.isFinite(payload.monthlyBudget) &&
    payload.monthlyBudget > 0
      ? payload.monthlyBudget
      : undefined;
  const numberOfOccupants =
    typeof payload.numberOfOccupants === 'number' &&
    Number.isInteger(payload.numberOfOccupants) &&
    payload.numberOfOccupants > 0
      ? payload.numberOfOccupants
      : undefined;

  const pmsPayload: Record<string, unknown> = {
    customerName: name,
    email,
    mobileNumber,
    lookingFor: resolvedLookingFor,
    preferredCity,
    propertyType: validPropType,
    ...(bedroomPreference ? { bedroomPreference } : {}),
    ...(monthlyBudget !== undefined ? { monthlyBudget } : {}),
    ...(moveInDate ? { preferredMoveInDate: moveInDate } : {}),
    ...(numberOfOccupants !== undefined ? { numberOfOccupants } : {}),
    ...(preferredFor ? { preferredFor } : {}),
    ...(preferredContactMethod ? { preferredContactMethod } : {}),
    ...(message ? { enquiryMessage: message.slice(0, 1000) } : {}),
  };

  let data: UserEnquiryResponse;
  try {
    data = (await apiPost<UserEnquiryResponse>('/user-enquiries', pmsPayload)) ?? {};
  } catch (error) {
    throw toApiError(error);
  }

  if (options.requireSuccessFlag && data.success === false) {
    throw new ApiError(
      'client',
      typeof data.message === 'string' && data.message
        ? data.message
        : 'Failed to submit enquiry.',
    );
  }

  return data;
}

export interface ProjectEnquiryPayload {
  projectId: number | string;
  customerName: string;
  email: string;
  mobileNumber: string;
  message: string;
  location?: string;
}

export async function createProjectEnquiry(payload: ProjectEnquiryPayload): Promise<unknown> {
  if (!String(payload.projectId).trim()) throw new ApiError('client', 'A project ID is required.');
  if (!payload.customerName.trim() || !payload.email.trim() || !payload.mobileNumber.trim() || !payload.message.trim()) {
    throw new ApiError('client', 'Name, email, phone number, and message are required for a project enquiry.');
  }
  const mobileNumber = formatMobileNumber(payload.mobileNumber);
  return apiPost<unknown>('/project-enquiries', {
    projectId: payload.projectId,
    customerName: payload.customerName.trim(),
    email: payload.email.trim(),
    mobileNumber,
    message: payload.message.trim(),
    location: payload.location?.trim() || undefined,
  });
}

/**
 * Site-visit requests reuse /api/enquiries exactly like Sitevisitform.jsx:
 * fixed placeholder email + details packed into the message.
 */
export function buildSiteVisitEnquiry(i: {
  name: string;
  phone: string;
  location: string;
  visitDate: string;
  propertyType?: string;
}): EnquiryPayload {
  const message = [
    'SITE VISIT REQUEST',
    '',
    `Project / Location: ${i.location.trim()}`,
    `Preferred Visit Date: ${i.visitDate}`,
  ].join('\n');
  return {
    name: i.name.trim(),
    phone: i.phone.trim(),
    email: 'sitevisit@santhoshinfinityinfra.com',
    location: i.location.trim(),
    enquiryType: 'GENERAL',
    message,
    propertyType: i.propertyType || 'Apartment',
  };
}

/** Home-page quick enquiry payload (Home.jsx): adds `location`, fixed message. */
export function buildHomeEnquiry(i: {
  name: string;
  phone: string;
  email: string;
  location: string;
}): EnquiryPayload {
  return {
    name: i.name.trim(),
    phone: i.phone.trim(),
    email: i.email.trim(),
    location: i.location.trim(),
    enquiryType: 'GENERAL',
    message: 'Home page enquiry',
  };
}

/**
 * Rent & Lease booking enquiry builder.
 */
export function buildBookingRequestEnquiry(i: {
  name: string;
  phone: string;
  email: string;
  propertyId: string | number;
  propertyTitle: string;
  propertyType?: string;
  listingType: 'RENT' | 'LEASE';
  location?: string;
  preferredCity?: string;
  monthlyBudget?: number;
  moveInDate?: string;
  tenantCount?: string;
  notes?: string;
}): EnquiryPayload {
  const lines = [
    `PROPERTY BOOKING REQUEST (${i.listingType})`,
    `Property: ${i.propertyTitle.trim()} (ID: ${i.propertyId})`,
  ];
  if (i.location) lines.push(`Location: ${i.location.trim()}`);
  if (i.moveInDate) lines.push(`Preferred Move-in Date: ${i.moveInDate.trim()}`);
  if (i.monthlyBudget) lines.push(`Budget: ₹${i.monthlyBudget.toLocaleString('en-IN')}`);
  if (i.tenantCount) lines.push(`Occupants / Tenants: ${i.tenantCount.trim()}`);
  if (i.notes && i.notes.trim()) lines.push(`Notes: ${i.notes.trim()}`);

  const resolvedPropertyType = resolveValidPropertyType(
    i.propertyType && i.propertyType !== 'RENT' && i.propertyType !== 'LEASE' ? i.propertyType : undefined,
    i.propertyTitle,
  );

  const occupants = i.tenantCount ? parseInt(i.tenantCount.replace(/\D/g, ''), 10) : undefined;

  return {
    name: i.name.trim(),
    phone: i.phone.trim(),
    email: i.email.trim(),
    propertyId: i.propertyId,
    enquiryType: i.listingType,
    propertyType: resolvedPropertyType,
    lookingFor: i.listingType,
    location: i.location ? i.location.trim() : undefined,
    preferredCity: i.preferredCity || i.location || undefined,
    monthlyBudget: i.monthlyBudget,
    preferredMoveInDate: i.moveInDate ? i.moveInDate.trim() : undefined,
    numberOfOccupants: occupants && occupants > 0 ? occupants : undefined,
    message: lines.join('\n'),
  };
}

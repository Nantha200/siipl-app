import type { Id } from '../types/api';
import { sessionStore } from './auth';
import { apiGet, apiPost } from './client';
import { ApiError } from './errors';

export type PropertyInterestStatus =
  | 'OPEN'
  | 'REFOLLOWUP'
  | 'CONVERTED'
  | 'CLOSED'
  | 'NOT_INTERESTED';

export interface PropertyInterestRecord {
  id: number;
  userId?: number;
  propertyId: number;
  assignedStaffId?: number | null;
  status?: PropertyInterestStatus | string;
  nextFollowupAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface TogglePropertyInterestResult {
  isInterested: boolean;
  interest: PropertyInterestRecord | null;
}

function isInterestObject(value: unknown): value is PropertyInterestRecord {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    'id' in (value as Record<string, unknown>) &&
    (value as Record<string, unknown>).id !== null &&
    (value as Record<string, unknown>).id !== undefined
  );
}

/**
 * Toggles customer interest on a property via POST /api/property-interests.
 * Backend returns 201 Created with PropertyInterest when added,
 * or 201 Created with empty/null body when removed.
 */
export async function togglePropertyInterest(
  propertyId: Id,
): Promise<TogglePropertyInterestResult> {
  if (!sessionStore.isAuthenticated()) {
    throw new ApiError(
      'client',
      'Please sign in to express interest in this property.',
      401,
    );
  }

  const id = Number(propertyId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new ApiError('client', 'Property ID must be a positive numeric ID.', 400);
  }

  const response = await apiPost<unknown>('/property-interests', { propertyId: id });
  if (response === null || response === undefined || response === '') {
    return { isInterested: false, interest: null };
  }

  if (isInterestObject(response)) {
    return { isInterested: true, interest: response };
  }

  if (
    typeof response === 'object' &&
    !Array.isArray(response) &&
    'data' in (response as Record<string, unknown>)
  ) {
    const inner = (response as Record<string, unknown>).data;
    if (isInterestObject(inner)) {
      return { isInterested: true, interest: inner };
    }
    if (inner === null || inner === undefined || inner === '') {
      return { isInterested: false, interest: null };
    }
  }

  return { isInterested: false, interest: null };
}

export async function createPropertyInterest(
  propertyId: Id,
): Promise<TogglePropertyInterestResult> {
  return togglePropertyInterest(propertyId);
}

export async function removePropertyInterest(
  propertyId: Id,
): Promise<TogglePropertyInterestResult> {
  return togglePropertyInterest(propertyId);
}

export async function getMyPropertyInterests(): Promise<PropertyInterestRecord[]> {
  if (!sessionStore.isAuthenticated()) {
    return [];
  }
  const res = await apiGet<unknown>('/property-interests/my-interests');
  if (Array.isArray(res)) {
    return res.filter((item): item is PropertyInterestRecord =>
      Boolean(item && typeof item === 'object' && !Array.isArray(item)),
    );
  }
  if (res && typeof res === 'object' && !Array.isArray(res)) {
    const obj = res as Record<string, unknown>;
    const list = obj.interests ?? obj.propertyInterests ?? obj.content ?? obj.items ?? obj.data;
    if (Array.isArray(list)) {
      return list.filter((item): item is PropertyInterestRecord =>
        Boolean(item && typeof item === 'object' && !Array.isArray(item)),
      );
    }
  }
  return [];
}

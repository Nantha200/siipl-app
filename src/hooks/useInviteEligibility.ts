import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../api/client';

export interface InviteStatusRow {
  propertyId?: string | number | null;
  propertyType?: string | null;
  recipientEmail?: string | null;
  recipientMobile?: string | null;
  blocksNewInvite?: boolean | null;
}

export interface InviteEligibilityInput {
  propertyId?: string | number | null;
  propertyType?: string | null;
  email?: string | null;
  phone?: string | null;
}

function cleanEmail(value: string | null | undefined): string {
  return String(value ?? '').trim().toLowerCase();
}

function last10Digits(value: string | null | undefined): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function extractRows(payload: unknown): InviteStatusRow[] {
  if (Array.isArray(payload)) return payload as InviteStatusRow[];
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>;
    if (Array.isArray(rec.data)) return rec.data as InviteStatusRow[];
    if (Array.isArray(rec.content)) return rec.content as InviteStatusRow[];
    if (Array.isArray(rec.items)) return rec.items as InviteStatusRow[];
  }
  return [];
}

export function useInviteEligibility(enabled = true) {
  const [rows, setRows] = useState<InviteStatusRow[]>([]);

  const refreshInvites = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await apiGet<unknown>('/tenant-application-invitations/status');
      setRows(extractRows(res));
    } catch {
      // Non-blocking: keep existing eligibility rows if request fails
    }
  }, [enabled]);

  useEffect(() => {
    refreshInvites();
  }, [refreshInvites]);

  const canInvite = useCallback(
    ({ propertyId, propertyType, email, phone }: InviteEligibilityInput): boolean => {
      if (propertyId === undefined || propertyId === null || String(propertyId).trim() === '') {
        return true;
      }
      const targetPropId = String(propertyId).trim();
      const targetType = String(propertyType ?? '').trim().toUpperCase();
      const targetEmail = cleanEmail(email);
      const targetPhone = last10Digits(phone);

      const blocked = rows.some(row => {
        if (row.blocksNewInvite !== true) return false;
        if (String(row.propertyId ?? '').trim() !== targetPropId) return false;
        if (
          ['RENT', 'LEASE'].includes(targetType) &&
          String(row.propertyType ?? '').trim().toUpperCase() !== targetType
        ) {
          return false;
        }
        const rowEmail = cleanEmail(row.recipientEmail);
        const rowPhone = last10Digits(row.recipientMobile);
        const emailMatch = Boolean(targetEmail && rowEmail && targetEmail === rowEmail);
        const phoneMatch = Boolean(targetPhone && rowPhone && targetPhone === rowPhone);
        return emailMatch || phoneMatch;
      });

      return !blocked;
    },
    [rows],
  );

  return { canInvite, refreshInvites, inviteStatusRows: rows };
}

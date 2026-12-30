import { http } from './client';

export type StaffRole =
  | 'ADMIN'
  | 'SUPER_ADMIN'
  | 'COMPANY_REAL_ESTATE_AGENT'
  | 'COMPANY_FIELD_OFFICER'
  | 'COMPANY_COMPLIANCE_OFFICER'
  | 'FREELANCER'
  | 'PROPERTY_MANAGER'
  | string;

export interface StaffUser {
  id: number | string;
  fullName: string;
  email: string;
  role: StaffRole;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateStaffPayload {
  fullName: string;
  email: string;
  password: string;
  role: StaffRole;
}

export interface UpdateStaffPayload {
  fullName: string;
  email: string;
  role: StaffRole;
}

export interface ResetStaffPasswordPayload {
  newPassword: string;
  confirmPassword?: string;
}

const STAFF_BASE = '/admin/staff';

function normalizeStaff(raw: any): StaffUser {
  return {
    id: raw?.id ?? raw?.userId ?? raw?.adminId ?? '',
    fullName: String(raw?.fullName ?? raw?.name ?? 'Staff Member'),
    email: String(raw?.email ?? ''),
    role: String(raw?.role ?? 'COMPANY_REAL_ESTATE_AGENT').replace(/^ROLE_/i, '').toUpperCase(),
    enabled:
      raw?.enabled !== false &&
      raw?.active !== false &&
      String(raw?.status ?? '').toUpperCase() !== 'DISABLED',
    createdAt: raw?.createdAt,
    updatedAt: raw?.updatedAt,
  };
}

function extractList(data: any): StaffUser[] {
  const list: any[] = Array.isArray(data)
    ? data
    : Array.isArray(data?.content)
      ? data.content
      : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data?.staff)
          ? data.staff
          : Array.isArray(data?.users)
            ? data.users
            : [];
  return list.map(normalizeStaff);
}

export async function listPmsUsers(): Promise<StaffUser[]> {
  const res = await http.get<any>(STAFF_BASE);
  return extractList(res?.data);
}

export async function getPmsUserById(id: number | string): Promise<StaffUser> {
  const res = await http.get<any>(`${STAFF_BASE}/${encodeURIComponent(String(id))}`);
  return normalizeStaff(res?.data?.data ?? res?.data);
}

export async function listPmsUsersByRole(role: StaffRole): Promise<StaffUser[]> {
  const res = await http.get<any>(`${STAFF_BASE}/role/${encodeURIComponent(role)}`);
  return extractList(res?.data);
}

export async function createPmsUser(payload: CreateStaffPayload): Promise<StaffUser> {
  const res = await http.post<any>(STAFF_BASE, {
    fullName: payload.fullName.trim(),
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    role: payload.role,
  });
  return normalizeStaff(res?.data?.data ?? res?.data);
}

export async function updatePmsUser(
  id: number | string,
  payload: UpdateStaffPayload,
): Promise<StaffUser> {
  const res = await http.put<any>(`${STAFF_BASE}/${encodeURIComponent(String(id))}`, {
    fullName: payload.fullName.trim(),
    email: payload.email.trim().toLowerCase(),
    role: payload.role,
  });
  return normalizeStaff(res?.data?.data ?? res?.data);
}

export async function resetPmsUserPassword(
  id: number | string,
  payload: ResetStaffPasswordPayload,
): Promise<unknown> {
  const res = await http.put<any>(
    `${STAFF_BASE}/${encodeURIComponent(String(id))}/password`,
    { newPassword: payload.newPassword },
  );
  return res?.data;
}

export async function enablePmsUser(id: number | string): Promise<unknown> {
  const res = await http.patch<any>(`${STAFF_BASE}/${encodeURIComponent(String(id))}/enable`);
  return res?.data;
}

export async function disablePmsUser(id: number | string): Promise<unknown> {
  const res = await http.patch<any>(`${STAFF_BASE}/${encodeURIComponent(String(id))}/disable`);
  return res?.data;
}

export async function deletePmsUser(id: number | string): Promise<unknown> {
  const res = await http.delete<any>(`${STAFF_BASE}/${encodeURIComponent(String(id))}`);
  return res?.data;
}

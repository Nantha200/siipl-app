import { apiGet, apiPost, http } from './client';

function stripApiPrefix(path: string): string {
  return path.replace(/^\/api(?=\/|$)/, '');
}

const get = <T = any>(path: string, params?: Record<string, unknown>) =>
  apiGet<T>(stripApiPrefix(path), params ? { params } : undefined);

const post = <T = any>(path: string, body?: unknown) =>
  apiPost<T>(stripApiPrefix(path), body);

const put = async <T = any>(path: string, body?: unknown): Promise<T> => {
  const res = await http.put<T>(stripApiPrefix(path), body);
  return res.data;
};

const del = async <T = any>(path: string): Promise<T> => {
  const res = await http.delete<T>(stripApiPrefix(path));
  return res.data;
};

// Shared Properties Dropdown
export const getFormProperties = () => get<any>('/admin/properties');

// ---- FORM 1: Tab 1 — Property Information ----
export const listPropertyOwnerInfo = () => get<any>('/admin/property-owner-information');
export const getPropertyOwnerInfo = (id: string | number) =>
  get<any>(`/admin/property-owner-information/${id}`);
export const createPropertyOwnerInfoDraft = (payload: Record<string, unknown>) =>
  post<any>('/admin/property-owner-information/draft', payload);
export const updatePropertyOwnerInfoDraft = (id: string | number, payload: Record<string, unknown>) =>
  put<any>(`/admin/property-owner-information/${id}/draft`, payload);
export const submitPropertyOwnerInfo = (id: string | number) =>
  post<any>(`/admin/property-owner-information/${id}/submit`, {});
export const getPropertyOwnerInfoHistory = (id: string | number) =>
  get<any>(`/admin/property-owner-information/${id}/history`);
export const approvePropertyOwnerInfo = (id: string | number, remarks?: string) =>
  post<any>(`/admin/property-owner-information/${id}/approve`, { remarks: remarks ?? '' });
export const returnPropertyOwnerInfo = (id: string | number, remarks: string) =>
  post<any>(`/admin/property-owner-information/${id}/return`, { remarks });

// ---- FORM 1: Tab 2 — Legal Verification ----
export const initLegalVerification = (propertyId: string | number) =>
  post<any>(`/admin/legal-verifications/${propertyId}/initialize`, {});
export const getLegalVerification = (propertyId: string | number) =>
  get<any>(`/admin/legal-verifications/${propertyId}`);
export const saveLegalChecklist = (
  propertyId: string | number,
  items: Array<{
    checkCode?: string;
    checklistCode?: string;
    documentReference?: string;
    referenceDate?: string | null;
    observation?: string;
    outcome?: string;
  }>,
) =>
  put<any>(`/admin/legal-verifications/${propertyId}/checklist`, {
    items: items.map(item => ({
      checkCode: item.checkCode ?? item.checklistCode ?? '',
      documentReference: item.documentReference ?? '',
      referenceDate: item.referenceDate ?? null,
      observation: item.observation ?? '',
      outcome: item.outcome ?? 'PENDING',
    })),
  });
export const saveLegalClearance = (propertyId: string | number, payload: Record<string, unknown>) =>
  put<any>(`/admin/legal-verifications/${propertyId}/legal-clearance`, payload);
export const saveMaintenanceClearance = (propertyId: string | number, payload: Record<string, unknown>) =>
  put<any>(`/admin/legal-verifications/${propertyId}/maintenance-clearance`, payload);
export const submitLegalVerification = (propertyId: string | number) =>
  post<any>(`/admin/legal-verifications/${propertyId}/submit`, {});
export const foDecisionLegalVerification = (propertyId: string | number, payload: Record<string, unknown>) =>
  put<any>(`/admin/legal-verifications/${propertyId}/fo-decision`, payload);
export const getLegalVerificationHistory = (propertyId: string | number) =>
  get<any>(`/admin/legal-verifications/${propertyId}/history`);
export const getAgreementEligibility = (propertyId: string | number) =>
  get<any>(`/admin/legal-verifications/${propertyId}/agreement-eligibility`);

// ---- FORM 1: Tab 3 — Commercial Schedule ----
export const initCommercialSchedule = (propertyId: string | number) =>
  post<any>(`/admin/commercial-schedules/${propertyId}/initialize`, {});
export const getCommercialSchedule = (propertyId: string | number) =>
  get<any>(`/admin/commercial-schedules/${propertyId}`);
export const saveCommercialSchedule = (propertyId: string | number, payload: Record<string, unknown>) =>
  put<any>(`/admin/commercial-schedules/${propertyId}`, payload);
export const submitCommercialSchedule = (propertyId: string | number) =>
  post<any>(`/admin/commercial-schedules/${propertyId}/submit`, {});
export const foDecisionCommercialSchedule = (propertyId: string | number, payload: Record<string, unknown>) =>
  put<any>(`/admin/commercial-schedules/${propertyId}/fo-decision`, payload);
export const getCommercialScheduleHistory = (propertyId: string | number) =>
  get<any>(`/admin/commercial-schedules/${propertyId}/history`);
export const getCommercialMasterSections = (propertyId: string | number) =>
  get<any>(`/admin/commercial-schedules/${propertyId}/master-sections`);
export const saveCommercialMasterSections = (propertyId: string | number, payload: Record<string, unknown>) =>
  put<any>(`/admin/commercial-schedules/${propertyId}/master-sections`, payload);

// ---- FORM 1: Tab 4 — Execution ----
export const getForm1Execution = (propertyId: string | number) =>
  get<any>(`/admin/form1-execution/${propertyId}`);
export const saveForm1ExecutionDraft = (propertyId: string | number, payload: Record<string, unknown>) =>
  put<any>(`/admin/form1-execution/${propertyId}/draft`, payload);
export const submitForm1Execution = (propertyId: string | number) =>
  post<any>(`/admin/form1-execution/${propertyId}/submit`, {});
export const approveForm1Execution = (propertyId: string | number, remarks?: string) =>
  post<any>(`/admin/form1-execution/${propertyId}/approve`, { remarks: remarks ?? '' });
export const returnForm1Execution = (propertyId: string | number, remarks: string) =>
  post<any>(`/admin/form1-execution/${propertyId}/return`, { remarks });
export const getForm1ExecutionHistory = (propertyId: string | number) =>
  get<any>(`/admin/form1-execution/${propertyId}/history`);

// ---- FORM 1: Tab 4 — Execution Signatures ----
export const uploadForm1Signature = async (
  propertyId: string | number,
  slot: string,
  file: { uri: string; name: string; type: string },
) => {
  const formData = new FormData();
  formData.append('file', {
    uri: file.uri,
    name: file.name,
    type: file.type,
  } as any);
  const res = await http.post(
    stripApiPrefix(`/admin/form1-execution/${propertyId}/signatures/${slot}`),
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return res.data;
};
export const getForm1SignaturePath = (executionId: string | number, slot: string) =>
  `/admin/form1-execution/${executionId}/signatures/${slot}`;

// ---- Shared Property Lookups ----
export const getRentProperties = (size = 100) => get<any>('/admin/rent/properties', { size });
export const getLeaseProperties = (size = 100) => get<any>('/admin/lease/properties', { size });
export const getPropertyById = (propId: string | number) => get<any>(`/properties/${propId}`);

// ---- FORM 2: Tenant Rental/Lease Agreement ----
export const listTenantApplicationsForForm2 = async () => {
  try {
    return await get<any>('/admin/tenant-applications', { size: 100 });
  } catch {
    return get<any>('/tenant-applications/admin', { size: 100 });
  }
};
export const listForm2Agreements = () => get<any>('/admin/tenant-rental-lease-agreements');
export const getForm2ById = (id: string | number) =>
  get<any>(`/admin/tenant-rental-lease-agreements/${id}`);
export const createForm2Draft = (applicationId: string | number) =>
  post<any>(`/admin/tenant-rental-lease-agreements/drafts?applicationId=${encodeURIComponent(String(applicationId))}`, {});
export const patchForm2Section = async (
  id: string | number,
  sectionKey: string,
  payload: Record<string, unknown>,
) => {
  const res = await http.patch(
    stripApiPrefix(`/admin/tenant-rental-lease-agreements/${id}/sections/${sectionKey}`),
    payload,
  );
  return res.data;
};
export const saveForm2Draft = (id: string | number, formData: Record<string, unknown>) =>
  put<any>(`/admin/tenant-rental-lease-agreements/${id}/draft`, { formData });
export const submitForm2 = (id: string | number) =>
  post<any>(`/admin/tenant-rental-lease-agreements/${id}/submit`, {});
export const getForm2History = (id: string | number) =>
  get<any>(`/admin/tenant-rental-lease-agreements/${id}/history`);
export const listForm2Files = (id: string | number) =>
  get<any>(`/admin/tenant-rental-lease-agreements/${id}/files`);
export const uploadForm2File = async (
  id: string | number,
  file: { uri: string; name: string; type: string },
) => {
  const formData = new FormData();
  formData.append('file', { uri: file.uri, name: file.name, type: file.type } as any);
  const res = await http.post(
    stripApiPrefix(`/admin/tenant-rental-lease-agreements/${id}/files`),
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return res.data;
};
export const deleteForm2File = (id: string | number, fileId: string | number) =>
  del<any>(`/admin/tenant-rental-lease-agreements/${id}/files/${fileId}`);

// ---- FORM 3: PM Operations Validation Constants ----
export const FORM3_DOC_REQUIRED = new Set<number>([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 21, 22, 29, 30, 31, 106, 109, 117, 118, 124,
]);
export const FORM3_NO_NA = new Set<number>([1, 3, 21, 22, 25, 26, 117, 124]);
export const getPmAttachmentPath = (attId: string | number) =>
  `/admin/pm-operations/attachments/${attId}`;

export const CHECKLIST_A_ITEMS = [
  { no: 1, tab: 'legal', section: 'Lead and authority', title: '1. Owner Identity, Co-owners & Authorised Signatory (Aadhaar/PAN & sign authority)' },
  { no: 2, tab: 'legal', section: 'Lead and authority', title: '2. Location, Survey/Flat No., Boundaries, Unit Type & Parking (Exact flat/plot address)' },
  { no: 3, tab: 'legal', section: 'Legal', title: '3. Title / Sale Deed & Chain of Title (Registered ownership proof)' },
  { no: 4, tab: 'legal', section: 'Legal', title: '4. Current Encumbrance Certificate & Lender Consent (EC — no loan/legal claim)' },
  { no: 5, tab: 'legal', section: 'Legal', title: '5. Khata / Municipal Records & Latest Tax Receipts (Property tax paid proof)' },
  { no: 6, tab: 'legal', section: 'Legal', title: '6. Approved Plan, Occupancy / Completion Certificate (Building approval & OC/CC)' },
  { no: 7, tab: 'legal', section: 'Legal', title: '7. Society / Association Rules & NOC (Apartment association permission)' },
  { no: 8, tab: 'legal', section: 'Legal', title: '8. POA, Co-owner Consent & Authority to Grant Sublease (Permission for SIIPL to sub-rent)' },
  { no: 9, tab: 'legal', section: 'Legal', title: '9. Litigation, Mortgage, Notices & Outstanding Dues (No court case or pending bills)' },
  { no: 10, tab: 'legal', section: 'Legal', title: '10. Permitted Use, Occupancy, Zoning & Restrictions (Residential / Commercial allowed)' },
  { no: 11, tab: 'inventory', section: 'Evidence', title: '11. Dated Exterior/Interior Photos & Walkthrough Video' },
  { no: 12, tab: 'inventory', section: 'Evidence', title: '12. Defect Photos, Meter Photos & Utility Account Identifiers' },
  { no: 13, tab: 'inventory', section: 'Condition', title: '13. Walls, Ceiling, Floors, Doors, Windows & Waterproofing' },
  { no: 14, tab: 'inventory', section: 'Condition', title: '14. Switches, Sockets, Lights, Fans, Wiring & Earthing' },
  { no: 15, tab: 'inventory', section: 'Condition', title: '15. Water Pressure, Taps, Toilets, Drains, Leaks & Pumps' },
  { no: 16, tab: 'inventory', section: 'Condition', title: '16. AC, Geyser, Appliances, Kitchen & Exhaust' },
  { no: 17, tab: 'inventory', section: 'Condition', title: '17. Wardrobes, Modular Kitchen, Furnishings & Furniture' },
  { no: 18, tab: 'inventory', section: 'Condition', title: '18. Fire Safety, Locks, Grills, Balcony & Emergency Access' },
  { no: 19, tab: 'inventory', section: 'Condition', title: '19. Inventory Counts, Brands, Serials, Keys & Access Cards' },
  { no: 20, tab: 'inventory', section: 'Condition', title: '20. Functionality Test Results & Repair Action List' },
  { no: 21, tab: 'gates', section: 'Clearance', title: '21. Property Manager Inspection Clearance Signed' },
  { no: 22, tab: 'gates', section: 'Clearance', title: '22. Legal Adviser Written Clearance Signed' },
  { no: 23, tab: 'terms', section: 'Commercial', title: '23. Owner Rent, Deposit, Due Date, Term, Escalation & Lock-in' },
  { no: 24, tab: 'terms', section: 'Commercial', title: '24. Vacancy Risk, Repairs, Utilities, Taxes & Insurance Allocation' },
  { no: 25, tab: 'agreements', section: 'Agreement', title: '25. Express Right to Advertise on Any Lawful Platform' },
  { no: 26, tab: 'agreements', section: 'Agreement', title: '26. Express Right to Sublet/Re-lease, Select Occupants & Collect Deposits' },
  { no: 27, tab: 'agreements', section: 'Agreement', title: '27. Right to Execute Tenant Agreements & Conduct Inspections' },
  { no: 28, tab: 'agreements', section: 'Agreement', title: '28. Head Lease / Tenant Lease Term Alignment & Exit Rights' },
  { no: 29, tab: 'agreements', section: 'Agreement', title: '29. Stamp Duty, Registration, Signatures & Annexures' },
  { no: 30, tab: 'terms', section: 'Handover', title: '30. Owner-to-SIIPL Possession Certificate & Meter Readings' },
  { no: 31, tab: 'terms', section: 'Handover', title: '31. Rent/Deposit Payment Receipt & Recurring Payment Setup' },
] as const;

export const CHECKLIST_B_ITEMS = [
  { no: 101, stage: 2, section: 'Enquiry', title: '1. Full Name, Mobile, Email, Current Address & Consent' },
  { no: 102, stage: 2, section: 'Enquiry', title: '2. Occupation / Employer / Business & Intended Occupants' },
  { no: 103, stage: 2, section: 'Enquiry', title: '3. Proposed Use, Budget, Move-in Date, Vehicle / Parking Needs' },
  { no: 104, stage: 2, section: 'Visit', title: '4. Site Visit Scheduled & Attendance Recorded' },
  { no: 105, stage: 2, section: 'Visit', title: '5. Tenant Confirms Property, Rules & Commercial Terms' },
  { no: 106, stage: 2, section: 'Verification', title: '6. Identity & Address Documents Verified Securely' },
  { no: 107, stage: 2, section: 'Verification', title: '7. Employment / Business & Affordability Checks' },
  { no: 108, stage: 2, section: 'Verification', title: '8. References & Police Verification Where Applicable' },
  { no: 109, stage: 2, section: 'Verification', title: '9. Legal Approval Recorded Before Payment / Agreement' },
  { no: 110, stage: 2, section: 'Commercial', title: '10. Rent, Advance / Deposit, Due Date & Escalation Confirmed' },
  { no: 111, stage: 2, section: 'Commercial', title: '11. Term, Lock-in, Notice & Permitted Use Confirmed' },
  { no: 112, stage: 2, section: 'Commercial', title: '12. Utilities, Society Charges & Repair Allocation Agreed' },
  { no: 113, stage: 2, section: 'Agreement', title: '13. Tenant Term Does Not Exceed SIIPL Authorised Head-Lease Rights' },
  { no: 114, stage: 2, section: 'Agreement', title: '14. Annual Maintenance & Reasonable Inspection Access Clause' },
  { no: 115, stage: 2, section: 'Agreement', title: '15. No Further Subletting Without SIIPL Written Consent' },
  { no: 116, stage: 2, section: 'Agreement', title: '16. Damage, Normal Wear, Inventory & Deposit Refund Clauses' },
  { no: 117, stage: 2, section: 'Payment', title: '17. Deposit / Advance & First Rent Received by SIIPL' },
  { no: 118, stage: 2, section: 'Payment', title: '18. Receipt, Payment Reference & Refundable Deposit Ledger' },
  { no: 119, stage: 2, section: 'Handover', title: '19. Joint Furniture, Furnishing & Interior Inventory Count' },
  { no: 120, stage: 2, section: 'Handover', title: '20. Electrical, Plumbing, Appliance Functionality Demonstration' },
  { no: 121, stage: 2, section: 'Handover', title: '21. Existing Defects Recorded With Dated Photos / Videos' },
  { no: 122, stage: 2, section: 'Handover', title: '22. Electricity / Water Readings & Keys / Access Card Count' },
  { no: 123, stage: 2, section: 'Handover', title: '23. Emergency Contacts, Society Rules & Service Process Shared' },
  { no: 124, stage: 2, section: 'Handover', title: '24. Tenant Signs Condition / Inventory & Possession Certificate' },
  { no: 125, stage: 3, section: 'Ongoing', title: '25. Rent Reminders, Receipts & Arrears Escalation Configured' },
  { no: 126, stage: 3, section: 'Ongoing', title: '26. Periodic Inspection & Annual Preventive Maintenance Scheduled' },
  { no: 127, stage: 3, section: 'Ongoing', title: '27. Complaint Ticketing & Vendor Escalation Activated' },
  { no: 128, stage: 4, section: 'Exit', title: '28. Notice, Final Inspection, Dues & Refund Process Explained' },
] as const;

// ---- FORM 4: Subletting Agreement (Schedules A–G) ----
export const listSublettingAgreements = () => get<any>('/admin/subletting-agreements');
export const getSublettingMovedInProperties = () =>
  get<any>('/admin/subletting-agreements/moved-in-properties');
export const getSublettingById = (id: string | number) =>
  get<any>(`/admin/subletting-agreements/${id}`);
export const createSublettingDraft = (propertyId: string | number) =>
  post<any>(`/admin/subletting-agreements/drafts?propertyId=${encodeURIComponent(String(propertyId))}`, {});
export const patchSublettingSection = async (
  id: string | number,
  activeSection: string,
  payload: Record<string, unknown>,
) => {
  const res = await http.patch(
    stripApiPrefix(`/admin/subletting-agreements/${id}/sections/${activeSection}`),
    payload,
  );
  return res.data;
};
export const saveSublettingDraft = (id: string | number, sections: Record<string, unknown>) =>
  put<any>(`/admin/subletting-agreements/${id}/draft`, { sections });
export const submitSubletting = (id: string | number) =>
  post<any>(`/admin/subletting-agreements/${id}/submit`, {});
export const getSublettingHistory = (id: string | number) =>
  get<any>(`/admin/subletting-agreements/${id}/history`);
export const listSublettingFiles = (id: string | number) =>
  get<any>(`/admin/subletting-agreements/${id}/files`);
export const getSublettingFilesHistory = (id: string | number) =>
  get<any>(`/admin/subletting-agreements/${id}/files/history`);
export const uploadSublettingFile = async (
  id: string | number,
  file: { uri: string; name: string; type: string },
) => {
  const formData = new FormData();
  formData.append('file', { uri: file.uri, name: file.name, type: file.type } as any);
  const res = await http.post(
    stripApiPrefix(`/admin/subletting-agreements/${id}/files`),
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return res.data;
};
export const deleteSublettingFile = async (
  id: string | number,
  fileId: string | number,
  reason: string,
) => {
  const res = await http.delete(
    stripApiPrefix(`/admin/subletting-agreements/${id}/files/${fileId}`),
    { data: { reason } },
  );
  return res.data;
};
export const deleteSublettingDraft = (id: string | number) =>
  del<any>(`/admin/subletting-agreements/${id}`);

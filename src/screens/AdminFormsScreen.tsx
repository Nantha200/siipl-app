import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { useNavigation } from '@react-navigation/native';
import { sessionStore } from '../api/auth';
import {
  CHECKLIST_A_ITEMS,
  CHECKLIST_B_ITEMS,
  FORM3_DOC_REQUIRED,
  FORM3_NO_NA,
  createForm2Draft,
  createPropertyOwnerInfoDraft,
  createSublettingDraft,
  getCommercialMasterSections,
  getCommercialSchedule,
  getCommercialScheduleHistory,
  getForm1Execution,
  getForm1ExecutionHistory,
  getForm2ById,
  getFormProperties,
  getLegalVerification,
  getLegalVerificationHistory,
  getPropertyById,
  getPropertyOwnerInfo,
  getPropertyOwnerInfoHistory,
  initCommercialSchedule,
  initLegalVerification,
  listForm2Agreements,
  listTenantApplicationsForForm2,
  listPropertyOwnerInfo,
  listSublettingAgreements,
  saveCommercialSchedule,
  saveForm1ExecutionDraft,
  saveForm2Draft,
  saveLegalChecklist,
  saveLegalClearance,
  saveMaintenanceClearance,
  saveSublettingDraft,
  submitCommercialSchedule,
  submitForm1Execution,
  submitForm2,
  submitLegalVerification,
  submitPropertyOwnerInfo,
  submitSubletting,
  updatePropertyOwnerInfoDraft,
} from '../api/forms';
import { AppText, Icon } from '../components';
import { normalizeUserRole } from '../utils/pmsAccess';

const THEME = {
  burgundy: '#7A1B2E',
  creamBg: '#F5EFE3',
  bannerBg: '#FAF5EB',
  cardBg: '#FFFFFF',
  cardBorder: '#E5DCCB',
  inputBg: '#F1F5F9',
  inputBorder: '#CBD5E1',
  ink: '#0F172A',
  muted: '#64748B',
};

type FormKey = 'FORM1' | 'FORM2' | 'FORM3' | 'FORM4';
type Form1Tab = 'part-1' | 'part-2' | 'commercial-schedule' | 'part-8';

const STATUS_BADGE: Record<string, { label: string; bg: string; text: string }> = {
  DRAFT: { label: 'Pending DC', bg: '#FEF3C7', text: '#B45309' },
  PENDING_DC: { label: 'Pending DC', bg: '#FEF3C7', text: '#B45309' },
  SUBMITTED: { label: 'Pending FO review', bg: '#DBEAFE', text: '#1D4ED8' },
  PENDING_FO: { label: 'Pending FO review', bg: '#DBEAFE', text: '#1D4ED8' },
  RETURNED_TO_DC: { label: 'Returned to DC', bg: '#FEE2E2', text: '#B91C1C' },
  FO_APPROVED: { label: 'FO approved', bg: '#DCFCE7', text: '#15803D' },
  FO_REJECTED: { label: 'FO rejected', bg: '#FEE2E2', text: '#B91C1C' },
};

const ANNEXURE_A_AREAS = [
  'Living room/furniture',
  'Bedrooms/wardrobes',
  'Kitchen/cabinets/hob',
  'Electrical/lights/fans',
  'AC/geyser/appliances',
  'Plumbing/taps/toilets',
  'Doors/locks/windows',
  'Safety/fire/security',
  'Parking/access cards',
  'Other fittings/furnishings',
];

function extractList(payload: unknown): any[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>;
    if (Array.isArray(rec.data)) return rec.data;
    if (Array.isArray(rec.content)) return rec.content;
    if (Array.isArray(rec.items)) return rec.items;
  }
  return [];
}

function FieldLabel({
  label,
  required,
  tooltip,
  onInfo,
}: {
  label: string;
  required?: boolean;
  tooltip?: string;
  onInfo: (title: string, text: string) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 }}>
      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', fontSize: 12.5 }}>
        {label}
        {required ? <AppText color="#DC2626"> *</AppText> : null}
      </AppText>
      {tooltip ? (
        <Pressable
          onPress={() => onInfo(label, tooltip)}
          hitSlop={6}
          style={{
            width: 16,
            height: 16,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: '#94A3B8',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <AppText variant="caption" color="#64748B" style={{ fontSize: 9, fontWeight: '800' }}>
            i
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function AdminFormsScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const role = normalizeUserRole(sessionStore.getUser()?.role);
  const isAdmin = role === 'ADMIN';
  const isAgent = role === 'COMPANY_REAL_ESTATE_AGENT';

  const allowedForms = useMemo<Array<{ key: FormKey; label: string }>>(() => {
    const list: Array<{ key: FormKey; label: string }> = [];
    if (isAdmin || isAgent) {
      list.push({ key: 'FORM1', label: 'Form 1 · Owner Agreement' });
    }
    if (isAdmin) {
      list.push({ key: 'FORM2', label: 'Form 2 · Tenant Agreement' });
      list.push({ key: 'FORM3', label: 'Form 3 · PM Checklist' });
      list.push({ key: 'FORM4', label: 'Form 4 · Subletting' });
    }
    return list;
  }, [isAdmin, isAgent]);

  const [activeForm, setActiveForm] = useState<FormKey>('FORM1');
  const [form1Tab, setForm1Tab] = useState<Form1Tab>('part-1');
  const [properties, setProperties] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [recordId, setRecordId] = useState<string | number | null>(null);
  const [status, setStatus] = useState<string>('DRAFT');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tooltip, setTooltip] = useState<{ title: string; text: string } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<any[]>([]);
  const [propertyMenuOpen, setPropertyMenuOpen] = useState(false);
  const [datePickerTarget, setDatePickerTarget] = useState<{ label: string; onSelect: (val: string) => void } | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());

  // Form 1 Part 1 values
  const [p1, setP1] = useState<Record<string, string>>({
    agreementExecutionDate: '',
    agreementExecutionPlace: '',
    ownerType: '',
    ownerIdType: '',
    ownerIdReferenceNumber: '',
    ownerFullLegalName: '',
    ownerMobileNumber: '',
    ownerEmailAddress: '',
    ownerResidentialAddress: '',
    ownerTaxParticulars: '',
    coOwnerNames: '',
    coOwnerConsentObtained: '',
    bankName: '',
    bankBranch: '',
    beneficiaryName: '',
    bankAccountNumber: '',
    confirmBankAccountNumber: '',
    ifscCode: '',
    siiplRegisteredOfficeAddress: '',
    authorizedSignatoryName: '',
    authorizedSignatoryDesignation: '',
    boardAuthorityRef: '',
    propertyAddress: '',
    city: '',
    state: '',
    pinCode: '',
    flatUnitNumber: '',
    surveyNumber: '',
    khataNumber: '',
    pidNumber: '',
    floorNumber: '',
    builtUpAreaSqft: '',
    carpetAreaSqft: '',
    parkingSpaces: '',
    permittedPropertyUse: '',
    otherPermittedUseDetails: '',
    occupancyCertificateAvailable: '',
    approvalCertificateReference: '',
    expectedPossessionDate: '',
    leaseCommencementDate: '',
    masterLeaseEndDate: '',
    masterLeaseRenewalOption: '',
    renewalNoticePeriodMonths: '',
    additionalConditions: '',
  });

  const [legalItems, setLegalItems] = useState<any[]>([
    { checkCode: 'TITLE_DEED', title: 'Title deed and ownership chain', documentReference: '', referenceDate: '', observation: '', outcome: 'PENDING' },
    { checkCode: 'KHATA_TAX', title: 'Khata and property tax records', documentReference: '', referenceDate: '', observation: '', outcome: 'PENDING' },
    { checkCode: 'COOWNER_PERMISSIONS', title: 'Required co-owner permission', documentReference: '', referenceDate: '', observation: '', outcome: 'PENDING' },
    { checkCode: 'SUBLETTING_AUTHORITY', title: 'Authority to lease and permit subletting', documentReference: '', referenceDate: '', observation: '', outcome: 'PENDING' },
    { checkCode: 'UTILITY_DUES', title: 'Utility and association dues', documentReference: '', referenceDate: '', observation: '', outcome: 'PENDING' },
  ]);
  const [legalClearance, setLegalClearance] = useState({
    waterRequirement: 'YES',
    electricityRequirement: 'YES',
    legalStatus: 'APPROVED',
    legalMemoReference: '',
    legalMemoDate: '',
    legalMemoRemarks: '',
    legalClearanceRemarks: '',
    maintStatus: 'APPROVED',
    maintMemoReference: '',
    maintMemoDate: '',
    maintMemoRemarks: '',
    maintClearanceRemarks: '',
  });
  const [commercialData, setCommercialData] = useState<Record<string, any>>({});
  const [executionData, setExecutionData] = useState<Record<string, any>>({});
  const [form2List, setForm2List] = useState<any[]>([]);
  const [form2Tab, setForm2Tab] = useState<'part1' | 'part2' | 'part3' | 'signOff'>('part1');
  const [form2Data, setForm2Data] = useState<Record<string, any>>({});
  const [form2AppPickerOpen, setForm2AppPickerOpen] = useState(false);
  const [form3Stage, setForm3Stage] = useState<1 | 2 | 3 | 4>(1);
  const [form3SubTab, setForm3SubTab] = useState<'legal' | 'inventory' | 'terms' | 'gates' | 'agreements'>('legal');
  const [form3Data, setForm3Data] = useState<Record<string, any>>({});
  const [form4Tab, setForm4Tab] = useState<'A' | 'B' | 'CD' | 'EF' | 'G'>('A');
  const [form4Data, setForm4Data] = useState<Record<string, any>>({});
  const [form4List, setForm4List] = useState<any[]>([]);

  const filteredForm2Apps = useMemo(() => {
    const q = String(form2Data.__search ?? '').trim().toLowerCase();
    if (!q) return form2List;
    return form2List.filter(app => {
      const haystack = [
        app.id,
        app.applicationId,
        app.applicationReference,
        app.propertyId,
        app.propertyName,
        app.propertyTitle,
        app.tenantName,
        app.applicantName,
        app.fullName,
        app.location,
        app.city,
        app.locality,
        app.address,
        app.emailAddress,
        app.mobileNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [form2List, form2Data.__search]);

  const formatForm2AppLabel = (app: any) => {
    const aid = app?.id ?? app?.applicationId ?? '';
    const name =
      app?.applicantName ||
      app?.tenantName ||
      app?.fullName ||
      app?.user?.fullName ||
      app?.user?.name ||
      'Unnamed';
    return `#${aid} — ${name}`;
  };

  const formatPropertyOption = useCallback((prop: any) => {
    const pid = String(prop?.id ?? prop?.propertyId ?? '').trim();
    const NAME_KEYS = [
      'propertyName', 'name', 'title', 'projectName',
      'propertyTitle', 'buildingName', 'listingTitle',
      'apartmentName', 'societyName', 'displayName',
      'property_name',
    ];
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    let pname: string | null = null;

    if (prop && typeof prop === 'object') {
      for (const k of NAME_KEYS) {
        if (str(prop[k])) {
          pname = str(prop[k]);
          break;
        }
      }
      if (!pname) {
        for (const v of Object.values(prop)) {
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            for (const k of NAME_KEYS) {
              const nested = str((v as Record<string, any>)[k]);
              if (nested) {
                pname = nested;
                break;
              }
            }
          }
          if (pname) break;
        }
      }
      if (!pname) {
        const loose = Object.keys(prop).find(k => /name|title/i.test(k) && str(prop[k]));
        if (loose) pname = str(prop[loose]);
      }
      if (!pname) {
        pname = str(prop.address) || str(prop.location) || str(prop.locality) || str(prop.city);
      }
    }

    const label = pname || '(no name)';
    return pid ? `${pid} – ${label}` : label;
  }, []);

  const selectedPropertyLabel = useMemo(() => {
    if (!selectedPropertyId) return 'Select a property';
    const match = properties.find(
      p => String(p?.id ?? p?.propertyId ?? '') === selectedPropertyId,
    );
    return match ? formatPropertyOption(match) : `${selectedPropertyId} – Property`;
  }, [selectedPropertyId, properties, formatPropertyOption]);

  const isPart1Locked =
    status === 'PENDING_FO' || status === 'FO_APPROVED' || status === 'FO_REJECTED';

  const statusMeta = STATUS_BADGE[status] ?? {
    label: status || 'Pending DC',
    bg: '#FEF3C7',
    text: '#B45309',
  };

  useEffect(() => {
    getFormProperties()
      .then(res => setProperties(extractList(res)))
      .catch(() => setProperties([]));
    listPropertyOwnerInfo()
      .then(res => {
        const list = extractList(res);
        if (list.length > 0) {
          const first = list[0];
          setRecordId(first.id ?? null);
          setStatus(String(first.status ?? 'DRAFT').toUpperCase());
        }
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (activeForm === 'FORM2') {
      listTenantApplicationsForForm2()
        .then(res => setForm2List(extractList(res)))
        .catch(() => setForm2List([]));
    } else if (activeForm === 'FORM4') {
      listSublettingAgreements()
        .then(res => setForm4List(extractList(res)))
        .catch(() => setForm4List([]));
    }
  }, [activeForm]);

  const loadTabData = useCallback(async (tab: Form1Tab, pid: string) => {
    if (!pid) return;
    setLoading(true);
    try {
      if (tab === 'part-2') {
        const res = await getLegalVerification(pid).catch(() => initLegalVerification(pid));
        const loadedItems = extractList(res?.items ?? res?.checklist ?? []);
        if (loadedItems.length > 0) {
          setLegalItems(loadedItems);
        }
        setLegalClearance(prev => ({
          ...prev,
          waterRequirement: String(res?.waterRequirement ?? prev.waterRequirement ?? 'YES'),
          electricityRequirement: String(res?.electricityRequirement ?? prev.electricityRequirement ?? 'YES'),
          legalStatus: String(res?.legalStatus ?? prev.legalStatus ?? 'APPROVED'),
          legalMemoReference: String(res?.legalMemoReference ?? ''),
          legalMemoDate: String(res?.legalMemoDate ?? ''),
          legalClearanceRemarks: String(res?.legalClearanceRemarks ?? ''),
          maintStatus: String(res?.maintStatus ?? prev.maintStatus ?? 'APPROVED'),
          maintMemoReference: String(res?.maintMemoReference ?? ''),
          maintMemoDate: String(res?.maintMemoDate ?? ''),
          maintClearanceRemarks: String(res?.maintClearanceRemarks ?? ''),
        }));
        if (res?.workflowStatus || res?.status) {
          setStatus(String(res.workflowStatus ?? res.status).toUpperCase());
        }
      } else if (tab === 'commercial-schedule') {
        const res = await getCommercialSchedule(pid).catch(() => initCommercialSchedule(pid));
        const master = await getCommercialMasterSections(pid).catch(() => ({}));
        setCommercialData({ ...(res || {}), ...(master || {}) });
      } else if (tab === 'part-8') {
        const res = await getForm1Execution(pid).catch(() => ({}));
        setExecutionData(res || {});
      }
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  const P1_SNAKE_MAP: Record<string, string> = {
    agreementExecutionDate: 'agreement_execution_date',
    agreementExecutionPlace: 'agreement_execution_place',
    ownerType: 'owner_type',
    ownerIdType: 'owner_id_type',
    ownerIdReferenceNumber: 'owner_id_reference',
    ownerFullLegalName: 'owner_full_name',
    ownerMobileNumber: 'owner_mobile',
    ownerEmailAddress: 'owner_email',
    ownerResidentialAddress: 'owner_address',
    ownerTaxParticulars: 'owner_tax_particulars',
    coOwnerNames: 'co_owner_names',
    coOwnerConsentObtained: 'co_owner_consent',
    bankName: 'bank_name',
    bankBranch: 'bank_branch',
    beneficiaryName: 'bank_beneficiary_name',
    bankAccountNumber: 'bank_account_number',
    confirmBankAccountNumber: 'confirm_bank_account_number',
    ifscCode: 'bank_ifsc',
    siiplRegisteredOfficeAddress: 'siipl_registered_office',
    authorizedSignatoryName: 'siipl_authorized_signatory',
    authorizedSignatoryDesignation: 'siipl_signatory_designation',
    boardAuthorityRef: 'siipl_board_authority',
    propertyAddress: 'property_address',
    city: 'property_city',
    state: 'property_state',
    pinCode: 'property_pincode',
    flatUnitNumber: 'flat_unit_number',
    surveyNumber: 'survey_number',
    khataNumber: 'khata_number',
    pidNumber: 'pid_number',
    floorNumber: 'floor_number',
    builtUpAreaSqft: 'built_up_area',
    carpetAreaSqft: 'carpet_area',
    parkingSpaces: 'parking_spaces',
    permittedPropertyUse: 'permitted_property_use',
    otherPermittedUseDetails: 'other_permitted_use',
    occupancyCertificateAvailable: 'occupancy_certificate_available',
    approvalCertificateReference: 'approval_certificate_reference',
    expectedPossessionDate: 'possession_date',
    leaseCommencementDate: 'lease_commencement_date',
    masterLeaseEndDate: 'master_lease_end_date',
    masterLeaseRenewalOption: 'master_lease_renewal',
    renewalNoticePeriodMonths: 'renewal_notice_months',
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      if (activeForm === 'FORM1' && form1Tab === 'part-1') {
        if (!selectedPropertyId) {
          Alert.alert('Select Property', 'Please select a Property ID before saving.');
          return;
        }
        const numericPropId = Number(selectedPropertyId);
        const propIdVal = Number.isNaN(numericPropId) ? selectedPropertyId : numericPropId;
        const snakeFormData: Record<string, string> = { property_id: String(selectedPropertyId) };
        for (const [camel, snake] of Object.entries(P1_SNAKE_MAP)) {
          snakeFormData[snake] = p1[camel] ?? '';
        }
        const payload = {
          propertyId: propIdVal,
          property_id: propIdVal,
          formData: snakeFormData,
          ...snakeFormData,
        };
        const res = recordId
          ? await updatePropertyOwnerInfoDraft(recordId, payload)
          : await createPropertyOwnerInfoDraft(payload);
        if (res?.id) setRecordId(res.id);
        setStatus(String(res?.status ?? 'DRAFT').toUpperCase());
        Alert.alert('Saved', 'Property Information draft saved.');
      } else if (activeForm === 'FORM1' && form1Tab === 'part-2' && selectedPropertyId) {
        await Promise.all([
          saveLegalChecklist(selectedPropertyId, legalItems),
          saveLegalClearance(selectedPropertyId, {
            waterRequirement: legalClearance.waterRequirement,
            electricityRequirement: legalClearance.electricityRequirement,
            legalStatus: legalClearance.legalStatus,
            legalMemoReference: legalClearance.legalMemoReference,
            legalMemoDate: legalClearance.legalMemoDate,
            legalClearanceRemarks: legalClearance.legalClearanceRemarks,
          }),
          saveMaintenanceClearance(selectedPropertyId, {
            maintStatus: legalClearance.maintStatus,
            maintMemoReference: legalClearance.maintMemoReference,
            maintMemoDate: legalClearance.maintMemoDate,
            maintClearanceRemarks: legalClearance.maintClearanceRemarks,
          }),
        ]);
        Alert.alert('Saved', 'Legal verification checklist & clearances saved.');
      } else if (activeForm === 'FORM1' && form1Tab === 'commercial-schedule' && selectedPropertyId) {
        await saveCommercialSchedule(selectedPropertyId, commercialData);
        Alert.alert('Saved', 'Commercial schedule saved.');
      } else if (activeForm === 'FORM1' && form1Tab === 'part-8' && selectedPropertyId) {
        await saveForm1ExecutionDraft(selectedPropertyId, executionData);
        Alert.alert('Saved', 'Execution draft saved.');
      } else if (activeForm === 'FORM2') {
        const appId = form2Data.applicationPropertyId || form2Data.__agreementCode;
        if (!appId) {
          Alert.alert('Select Application', 'Please select a tenant application first.');
          return;
        }
        const f2Id = form2Data.__agreementId;
        if (f2Id) {
          await saveForm2Draft(f2Id, form2Data);
        } else {
          const created = await createForm2Draft(appId);
          const newId = created?.id ?? created?.data?.id;
          if (newId) {
            setForm2Data(prev => ({ ...prev, __agreementId: newId, __agreementCode: String(newId) }));
            await saveForm2Draft(newId, form2Data);
          }
        }
        Alert.alert('Saved', 'Form 2 Tenant Agreement draft saved.');
      } else if (activeForm === 'FORM4') {
        const pid = form4Data.f4_propId || selectedPropertyId;
        if (!pid) {
          Alert.alert('Select Property', 'Please enter or select a Property ID first.');
          return;
        }
        const f4Id = form4Data.__agreementId;
        if (f4Id) {
          await saveSublettingDraft(f4Id, form4Data);
        } else {
          const created = await createSublettingDraft(pid);
          const newId = created?.id ?? created?.data?.id;
          if (newId) {
            setForm4Data(prev => ({ ...prev, __agreementId: newId }));
            await saveSublettingDraft(newId, form4Data);
          }
        }
        Alert.alert('Saved', 'Form 4 Subletting Agreement draft saved.');
      } else {
        Alert.alert('Select Property', 'Please select a property first.');
      }
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save draft.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      if (activeForm === 'FORM1' && form1Tab === 'part-1') {
        if (!recordId) {
          Alert.alert('Save Draft First', 'Please save a draft before submitting.');
          return;
        }
        await submitPropertyOwnerInfo(recordId);
        setStatus('PENDING_FO');
        Alert.alert('Submitted', 'Submitted for Field Officer review.');
      } else if (activeForm === 'FORM1' && form1Tab === 'part-2' && selectedPropertyId) {
        await submitLegalVerification(selectedPropertyId);
        Alert.alert('Submitted', 'Legal verification submitted.');
      } else if (activeForm === 'FORM1' && form1Tab === 'commercial-schedule' && selectedPropertyId) {
        await submitCommercialSchedule(selectedPropertyId);
        Alert.alert('Submitted', 'Commercial schedule submitted.');
      } else if (activeForm === 'FORM1' && form1Tab === 'part-8' && selectedPropertyId) {
        await submitForm1Execution(selectedPropertyId);
        Alert.alert('Submitted', 'Execution submitted for review.');
      } else if (activeForm === 'FORM2') {
        const f2Id = form2Data.__agreementId;
        if (!f2Id) {
          Alert.alert('Save Draft First', 'Please save Form 2 as a draft before submitting.');
          return;
        }
        await submitForm2(f2Id);
        setForm2Data(prev => ({ ...prev, __status: 'SUBMITTED' }));
        Alert.alert('Submitted', 'Form 2 Tenant Agreement submitted.');
      } else if (activeForm === 'FORM4') {
        const f4Id = form4Data.__agreementId;
        if (!f4Id) {
          Alert.alert('Save Draft First', 'Please save Form 4 as a draft before submitting.');
          return;
        }
        await submitSubletting(f4Id);
        Alert.alert('Submitted', 'Form 4 Subletting Agreement submitted.');
      }
    } catch (err) {
      Alert.alert('Submit Failed', err instanceof Error ? err.message : 'Unable to submit.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenHistory = async () => {
      try {
        let res: any;
        if (form1Tab === 'part-1') {
          if (!recordId) {
            Alert.alert('No History Yet', 'Save a draft first to view history.');
            return;
          }
          res = await getPropertyOwnerInfoHistory(recordId);
        } else if (form1Tab === 'part-2') {
          if (!selectedPropertyId) {
            Alert.alert('Select Property', 'Please select a property first to view history.');
            return;
          }
          res = await getLegalVerificationHistory(selectedPropertyId);
        } else if (form1Tab === 'commercial-schedule') {
          if (!selectedPropertyId) {
            Alert.alert('Select Property', 'Please select a property first to view history.');
            return;
          }
          res = await getCommercialScheduleHistory(selectedPropertyId);
        } else if (form1Tab === 'part-8') {
          if (!selectedPropertyId) {
            Alert.alert('Select Property', 'Please select a property first to view history.');
            return;
          }
          res = await getForm1ExecutionHistory(selectedPropertyId);
        }
        const list = Array.isArray(res)
          ? res
          : res?.data?.data ??
          res?.data?.history ??
          res?.data?.entries ??
          res?.data?.records ??
          res?.history ??
          res?.entries ??
          res?.records ??
          res?.data ??
          [];
        setHistoryItems(Array.isArray(list) ? list : extractList(res));
        setHistoryOpen(true);
        return;
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || 'Unable to load history.';
        Alert.alert('History Error', msg);
      }
      if (recordId == null) {
        setHistoryItems([]);
        setHistoryOpen(true);
        return;
      }
      try {
        const res = await getPropertyOwnerInfoHistory(recordId);
        setHistoryItems(extractList(res));
      } catch {
        setHistoryItems([]);
      }
      setHistoryOpen(true);
    };

    const renderInput = (
      key: string,
      label: string,
      placeholder: string,
      opts?: { required?: boolean; tooltip?: string; multiline?: boolean; keyboardType?: any },
    ) => (
      <View key={key} style={{ marginBottom: 14 }}>
        <FieldLabel
          label={label}
          required={opts?.required}
          tooltip={opts?.tooltip}
          onInfo={(title, text) => setTooltip({ title, text })}
        />
        {placeholder === 'dd/mm/yyyy' ? (
          <Pressable
            disabled={isPart1Locked}
            onPress={() =>
              setDatePickerTarget({
                label,
                onSelect: val => setP1(prev => ({ ...prev, [key]: val })),
              })
            }
            style={[
              styles.input,
              { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
              isPart1Locked && { opacity: 0.7 },
            ]}>
            <AppText variant="body" color={p1[key] ? THEME.ink : '#94A3B8'}>
              {p1[key] || 'dd/mm/yyyy'}
            </AppText>
            <Icon name="calendar" size={16} color={THEME.muted} />
          </Pressable>
        ) : (
          <TextInput
            value={p1[key] ?? ''}
            onChangeText={val => setP1(prev => ({ ...prev, [key]: val }))}
            placeholder={placeholder}
            placeholderTextColor="#94A3B8"
            editable={!isPart1Locked}
            multiline={opts?.multiline}
            keyboardType={opts?.keyboardType}
            style={[
              styles.input,
              opts?.multiline && { minHeight: 80, textAlignVertical: 'top', paddingTop: 10 },
              isPart1Locked && { opacity: 0.7 },
            ]}
          />
        )}
      </View>
    );

    const renderSection = (title: string, children: React.ReactNode) => (
      <View style={styles.section}>
        <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
          {title}
        </AppText>
        {children}
      </View>
    );

    if (allowedForms.length === 0) {
      return (
        <View style={[styles.container, { alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
          <AppText variant="h3" color={THEME.ink}>Access Restricted</AppText>
          <AppText variant="caption" color={THEME.muted} style={{ marginTop: 6, textAlign: 'center' }}>
            Your role does not have permission to access Agreements / Forms.
          </AppText>
        </View>
      );
    }

    return (
      <View style={styles.container}>
        {/* Top White Header */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 20) + 8 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <Pressable onPress={() => navigation.goBack()} style={{ padding: 4 }}>
              <Icon name="chevronLeft" size={22} color={THEME.ink} />
            </Pressable>
            <AppText variant="h3" color={THEME.ink} style={{ fontWeight: '800' }} numberOfLines={1}>
              Agreements / Forms
            </AppText>
          </View>
          {recordId !== null || selectedPropertyId !== '' ? (
            <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
              <AppText variant="caption" color={statusMeta.text} style={{ fontSize: 10.5, fontWeight: '800' }}>
                {statusMeta.label}
              </AppText>
            </View>
          ) : null}
        </View>

        {/* Form Switcher (RBAC) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.switcherScroll}
          contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 12, gap: 8, paddingVertical: 6 }}>
          {allowedForms.map(f => {
            const active = activeForm === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setActiveForm(f.key)}
                style={[styles.pillTab, active && styles.pillTabActive]}>
                <AppText
                  variant="caption"
                  numberOfLines={1}
                  color={active ? '#FFFFFF' : THEME.burgundy}
                  style={{ fontWeight: '700' }}>
                  {f.label}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Form 1 Tabs */}
        {activeForm === 'FORM1' ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.subTabScroll}
            contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 12, gap: 8, paddingVertical: 6 }}>
            {([
              { key: 'part-1', label: 'Property Information' },
              { key: 'part-2', label: 'Legal Verification' },
              { key: 'commercial-schedule', label: 'Commercial Schedule' },
              { key: 'part-8', label: 'Execution' },
            ] as const).map(tab => {
              const active = form1Tab === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => {
                    setForm1Tab(tab.key);
                    loadTabData(tab.key, selectedPropertyId);
                  }}
                  style={[styles.subTab, active && styles.subTabActive]}>
                  <AppText
                    variant="caption"
                    numberOfLines={1}
                    color={active ? '#FFFFFF' : THEME.muted}
                    style={{ fontWeight: '700' }}>
                    {tab.label}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 92 }}
          showsVerticalScrollIndicator={false}>
          {/* Audit History Banner */}
          {activeForm === 'FORM1' ? (
            <View style={styles.auditBanner}>
              <View style={{ flex: 1 }}>
                <AppText variant="label" color={THEME.ink} style={{ fontWeight: '800' }}>
                  Property Information Audit History
                </AppText>
                <AppText variant="caption" color={THEME.muted} style={{ marginTop: 2 }}>
                  View previous changes, submissions and approvals.
                </AppText>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  onPress={() => Alert.alert('Download PDF', 'Agreement PDF download triggered.')}
                  style={[styles.burgundyBtn, { flex: 1 }]}>
                  <AppText variant="caption" numberOfLines={1} color="#FFFFFF" style={{ fontWeight: '700' }}>
                    Download PDF
                  </AppText>
                </Pressable>
                <Pressable onPress={handleOpenHistory} style={[styles.outlineBtn, { flex: 1 }]}>
                  <AppText variant="caption" numberOfLines={1} color={THEME.ink} style={{ fontWeight: '700' }}>
                    View History
                  </AppText>
                </Pressable>
              </View>
            </View>
          ) : null}

          {loading ? (
            <View style={{ padding: 40, alignItems: 'center' }}>
              <ActivityIndicator size="large" color={THEME.burgundy} />
            </View>
          ) : activeForm === 'FORM1' && form1Tab === 'part-1' ? (
            <View style={styles.card}>
              {renderSection(
                'SELECT PROPERTY',
                <View>
                  <FieldLabel
                    label="Form / Property ID"
                    required
                    tooltip="Select the property to link this Owner Rental/Lease Agreement."
                    onInfo={(title, text) => setTooltip({ title, text })}
                  />
                  <Pressable
                    onPress={() => setPropertyMenuOpen(true)}
                    style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                    <AppText variant="body" numberOfLines={1} color={selectedPropertyId ? THEME.ink : '#94A3B8'} style={{ flex: 1, marginRight: 8 }}>
                      {selectedPropertyLabel}
                    </AppText>
                    <Icon name="chevronDown" size={16} color={THEME.muted} />
                  </Pressable>
                </View>,
              )}

              {renderSection(
                'A. FORM AND AGREEMENT DETAILS',
                <>
                  {renderInput('agreementExecutionDate', 'Agreement Execution Date', 'dd/mm/yyyy', { required: true })}
                  {renderInput('agreementExecutionPlace', 'Agreement Execution Place', 'Enter agreement execution place', { required: true })}
                  {renderInput('ownerType', 'Owner Type', 'Select Owner Type', { required: true })}
                </>,
              )}

              {renderSection(
                'B. PROPERTY OWNER IDENTIFICATION AND CONTACT DETAILS',
                <>
                  {renderInput('ownerIdType', 'Owner ID Type', 'Select Owner ID Type', { required: true })}
                  {renderInput('ownerIdReferenceNumber', 'Owner ID Reference Number', 'Enter owner id reference number', { required: true })}
                  {renderInput('ownerFullLegalName', 'Owner Full Legal Name', 'Enter owner full legal name', { required: true })}
                  {renderInput('ownerMobileNumber', 'Owner Mobile Number', 'Enter owner mobile number', { required: true, keyboardType: 'phone-pad' })}
                  {renderInput('ownerEmailAddress', 'Owner Email Address', 'Enter owner email address', { required: true, keyboardType: 'email-address' })}
                  {renderInput('ownerResidentialAddress', 'Owner Residential / Registered Address', 'Enter owner residential / registered address', { required: true, multiline: true })}
                  {renderInput('ownerTaxParticulars', 'Owner Tax Particulars', 'Enter owner tax particulars')}
                  {renderInput('coOwnerNames', 'Co-owner Name(s)', 'Enter co-owner name(s)')}
                  {renderInput('coOwnerConsentObtained', 'Co-owner Consent Obtained', 'Select Co-owner Consent Obtained', { required: true })}
                </>,
              )}

              {renderSection(
                'C. OWNER BANK AND BENEFICIARY DETAILS',
                <>
                  {renderInput('bankName', 'Bank Name', 'Enter bank name', { required: true })}
                  {renderInput('bankBranch', 'Bank Branch', 'Enter bank branch', { required: true })}
                  {renderInput('beneficiaryName', 'Beneficiary Name', 'Enter beneficiary name', { required: true })}
                  {renderInput('bankAccountNumber', 'Bank Account Number', 'Enter bank account number', { required: true, keyboardType: 'numeric' })}
                  {renderInput('confirmBankAccountNumber', 'Confirm Bank Account Number', 'Enter confirm bank account number', { required: true, keyboardType: 'numeric' })}
                  {renderInput('ifscCode', 'IFSC Code', 'Enter ifsc code', { required: true })}
                </>,
              )}

              {renderSection(
                'D. SIIPL COMPANY AND AUTHORITY DETAILS',
                <>
                  {renderInput('siiplRegisteredOfficeAddress', 'SIIPL Registered Office Address', 'Enter siipl registered office address', { required: true })}
                  {renderInput('authorizedSignatoryName', 'Authorized Signatory Name', 'Enter authorized signatory name', { required: true })}
                  {renderInput('authorizedSignatoryDesignation', 'Authorized Signatory Designation', 'Enter authorized signatory designation', { required: true })}
                  {renderInput('boardAuthorityRef', 'Board Authority / Resolution Reference', 'Enter board authority / resolution reference', { required: true })}
                </>,
              )}

              {renderSection(
                'E. PROPERTY ADDRESS AND IDENTIFICATION',
                <>
                  {renderInput('propertyAddress', 'Property Full Postal Address', 'Enter property full postal address', { required: true, multiline: true })}
                  {renderInput('city', 'City', 'Enter city', { required: true })}
                  {renderInput('state', 'State', 'Enter state', { required: true })}
                  {renderInput('pinCode', 'PIN Code', 'Enter pin code', { required: true, keyboardType: 'numeric' })}
                  {renderInput('flatUnitNumber', 'Flat / Unit Number', 'Enter flat / unit number', { required: true })}
                  {renderInput('surveyNumber', 'Survey Number', 'Enter survey number', { required: true })}
                  {renderInput('khataNumber', 'Khata Number', 'Enter khata number', { required: true })}
                  {renderInput('pidNumber', 'PID Number', 'Enter pid number', { required: true })}
                </>,
              )}

              {renderSection(
                'F. PROPERTY PHYSICAL DETAILS, PARKING AND UTILITIES',
                <>
                  {renderInput('floorNumber', 'Floor Number', 'Enter floor number', { required: true })}
                  {renderInput('builtUpAreaSqft', 'Built-up Area (sq. ft.)', 'Enter built-up area (sq. ft.)', { required: true, keyboardType: 'numeric' })}
                  {renderInput('carpetAreaSqft', 'Carpet Area (sq. ft.)', 'Enter carpet area (sq. ft.)', { required: true, keyboardType: 'numeric' })}
                  {renderInput('parkingSpaces', 'Number of Parking Spaces', 'Enter number of parking spaces', { required: true, keyboardType: 'numeric' })}
                </>,
              )}

              {renderSection(
                'G. PERMITTED PROPERTY USE AND APPROVALS',
                <>
                  {renderInput('permittedPropertyUse', 'Permitted Property Use', 'Select Permitted Property Use', { required: true })}
                  {renderInput('otherPermittedUseDetails', 'Other Permitted Use Details', 'Enter other permitted use details')}
                  {renderInput('occupancyCertificateAvailable', 'Property Approval / Occupancy Certificate Available', 'Select Property Approval / Occupancy Certificate Available', { required: true })}
                  {renderInput('approvalCertificateReference', 'Approval / Certificate Reference', 'Enter approval / certificate reference')}
                </>,
              )}

              {renderSection(
                'H. POSSESSION AND LEASE DETAILS',
                <>
                  {renderInput('expectedPossessionDate', 'Expected Possession Date', 'dd/mm/yyyy', { required: true })}
                  {renderInput('leaseCommencementDate', 'Lease Commencement Date', 'dd/mm/yyyy', { required: true })}
                  {renderInput('masterLeaseEndDate', 'Master Lease End Date', 'dd/mm/yyyy', { required: true })}
                  {renderInput('masterLeaseRenewalOption', 'Master Lease Renewal Option', 'Select Master Lease Renewal Option', { required: true })}
                  {renderInput('renewalNoticePeriodMonths', 'Renewal Notice Period (Months)', 'Enter renewal notice period (months)', { required: true, keyboardType: 'numeric' })}
                  {renderInput('additionalConditions', 'Additional Possession / Renewal Conditions', 'Enter additional possession / renewal conditions', { multiline: true })}
                </>,
              )}
            </View>
          ) : activeForm === 'FORM1' && form1Tab === 'part-2' ? (
            <View style={styles.card}>
              {/* Property Selector & Initialize */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  SELECT PROPERTY &amp; INITIALIZE
                </AppText>
                <Pressable
                  onPress={() => setPropertyMenuOpen(true)}
                  style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                  <AppText variant="body" numberOfLines={1} color={selectedPropertyId ? THEME.ink : '#94A3B8'} style={{ flex: 1, marginRight: 8 }}>
                    {selectedPropertyLabel}
                  </AppText>
                  <Icon name="chevronDown" size={16} color={THEME.muted} />
                </Pressable>
                {selectedPropertyId ? (
                  <Pressable
                    onPress={() => loadTabData('part-2', selectedPropertyId)}
                    style={[styles.burgundyBtn, { marginTop: 8 }]}>
                    <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>
                      Initialize Legal Verification
                    </AppText>
                  </Pressable>
                ) : null}
              </View>

              {/* 5 Visible Legal Verification Checks */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  LEGAL VERIFICATION CHECKLIST
                </AppText>
                {legalItems
                  .filter(item => {
                    const code = String(item.checkCode ?? item.checklistCode ?? '').toUpperCase();
                    return !['ENCUMBRANCE', 'BUILDING_APPROVALS', 'LEGAL_DISPUTES'].includes(code);
                  })
                  .map((item, idx) => {
                    const code = String(item.checkCode ?? item.checklistCode ?? '').toUpperCase();
                    const LABELS: Record<string, string> = {
                      TITLE_DEED: 'Title deed and ownership chain',
                      KHATA_TAX: 'Khata and property tax records',
                      COOWNER_PERMISSIONS: 'Required co-owner permission',
                      SUBLETTING_AUTHORITY: 'Authority to lease and permit subletting',
                      UTILITY_DUES: 'Utility and association dues',
                    };
                    const displayTitle = LABELS[code] ?? item.title ?? code ?? `Check #${idx + 1}`;
                    return (
                      <View
                        key={code || idx}
                        style={{
                          backgroundColor: '#FAF5EB',
                          borderWidth: 1,
                          borderColor: THEME.cardBorder,
                          borderRadius: 10,
                          padding: 12,
                          marginBottom: 10,
                          gap: 8,
                        }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <AppText variant="label" color={THEME.ink} style={{ fontWeight: '700', flex: 1 }}>
                            {displayTitle}
                          </AppText>
                          <View style={{ flexDirection: 'row', gap: 6 }}>
                            {(['PENDING', 'VERIFIED'] as const).map(opt => {
                              const active = (item.outcome ?? 'PENDING') === opt;
                              return (
                                <Pressable
                                  key={opt}
                                  onPress={() =>
                                    setLegalItems(prev =>
                                      prev.map(it =>
                                        String(it.checkCode ?? it.checklistCode ?? '').toUpperCase() === code
                                          ? { ...it, outcome: opt }
                                          : it,
                                      ),
                                    )
                                  }
                                  style={{
                                    paddingHorizontal: 8,
                                    paddingVertical: 4,
                                    borderRadius: 6,
                                    backgroundColor: active ? (opt === 'VERIFIED' ? '#15803D' : '#B45309') : '#FFFFFF',
                                    borderWidth: 1,
                                    borderColor: active ? (opt === 'VERIFIED' ? '#15803D' : '#B45309') : '#CBD5E1',
                                  }}>
                                  <AppText variant="caption" color={active ? '#FFFFFF' : THEME.muted} style={{ fontSize: 10, fontWeight: '700' }}>
                                    {opt}
                                  </AppText>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                        <TextInput
                          value={item.documentReference ?? ''}
                          onChangeText={val =>
                            setLegalItems(prev =>
                              prev.map(it =>
                                String(it.checkCode ?? it.checklistCode ?? '').toUpperCase() === code
                                  ? { ...it, documentReference: val }
                                  : it,
                              ),
                            )
                          }
                          placeholder="Document Reference"
                          placeholderTextColor="#94A3B8"
                          style={styles.input}
                        />
                        <TextInput
                          value={item.referenceDate ?? ''}
                          onChangeText={val =>
                            setLegalItems(prev =>
                              prev.map(it =>
                                String(it.checkCode ?? it.checklistCode ?? '').toUpperCase() === code
                                  ? { ...it, referenceDate: val }
                                  : it,
                              ),
                            )
                          }
                          placeholder="Reference Date (dd/mm/yyyy)"
                          placeholderTextColor="#94A3B8"
                          style={styles.input}
                        />
                        <TextInput
                          value={item.observation ?? ''}
                          onChangeText={val =>
                            setLegalItems(prev =>
                              prev.map(it =>
                                String(it.checkCode ?? it.checklistCode ?? '').toUpperCase() === code
                                  ? { ...it, observation: val }
                                  : it,
                              ),
                            )
                          }
                          placeholder="Observation / remarks..."
                          placeholderTextColor="#94A3B8"
                          multiline
                          style={[styles.input, { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 }]}
                        />
                      </View>
                    );
                  })}
              </View>

              {/* Utility Details */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  UTILITY DETAILS
                </AppText>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {([
                    { key: 'waterRequirement', label: 'Water Requirement' },
                    { key: 'electricityRequirement', label: 'Electricity Requirement' },
                  ] as const).map(u => (
                    <View key={u.key} style={{ flex: 1, gap: 6 }}>
                      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                        {u.label}
                      </AppText>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(['YES', 'NO'] as const).map(v => {
                          const active = legalClearance[u.key] === v;
                          return (
                            <Pressable
                              key={v}
                              onPress={() => setLegalClearance(prev => ({ ...prev, [u.key]: v }))}
                              style={[styles.subTab, active && styles.subTabActive, { flex: 1 }]}>
                              <AppText variant="caption" color={active ? '#FFFFFF' : THEME.muted} style={{ fontWeight: '700' }}>
                                {v}
                              </AppText>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              </View>

              {/* Legal Clearance */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  LEGAL CLEARANCE
                </AppText>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                  {(['APPROVED', 'HOLD', 'REJECTED'] as const).map(s => {
                    const active = legalClearance.legalStatus === s;
                    return (
                      <Pressable
                        key={s}
                        onPress={() => setLegalClearance(prev => ({ ...prev, legalStatus: s }))}
                        style={[styles.subTab, active && styles.subTabActive, { flex: 1 }]}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : THEME.muted} style={{ fontSize: 10.5, fontWeight: '700' }}>
                          {s}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  value={legalClearance.legalMemoReference}
                  onChangeText={val => setLegalClearance(prev => ({ ...prev, legalMemoReference: val }))}
                  placeholder="Legal Memo Reference"
                  placeholderTextColor="#94A3B8"
                  style={[styles.input, { marginBottom: 8 }]}
                />
                <TextInput
                  value={legalClearance.legalMemoDate}
                  onChangeText={val => setLegalClearance(prev => ({ ...prev, legalMemoDate: val }))}
                  placeholder="Legal Memo Date (dd/mm/yyyy)"
                  placeholderTextColor="#94A3B8"
                  style={[styles.input, { marginBottom: 8 }]}
                />
                <TextInput
                  value={legalClearance.legalClearanceRemarks}
                  onChangeText={val => setLegalClearance(prev => ({ ...prev, legalClearanceRemarks: val }))}
                  placeholder="Legal Clearance Remarks"
                  placeholderTextColor="#94A3B8"
                  multiline
                  style={[styles.input, { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 }]}
                />
              </View>

              {/* Maintenance Clearance */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  MAINTENANCE CLEARANCE
                </AppText>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                  {(['APPROVED', 'HOLD', 'REJECTED'] as const).map(s => {
                    const active = legalClearance.maintStatus === s;
                    return (
                      <Pressable
                        key={s}
                        onPress={() => setLegalClearance(prev => ({ ...prev, maintStatus: s }))}
                        style={[styles.subTab, active && styles.subTabActive, { flex: 1 }]}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : THEME.muted} style={{ fontSize: 10.5, fontWeight: '700' }}>
                          {s}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  value={legalClearance.maintMemoReference}
                  onChangeText={val => setLegalClearance(prev => ({ ...prev, maintMemoReference: val }))}
                  placeholder="Maintenance Memo Reference"
                  placeholderTextColor="#94A3B8"
                  style={[styles.input, { marginBottom: 8 }]}
                />
                <TextInput
                  value={legalClearance.maintMemoDate}
                  onChangeText={val => setLegalClearance(prev => ({ ...prev, maintMemoDate: val }))}
                  placeholder="Maintenance Memo Date (dd/mm/yyyy)"
                  placeholderTextColor="#94A3B8"
                  style={[styles.input, { marginBottom: 8 }]}
                />
                <TextInput
                  value={legalClearance.maintClearanceRemarks}
                  onChangeText={val => setLegalClearance(prev => ({ ...prev, maintClearanceRemarks: val }))}
                  placeholder="Maintenance Clearance Remarks"
                  placeholderTextColor="#94A3B8"
                  multiline
                  style={[styles.input, { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 }]}
                />
              </View>
            </View>
          ) : activeForm === 'FORM1' && form1Tab === 'commercial-schedule' ? (
            <View style={styles.card}>
              {/* Property Selector & Initialize */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  SELECT PROPERTY &amp; INITIALIZE
                </AppText>
                <Pressable
                  onPress={() => setPropertyMenuOpen(true)}
                  style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                  <AppText variant="body" numberOfLines={1} color={selectedPropertyId ? THEME.ink : '#94A3B8'} style={{ flex: 1, marginRight: 8 }}>
                    {selectedPropertyLabel}
                  </AppText>
                  <Icon name="chevronDown" size={16} color={THEME.muted} />
                </Pressable>
                {selectedPropertyId ? (
                  <Pressable
                    onPress={() => loadTabData('commercial-schedule', selectedPropertyId)}
                    style={[styles.burgundyBtn, { marginTop: 8 }]}>
                    <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>
                      Initialize / Refresh Commercial Schedule
                    </AppText>
                  </Pressable>
                ) : null}
              </View>

              {/* Part III Commercial Schedule Fields */}
              {([
                {
                  title: 'RENT & DEPOSIT',
                  fields: [
                    { key: 'monthlyRent', label: 'Monthly Rent (₹)', numeric: true },
                    { key: 'ownerSecurityDeposit', label: 'Owner Security Deposit (₹)', numeric: true },
                  ],
                },
                {
                  title: 'PAYMENT DETAILS',
                  fields: [
                    { key: 'ownerPaymentDueDay', label: 'Payment Due Day (1–31)', numeric: true },
                    { key: 'ownerPaymentMethod', label: 'Payment Method' },
                    { key: 'ownerPaymentTerms', label: 'Payment Terms', multiline: true },
                  ],
                },
                {
                  title: 'TERM, LOCK-IN & NOTICE',
                  fields: [
                    { key: 'agreementTermMonths', label: 'Agreement Term (Months)', numeric: true },
                    { key: 'siiplLockInMonths', label: 'SIIPL Lock-in (Months)', numeric: true },
                    { key: 'ownerLockInMonths', label: 'Owner Lock-in (Months)', numeric: true },
                    { key: 'siiplNoticeMonths', label: 'SIIPL Notice (Months)', numeric: true },
                    { key: 'ownerNoticeMonths', label: 'Owner Notice (Months)', numeric: true },
                  ],
                },
                {
                  title: 'ESCALATION',
                  fields: [
                    { key: 'escalationPercentage', label: 'Escalation Percentage (%)', numeric: true },
                    { key: 'escalationEffectiveDate', label: 'Escalation Effective Date (dd/mm/yyyy)' },
                    { key: 'nextEscalationDate', label: 'Next Escalation Date (dd/mm/yyyy)' },
                    { key: 'escalationTerms', label: 'Escalation Terms', multiline: true },
                  ],
                },
                {
                  title: 'RENT COMMENCEMENT & FIT-OUT',
                  fields: [
                    { key: 'rentCommencementDate', label: 'Rent Commencement Date (dd/mm/yyyy)' },
                    { key: 'fitOutStartDate', label: 'Fit-Out Start Date (dd/mm/yyyy)' },
                    { key: 'fitOutEndDate', label: 'Fit-Out End Date (dd/mm/yyyy)' },
                    { key: 'fitOutRentFree', label: 'Fit-Out Rent Free (YES / NO)' },
                    { key: 'fitOutTerms', label: 'Fit-Out Terms', multiline: true },
                  ],
                },
                {
                  title: 'TAXES, CHARGES & UTILITIES',
                  fields: [
                    { key: 'tdsApplicable', label: 'TDS Applicable (YES / NO)' },
                    { key: 'gstApplicable', label: 'GST Applicable (YES / NO)' },
                    { key: 'gstResponsibility', label: 'GST Responsibility (Owner / SIIPL)' },
                    { key: 'associationChargesResponsibility', label: 'Association Charges Responsibility' },
                    { key: 'propertyTaxResponsibility', label: 'Property Tax Responsibility' },
                    { key: 'utilitiesResponsibility', label: 'Utilities Responsibility' },
                    { key: 'otherChargesTerms', label: 'Other Charges Terms', multiline: true },
                  ],
                },
                {
                  title: 'REPAIRS & MAINTENANCE',
                  fields: [
                    { key: 'ownerRepairResponsibility', label: 'Owner Repair Responsibility' },
                    { key: 'siiplRepairResponsibility', label: 'SIIPL Repair Responsibility' },
                    { key: 'repairApprovalLimit', label: 'Repair Approval Limit (₹)', numeric: true },
                    { key: 'emergencyRepairTerms', label: 'Emergency Repair Terms', multiline: true },
                  ],
                },
                {
                  title: '9. INSURANCE',
                  fields: [
                    { key: 'ownerInsuranceResponsibility', label: 'Owner Insurance Responsibility *' },
                    { key: 'siiplInsuranceResponsibility', label: 'SIIPL Insurance Responsibility *' },
                  ],
                },
                {
                  title: '10. PERMITTED OCCUPANCY',
                  fields: [
                    { key: 'permittedOccupancy', label: 'Permitted Occupancy *' },
                    { key: 'maxOccupants', label: 'Maximum Number of Occupants *', numeric: true },
                  ],
                },
                {
                  title: '11. SUBTENANT RIGHTS & DEPOSIT HANDLING',
                  fields: [
                    { key: 'subtenantExitRights', label: 'Subtenant Exit Rights *' },
                    { key: 'subtenantDepositHandling', label: 'Subtenant Deposit Handling *' },
                  ],
                },
                {
                  title: '12. HANDBACK STANDARD & TIMELINE',
                  fields: [
                    { key: 'ownerHandbackStandard', label: 'Owner Handback Standard *' },
                    { key: 'handbackTimelineDays', label: 'Handback Timeline (Days) *', numeric: true },
                    { key: 'handbackTerms', label: 'Additional Handback Terms', multiline: true },
                  ],
                },
              ] as Array<{ title: string; fields: Array<{ key: string; label: string; numeric?: boolean; multiline?: boolean }> }>).map(group => (
                <View key={group.title} style={styles.section}>
                  <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                    {group.title}
                  </AppText>
                  {group.fields.map(f => (
                    <View key={f.key} style={{ marginBottom: 10 }}>
                      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                        {f.label}
                      </AppText>
                      <TextInput
                        value={String(commercialData[f.key] ?? '')}
                        onChangeText={val => setCommercialData(prev => ({ ...prev, [f.key]: val }))}
                        placeholder={f.label}
                        placeholderTextColor="#94A3B8"
                        keyboardType={f.numeric ? 'numeric' : 'default'}
                        multiline={f.multiline}
                        style={[
                          styles.input,
                          f.multiline && { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 },
                        ]}
                      />
                    </View>
                  ))}
                </View>
              ))}

              {/* Editable 10 Fixed Annexure A Inventory Areas */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  ANNEXURE A — FIXED INVENTORY AREAS (10)
                </AppText>
                {ANNEXURE_A_AREAS.map((area, idx) => {
                  const rowKey = `annexureA_${idx}`;
                  const row = (commercialData[rowKey] as Record<string, string>) ?? {};
                  return (
                    <View
                      key={area}
                      style={{
                        backgroundColor: '#FAF5EB',
                        borderWidth: 1,
                        borderColor: THEME.cardBorder,
                        borderRadius: 10,
                        padding: 12,
                        marginBottom: 10,
                        gap: 8,
                      }}>
                      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                        {idx + 1}. {area}
                      </AppText>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput
                          value={row.condition ?? ''}
                          onChangeText={val =>
                            setCommercialData(prev => ({ ...prev, [rowKey]: { ...row, condition: val } }))
                          }
                          placeholder="Condition (e.g. Good)"
                          placeholderTextColor="#94A3B8"
                          style={[styles.input, { flex: 1 }]}
                        />
                        <TextInput
                          value={row.quantity ?? ''}
                          onChangeText={val =>
                            setCommercialData(prev => ({ ...prev, [rowKey]: { ...row, quantity: val } }))
                          }
                          placeholder="Qty"
                          placeholderTextColor="#94A3B8"
                          keyboardType="numeric"
                          style={[styles.input, { width: 78 }]}
                        />
                      </View>
                      <TextInput
                        value={row.remarks ?? ''}
                        onChangeText={val =>
                          setCommercialData(prev => ({ ...prev, [rowKey]: { ...row, remarks: val } }))
                        }
                        placeholder="Remarks"
                        placeholderTextColor="#94A3B8"
                        style={styles.input}
                      />
                    </View>
                  );
                })}
              </View>
              {/* 17 Mandatory Master Lease & Subletting Clauses */}
              <View style={styles.section}>
                {(() => {
                  const CLAUSES = [
                    'Parties and premises',
                    'Grant of possession and term',
                    'Express subletting and re-leasing authority',
                    'Marketing authority',
                    'Owner rent and deposit',
                    'Condition and inventory',
                    'Repairs and maintenance',
                    'Utilities and outgoings',
                    'Alterations and furnishings',
                    'Access, inspection and safety',
                    'Insurance and liability',
                    'Representations and indemnity',
                    'Default and cure',
                    'Expiry and downstream tenancies',
                    'Return and settlement',
                    'Notices and disputes',
                    'Entire agreement and hierarchy',
                  ];
                  const confirmed = CLAUSES.filter((_, i) => commercialData[`clause_${i}`] === true).length;
                  return (
                    <>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <AppText variant="label" color={THEME.burgundy} style={[styles.sectionTitle, { borderBottomWidth: 0, marginBottom: 0 }]}>
                          MASTER LEASE CLAUSES (17)
                        </AppText>
                        <View style={{ backgroundColor: confirmed === 17 ? '#DCFCE7' : '#FEF3C7', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 }}>
                          <AppText variant="caption" color={confirmed === 17 ? '#15803D' : '#B45309'} style={{ fontWeight: '800', fontSize: 10.5 }}>
                            {confirmed} / 17 Confirmed
                          </AppText>
                        </View>
                      </View>
                      {CLAUSES.map((clause, i) => {
                        const checked = commercialData[`clause_${i}`] === true;
                        return (
                          <Pressable
                            key={clause}
                            onPress={() => setCommercialData(prev => ({ ...prev, [`clause_${i}`]: !checked }))}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 10,
                              paddingVertical: 9,
                              borderBottomWidth: 1,
                              borderBottomColor: '#F1F5F9',
                            }}>
                            <View
                              style={{
                                width: 20,
                                height: 20,
                                borderRadius: 4,
                                borderWidth: 1.5,
                                borderColor: checked ? THEME.burgundy : '#94A3B8',
                                backgroundColor: checked ? THEME.burgundy : '#FFFFFF',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}>
                              {checked ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
                            </View>
                            <AppText variant="caption" color={THEME.ink} style={{ flex: 1, fontWeight: '600' }}>
                              {i + 1}. {clause} <AppText color="#DC2626">*</AppText>
                            </AppText>
                          </Pressable>
                        );
                      })}
                    </>
                  );
                })()}
              </View>

              {/* Evidence Register EV-01 to EV-06 */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  EVIDENCE REGISTER (EV-01 TO EV-06)
                </AppText>
                {['EV-01', 'EV-02', 'EV-03', 'EV-04', 'EV-05', 'EV-06'].map(evId => {
                  const ev = (commercialData[`ev_${evId}`] as Record<string, string>) ?? {};
                  return (
                    <View
                      key={evId}
                      style={{
                        backgroundColor: '#FAF5EB',
                        borderWidth: 1,
                        borderColor: THEME.cardBorder,
                        borderRadius: 10,
                        padding: 12,
                        marginBottom: 8,
                        gap: 8,
                      }}>
                      <AppText variant="caption" color={THEME.burgundy} style={{ fontWeight: '800' }}>
                        {evId}
                      </AppText>
                      <TextInput
                        value={ev.fileRef ?? ''}
                        onChangeText={val =>
                          setCommercialData(prev => ({ ...prev, [`ev_${evId}`]: { ...ev, fileRef: val } }))
                        }
                        placeholder="File name / link / timestamp *"
                        placeholderTextColor="#94A3B8"
                        style={styles.input}
                      />
                      <TextInput
                        value={ev.description ?? ''}
                        onChangeText={val =>
                          setCommercialData(prev => ({ ...prev, [`ev_${evId}`]: { ...ev, description: val } }))
                        }
                        placeholder="Area / description *"
                        placeholderTextColor="#94A3B8"
                        style={styles.input}
                      />
                      <TextInput
                        value={ev.verifiedBy ?? ''}
                        onChangeText={val =>
                          setCommercialData(prev => ({ ...prev, [`ev_${evId}`]: { ...ev, verifiedBy: val } }))
                        }
                        placeholder="Verified by *"
                        placeholderTextColor="#94A3B8"
                        style={styles.input}
                      />
                    </View>
                  );
                })}
              </View>

              {/* Owner-to-SIIPL Possession Certificate */}
              <View style={styles.section}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  OWNER-TO-SIIPL POSSESSION CERTIFICATE
                </AppText>
                {[
                  { key: 'actualPossessionDate', label: 'Actual possession date/time *' },
                  { key: 'electricityMeterReading', label: 'Electricity meter ID and reading *' },
                  { key: 'waterMeterReading', label: 'Water meter ID and reading *' },
                  { key: 'keysHandedOver', label: 'Keys / remotes / access cards handed over *' },
                  { key: 'existingDefectsDeadline', label: 'Existing defects / pending repairs and deadline *' },
                  { key: 'rentDepositTxnRef', label: 'Rent / deposit transaction reference *' },
                  { key: 'ownerPossessionAck', label: 'Owner acknowledgement *' },
                  { key: 'siiplManagerAck', label: 'SIIPL Property Manager acknowledgement *' },
                ].map(f => (
                  <View key={f.key} style={{ marginBottom: 10 }}>
                    <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                      {f.label}
                    </AppText>
                    <TextInput
                      value={String(commercialData[f.key] ?? '')}
                      onChangeText={val => setCommercialData(prev => ({ ...prev, [f.key]: val }))}
                      placeholder={f.label}
                      placeholderTextColor="#94A3B8"
                      style={styles.input}
                    />
                  </View>
                ))}
              </View>
            </View>
          ) : activeForm === 'FORM1' && form1Tab === 'part-8' ? (
            <View style={{ gap: 12 }}>
              {/* Burgundy Banner Card */}
              <View
                style={{
                  backgroundColor: THEME.burgundy,
                  borderRadius: 14,
                  padding: 16,
                  gap: 4,
                }}>
                <AppText variant="caption" color="#F5C2C4" style={{ fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9 }}>
                  FORM 001 — PART IV
                </AppText>
                <AppText variant="h2" color="#FFFFFF" style={{ fontWeight: '800' }}>
                  Execution &amp; Sign-off
                </AppText>
                <AppText variant="caption" color="#F8FAFC" style={{ opacity: 0.9 }}>
                  Agreement execution and acknowledgement by authorised signatories and witnesses.
                </AppText>
                <AppText variant="caption" color="#FDE68A" style={{ fontWeight: '700', marginTop: 4 }}>
                  Status: {executionData.workflowStatus ?? executionData.status ?? status ?? 'DRAFT'}
                  {selectedPropertyId ? ` · ${selectedPropertyLabel}` : ''}
                </AppText>
              </View>

              <View style={styles.card}>
                {/* Property Selector */}
                <View style={styles.section}>
                  <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                    CHOOSE PROPERTY *
                  </AppText>
                  <Pressable
                    onPress={() => setPropertyMenuOpen(true)}
                    style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                    <AppText variant="body" numberOfLines={1} color={selectedPropertyId ? THEME.ink : '#94A3B8'} style={{ flex: 1, marginRight: 8 }}>
                      {selectedPropertyLabel}
                    </AppText>
                    <Icon name="chevronDown" size={16} color={THEME.muted} />
                  </Pressable>
                  {selectedPropertyId ? (
                    <AppText variant="caption" color={THEME.muted} style={{ marginTop: 4 }}>
                      Property ID: {selectedPropertyId}
                    </AppText>
                  ) : null}
                </View>

                {/* 6 Signatory Cards */}
                {([
                  { slot: 'owner', title: '1. Owner / all necessary co-owners', isWitness: false },
                  { slot: 'siipl', title: '2. For SIIPL – authorised signatory', isWitness: false },
                  { slot: 'legalAdviser', title: '3. Legal adviser (clearance acknowledgement)', isWitness: false },
                  { slot: 'pmManager', title: '4. Property & Maintenance Manager (clearance acknowledgement)', isWitness: false },
                  { slot: 'witness1', title: '5. Witness 1', isWitness: true },
                  { slot: 'witness2', title: '6. Witness 2', isWitness: true },
                ] as const).map(sig => {
                  const sigObj = (executionData[sig.slot] as Record<string, string>) ?? {};
                  const updateSig = (field: string, val: string) =>
                    setExecutionData(prev => ({
                      ...prev,
                      [sig.slot]: { ...sigObj, [field]: val },
                    }));
                  return (
                    <View
                      key={sig.slot}
                      style={{
                        backgroundColor: '#FAF5EB',
                        borderWidth: 1,
                        borderColor: THEME.cardBorder,
                        borderRadius: 12,
                        padding: 12,
                        gap: 8,
                      }}>
                      <AppText variant="label" color={THEME.ink} style={{ fontWeight: '800' }}>
                        {sig.title}
                      </AppText>
                      <TextInput
                        value={sigObj.name ?? ''}
                        onChangeText={val => updateSig('name', val)}
                        placeholder="Name *"
                        placeholderTextColor="#94A3B8"
                        style={styles.input}
                      />
                      {sig.isWitness ? (
                        <TextInput
                          value={sigObj.address ?? ''}
                          onChangeText={val => updateSig('address', val)}
                          placeholder="Address *"
                          placeholderTextColor="#94A3B8"
                          multiline
                          style={[styles.input, { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 }]}
                        />
                      ) : (
                        <>
                          <Pressable
                            onPress={() =>
                              setDatePickerTarget({
                                label: `${sig.title} — Date`,
                                onSelect: val => updateSig('date', val),
                              })
                            }
                            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                            <AppText variant="body" color={sigObj.date ? THEME.ink : '#94A3B8'}>
                              {sigObj.date || 'dd/mm/yyyy'}
                            </AppText>
                            <Icon name="calendar" size={16} color={THEME.muted} />
                          </Pressable>
                          <TextInput
                            value={sigObj.place ?? ''}
                            onChangeText={val => updateSig('place', val)}
                            placeholder="Place *"
                            placeholderTextColor="#94A3B8"
                            style={styles.input}
                          />
                        </>
                      )}
                      <View
                        style={{
                          borderWidth: 1,
                          borderStyle: 'dashed',
                          borderColor: '#CBD5E1',
                          borderRadius: 10,
                          backgroundColor: '#FFFFFF',
                          paddingVertical: 14,
                          paddingHorizontal: 12,
                          alignItems: 'center',
                          gap: 4,
                        }}>
                        <Icon name="edit" size={18} color={THEME.muted} />
                        <AppText variant="caption" color={THEME.muted} style={{ textAlign: 'center' }}>
                          {sigObj.signatureRef ? `Signature: ${sigObj.signatureRef}` : 'Signature * (tap to attach or verify in web portal)'}
                        </AppText>
                      </View>
                    </View>
                  );
                })}

                {/* Mandatory Notice */}
                <View
                  style={{
                    backgroundColor: '#FAF5EB',
                    borderWidth: 1,
                    borderColor: '#E5DCCB',
                    borderRadius: 10,
                    padding: 12,
                  }}>
                  <AppText variant="caption" color={THEME.ink} style={{ lineHeight: 18 }}>
                    <AppText variant="caption" color={THEME.burgundy} style={{ fontWeight: '800' }}>
                      Mandatory fields: *{' '}
                    </AppText>
                    All signer and witness details, including handwritten electronic signatures, are required before final submission.
                  </AppText>
                </View>

                {/* Execution History Card */}
                <Pressable
                  onPress={handleOpenHistory}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: THEME.cardBorder,
                    borderRadius: 10,
                    padding: 12,
                  }}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="label" color={THEME.ink} style={{ fontWeight: '700' }}>
                      Execution History
                    </AppText>
                    <AppText variant="caption" color={THEME.muted}>
                      View the activity and approval history for this property.
                    </AppText>
                  </View>
                  <Icon name="chevronRight" size={18} color={THEME.muted} />
                </Pressable>
              </View>
            </View>
          ) : activeForm === 'FORM2' ? (
            <View style={{ gap: 12 }}>
              {/* Form 002 Header Card */}
              <View style={styles.card}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="h3" color={THEME.ink} style={{ fontWeight: '800' }}>
                      SIIPL To Tenant Rental / Lease Agreement Form
                    </AppText>
                    <AppText variant="caption" color={THEME.muted} style={{ marginTop: 2 }}>
                      Santhosh Infinity Infra Pvt Ltd • Select a tenant application to auto-fill, review sections, and export
                    </AppText>
                  </View>
                  <View style={{ backgroundColor: '#FDF2F2', borderWidth: 1, borderColor: '#F5C2C4', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                    <AppText variant="caption" color={THEME.burgundy} style={{ fontSize: 10, fontWeight: '800' }}>
                      Form 002
                    </AppText>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  <View style={[styles.input, { flex: 1, height: 40, flexDirection: 'row', alignItems: 'center', paddingRight: 8 }]}>
                    <TextInput
                      value={String(form2Data.__search ?? '')}
                      onChangeText={val => setForm2Data(prev => ({ ...prev, __search: val }))}
                      placeholder="Search by property ID, tenant, location or application reference"
                      placeholderTextColor="#94A3B8"
                      style={{ flex: 1, color: THEME.ink, fontSize: 13 }}
                    />
                    {form2Data.__search ? (
                      <Pressable onPress={() => setForm2Data(prev => ({ ...prev, __search: '' }))} hitSlop={8}>
                        <Icon name="x" size={14} color={THEME.muted} />
                      </Pressable>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => setForm2AppPickerOpen(true)}
                    style={[styles.burgundyBtn, { height: 40, paddingHorizontal: 14 }]}>
                    <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>
                      Search
                    </AppText>
                  </Pressable>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 6 }}>
                  <Pressable
                    onPress={() => setForm2AppPickerOpen(true)}
                    style={[styles.input, { flex: 1, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                    <AppText variant="caption" color={form2Data.__selectedAppLabel ? THEME.ink : '#94A3B8'} numberOfLines={1} style={{ flex: 1 }}>
                      {form2Data.__selectedAppLabel || `-- Select a Tenant Application (${filteredForm2Apps.length}) --`}
                    </AppText>
                    <Icon name="chevronDown" size={14} color={THEME.muted} />
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      listTenantApplicationsForForm2()
                        .then(res => setForm2List(extractList(res)))
                        .catch(() => { })
                    }
                    style={[styles.outlineBtn, { height: 40, paddingHorizontal: 12 }]}>
                    <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                      Refresh
                    </AppText>
                  </Pressable>
                </View>
                <AppText variant="caption" color={THEME.muted} style={{ marginTop: 4 }}>
                  {`Agreement: ${form2Data.__agreementCode ?? '—'} · Status: ${form2Data.__status ?? 'DRAFT'} · ${form2List.length} agreement record(s)`}
                </AppText>
              </View>

              {/* 4 Horizontal Tab Pills */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.subTabScroll}
                contentContainerStyle={{ alignItems: 'center', gap: 8, paddingVertical: 2 }}>
                {([
                  { key: 'part1', label: 'Property Information' },
                  { key: 'part2', label: 'Screening & Approval' },
                  { key: 'part3', label: 'Commercial Schedule' },
                  { key: 'signOff', label: 'Sign-off' },
                ] as const).map(tab => {
                  const active = form2Tab === tab.key;
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => setForm2Tab(tab.key)}
                      style={[styles.subTab, active && styles.subTabActive]}>
                      <AppText variant="caption" numberOfLines={1} color={active ? '#FFFFFF' : THEME.muted} style={{ fontWeight: '700' }}>
                        {tab.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {form2Tab === 'part1' ? (
                <>
                  <View style={{ backgroundColor: THEME.burgundy, borderRadius: 14, padding: 16, gap: 4 }}>
                    <AppText variant="caption" color="#F5C2C4" style={{ fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9 }}>
                      PART I
                    </AppText>
                    <AppText variant="h3" color="#FFFFFF" style={{ fontWeight: '800' }}>
                      Tenant application and personal details
                    </AppText>
                    <AppText variant="caption" color="#F8FAFC" style={{ opacity: 0.9 }}>
                      Applicant identity, contact details, address, occupants, employment, and verification consent
                    </AppText>
                  </View>
                  <View style={styles.card}>
                    {([
                      { key: 'applicationPropertyId', label: 'Tenant application / property ID' },
                      { key: 'tenantFullLegalName', label: 'Tenant full legal name' },
                      { key: 'dob', label: 'Date of birth (only if necessary)', isDate: true },
                      { key: 'mobileAndEmail', label: 'Mobile and email' },
                      { key: 'currentPermanentAddress', label: 'Current and permanent address', multiline: true },
                      { key: 'identityDocRef', label: 'Identity document type / masked reference' },
                      { key: 'additionalOccupants', label: 'Additional adult occupants and relationship', multiline: true },
                      { key: 'emergencyContact', label: 'Emergency contact' },
                      { key: 'employerDetails', label: 'Employer / business name and address', multiline: true },
                      { key: 'occupationWorkLocation', label: 'Occupation / work location' },
                      { key: 'moveInDateTerm', label: 'Move-in date / expected term', isDate: true },
                      { key: 'vehiclesParking', label: 'Vehicles / parking requirement' },
                    ] as Array<{ key: string; label: string; multiline?: boolean; isDate?: boolean }>).map(f => (
                      <View key={f.key} style={{ marginBottom: 10 }}>
                        <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                          {f.label}
                        </AppText>
                        {f.isDate ? (
                          <Pressable
                            onPress={() =>
                              setDatePickerTarget({
                                label: f.label,
                                onSelect: val => setForm2Data(prev => ({ ...prev, [f.key]: val })),
                              })
                            }
                            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                            <AppText variant="body" color={form2Data[f.key] ? THEME.ink : '#94A3B8'}>
                              {form2Data[f.key] || 'dd/mm/yyyy'}
                            </AppText>
                            <Icon name="calendar" size={16} color={THEME.muted} />
                          </Pressable>
                        ) : (
                          <TextInput
                            value={String(form2Data[f.key] ?? '')}
                            onChangeText={val => setForm2Data(prev => ({ ...prev, [f.key]: val }))}
                            placeholder={f.label}
                            placeholderTextColor="#94A3B8"
                            multiline={f.multiline}
                            style={[
                              styles.input,
                              f.multiline && { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 },
                            ]}
                          />
                        )}
                      </View>
                    ))}
                    <Pressable
                      onPress={() => setForm2Data(prev => ({ ...prev, verificationConsent: !prev.verificationConsent }))}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                      <View
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 4,
                          borderWidth: 1.5,
                          borderColor: form2Data.verificationConsent ? THEME.burgundy : '#94A3B8',
                          backgroundColor: form2Data.verificationConsent ? THEME.burgundy : '#FFFFFF',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        {form2Data.verificationConsent ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
                      </View>
                      <AppText variant="caption" color={THEME.ink} style={{ flex: 1, fontWeight: '600' }}>
                        Acknowledge lawful verification &amp; privacy notice
                      </AppText>
                    </Pressable>
                  </View>
                </>
              ) : form2Tab === 'part2' ? (
                <View style={{ gap: 12 }}>
                  <View style={{ backgroundColor: THEME.burgundy, borderRadius: 14, padding: 16, gap: 4 }}>
                    <AppText variant="caption" color="#F5C2C4" style={{ fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9 }}>
                      PART II
                    </AppText>
                    <AppText variant="h3" color="#FFFFFF" style={{ fontWeight: '800' }}>
                      Screening and approval
                    </AppText>
                  </View>
                  <View style={styles.card}>
                    {[
                      'Identity and address',
                      'Employment/business / affordability',
                      'References and occupant details',
                      'Police verification where required',
                      'Permitted use / society compliance',
                      'Head-lease subletting authority and term checked',
                      'Legal adviser final approval',
                    ].map((label, idx) => {
                      const rowKey = `f2p2_${idx}`;
                      const row = (form2Data[rowKey] as Record<string, string>) ?? {};
                      return (
                        <View
                          key={label}
                          style={{
                            backgroundColor: '#FAF5EB',
                            borderWidth: 1,
                            borderColor: THEME.cardBorder,
                            borderRadius: 10,
                            padding: 12,
                            marginBottom: 10,
                            gap: 8,
                          }}>
                          <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                            {idx + 1}. {label}
                          </AppText>
                          <TextInput
                            value={row.evidence ?? ''}
                            onChangeText={val =>
                              setForm2Data(prev => ({ ...prev, [rowKey]: { ...row, evidence: val } }))
                            }
                            placeholder="Evidence / finding"
                            placeholderTextColor="#94A3B8"
                            style={styles.input}
                          />
                          <View style={{ flexDirection: 'row', gap: 6 }}>
                            {(['Approved', 'Hold', 'Rejected'] as const).map(opt => {
                              const active = row.decision === opt;
                              const bg = opt === 'Approved' ? '#15803D' : opt === 'Hold' ? '#B45309' : '#B91C1C';
                              return (
                                <Pressable
                                  key={opt}
                                  onPress={() =>
                                    setForm2Data(prev => ({ ...prev, [rowKey]: { ...row, decision: opt } }))
                                  }
                                  style={{
                                    flex: 1,
                                    paddingVertical: 6,
                                    borderRadius: 6,
                                    alignItems: 'center',
                                    backgroundColor: active ? bg : '#FFFFFF',
                                    borderWidth: 1,
                                    borderColor: active ? bg : '#CBD5E1',
                                  }}>
                                  <AppText variant="caption" color={active ? '#FFFFFF' : THEME.muted} style={{ fontSize: 11, fontWeight: '700' }}>
                                    {opt}
                                  </AppText>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : form2Tab === 'part3' ? (
                <View style={styles.card}>
                  <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                    PART III — TENANT COMMERCIAL SCHEDULE
                  </AppText>
                  {[
                    { key: 'f2p3_address', label: 'Property full address / unit' },
                    { key: 'f2p3_rent', label: 'Monthly rent to SIIPL (₹)' },
                    { key: 'f2p3_deposit', label: 'Refundable tenant security deposit (₹)' },
                    { key: 'f2p3_nonRef', label: 'Non-refundable charges if any (₹)' },
                    { key: 'f2p3_advance', label: 'Advance rent / first payment (₹)' },
                    { key: 'f2p3_dueDate', label: 'Rent due date / account details' },
                    { key: 'f2p3_dates', label: 'Start date / end date' },
                    { key: 'f2p3_lockIn', label: 'Lock-in / notice periods' },
                    { key: 'f2p3_escalation', label: 'Rent escalation / renewal terms' },
                    { key: 'f2p3_late', label: 'Late charges only if lawful and agreed' },
                    { key: 'f2p3_maint', label: 'Maintenance / association / utilities allocation' },
                    { key: 'f2p3_parking', label: 'Parking / amenities / usage restrictions' },
                    { key: 'f2p3_annualPm', label: 'Annual preventive maintenance schedule' },
                    { key: 'f2p3_inspection', label: 'Inspection notice period and access procedure' },
                    { key: 'f2p3_refund', label: 'Deposit refund timeline and permitted deductions' },
                    { key: 'f2p3_headLeaseEnd', label: 'SIIPL head-lease end date / dependencies' },
                  ].map(f => (
                    <View key={f.key} style={{ marginBottom: 10 }}>
                      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                        {f.label}
                      </AppText>
                      <TextInput
                        value={String(form2Data[f.key] ?? '')}
                        onChangeText={val => setForm2Data(prev => ({ ...prev, [f.key]: val }))}
                        placeholder={f.label}
                        placeholderTextColor="#94A3B8"
                        style={styles.input}
                      />
                    </View>
                  ))}

                  {/* Part IV — 16 Sublease & Occupancy Terms */}
                  {(() => {
                    const TERMS = [
                      'Parties, premises and authority',
                      'Subordinate term',
                      'Rent and payments',
                      'Security deposit and advances',
                      'Occupants and use',
                      'Condition, furnishings and fittings',
                      'Care and damage',
                      'Maintenance and annual servicing',
                      'Repair requests and escalation',
                      'Utilities and society rules',
                      'Safety, privacy and KYC',
                      'Inspection and access',
                      'Renewal and rent review',
                      'Default and termination',
                      'Move-out and settlement',
                      'Disputes, notices and annexures',
                    ];
                    const agreedCount = TERMS.filter((_, i) => form2Data[`f2p4_${i}`] === true).length;
                    const allAgreed = agreedCount === TERMS.length;
                    return (
                      <View style={{ marginTop: 8 }}>
                        <Pressable
                          onPress={() => {
                            const next = !allAgreed;
                            const patch: Record<string, boolean> = {};
                            TERMS.forEach((_, i) => { patch[`f2p4_${i}`] = next; });
                            setForm2Data(prev => ({ ...prev, ...patch }));
                          }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: '#FAF5EB',
                            borderWidth: 1,
                            borderColor: THEME.cardBorder,
                            borderRadius: 10,
                            padding: 12,
                            marginBottom: 8,
                          }}>
                          <AppText variant="caption" color={THEME.burgundy} style={{ fontWeight: '800' }}>
                            Agree to all sublease terms ({agreedCount}/16)
                          </AppText>
                          <Icon name={allAgreed ? 'check' : 'chevronDown'} size={16} color={THEME.burgundy} />
                        </Pressable>
                        {TERMS.map((term, i) => {
                          const checked = form2Data[`f2p4_${i}`] === true;
                          return (
                            <Pressable
                              key={term}
                              onPress={() => setForm2Data(prev => ({ ...prev, [`f2p4_${i}`]: !checked }))}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 10,
                                paddingVertical: 8,
                                borderBottomWidth: 1,
                                borderBottomColor: '#F1F5F9',
                              }}>
                              <View
                                style={{
                                  width: 18,
                                  height: 18,
                                  borderRadius: 4,
                                  borderWidth: 1.5,
                                  borderColor: checked ? THEME.burgundy : '#94A3B8',
                                  backgroundColor: checked ? THEME.burgundy : '#FFFFFF',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}>
                                {checked ? <Icon name="check" size={11} color="#FFFFFF" /> : null}
                              </View>
                              <AppText variant="caption" color={THEME.ink} style={{ flex: 1 }}>
                                {String(i + 1).padStart(2, '0')}. {term}
                              </AppText>
                            </Pressable>
                          );
                        })}
                      </View>
                    );
                  })()}

                  {/* Annexure B — 6 Payment & Evidence Cards */}
                  <AppText variant="label" color={THEME.burgundy} style={[styles.sectionTitle, { marginTop: 14 }]}>
                    ANNEXURE B — TENANT PAYMENT &amp; EVIDENCE REGISTER
                  </AppText>
                  {[
                    '1. Security deposit',
                    '2. First rent / advance',
                    '3. Other agreed charges',
                    '4. Photo/video move-in evidence',
                    '5. Signed KYC / verification consent',
                    '6. Agreement stamping / registration',
                  ].map((title, i) => {
                    const k = `f2ab_${i}`;
                    const row = (form2Data[k] as Record<string, string>) ?? {};
                    return (
                      <View
                        key={title}
                        style={{
                          backgroundColor: '#FAF5EB',
                          borderWidth: 1,
                          borderColor: THEME.cardBorder,
                          borderRadius: 10,
                          padding: 12,
                          marginBottom: 8,
                          gap: 8,
                        }}>
                        <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                          {title}
                        </AppText>
                        <TextInput
                          value={row.amountRef ?? ''}
                          onChangeText={val => setForm2Data(prev => ({ ...prev, [k]: { ...row, amountRef: val } }))}
                          placeholder="Amount / file reference"
                          placeholderTextColor="#94A3B8"
                          style={styles.input}
                        />
                        <TextInput
                          value={row.txnId ?? ''}
                          onChangeText={val => setForm2Data(prev => ({ ...prev, [k]: { ...row, txnId: val } }))}
                          placeholder="Date / transaction ID"
                          placeholderTextColor="#94A3B8"
                          style={styles.input}
                        />
                        <TextInput
                          value={row.verifiedBy ?? ''}
                          onChangeText={val => setForm2Data(prev => ({ ...prev, [k]: { ...row, verifiedBy: val } }))}
                          placeholder="Verified by"
                          placeholderTextColor="#94A3B8"
                          style={styles.input}
                        />
                      </View>
                    );
                  })}

                  {/* Annexure C — Joint Tenant Handover Certificate */}
                  <AppText variant="label" color={THEME.burgundy} style={[styles.sectionTitle, { marginTop: 10 }]}>
                    ANNEXURE C — JOINT TENANT HANDOVER CERTIFICATE
                  </AppText>
                  {[
                    { key: 'f2ac_date', label: 'Date of handover', isDate: true },
                    { key: 'f2ac_time', label: 'Time of handover' },
                    { key: 'f2ac_elec', label: 'Electricity meter ID / reading' },
                    { key: 'f2ac_water', label: 'Water meter ID / reading' },
                    { key: 'f2ac_keys', label: 'Keys / access cards / remotes count' },
                    { key: 'f2ac_tested', label: 'Tested functional items and exceptions' },
                    { key: 'f2ac_defects', label: 'Existing defects / photo cross reference' },
                    { key: 'f2ac_contact', label: 'Maintenance request contact and emergency number' },
                    { key: 'f2ac_schedule', label: 'Annual service / inspection schedule acknowledged' },
                    { key: 'f2ac_tenantAck', label: 'Tenant acceptance of inventory and condition' },
                    { key: 'f2ac_pmAck', label: 'Property & Maintenance Manager approval' },
                  ].map(f => (
                    <View key={f.key} style={{ marginBottom: 10 }}>
                      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                        {f.label}
                      </AppText>
                      {f.isDate ? (
                        <Pressable
                          onPress={() =>
                            setDatePickerTarget({
                              label: f.label,
                              onSelect: val => setForm2Data(prev => ({ ...prev, [f.key]: val })),
                            })
                          }
                          style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                          <AppText variant="body" color={form2Data[f.key] ? THEME.ink : '#94A3B8'}>
                            {form2Data[f.key] || 'dd/mm/yyyy'}
                          </AppText>
                          <Icon name="calendar" size={16} color={THEME.muted} />
                        </Pressable>
                      ) : (
                        <TextInput
                          value={String(form2Data[f.key] ?? '')}
                          onChangeText={val => setForm2Data(prev => ({ ...prev, [f.key]: val }))}
                          placeholder={f.label}
                          placeholderTextColor="#94A3B8"
                          style={styles.input}
                        />
                      )}
                    </View>
                  ))}
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  <View style={{ backgroundColor: THEME.burgundy, borderRadius: 14, padding: 16, gap: 4 }}>
                    <AppText variant="caption" color="#F5C2C4" style={{ fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9 }}>
                      SIGN-OFF
                    </AppText>
                    <AppText variant="h3" color="#FFFFFF" style={{ fontWeight: '800' }}>
                      Execution and sign-off
                    </AppText>
                  </View>
                  <View style={styles.card}>
                    {[
                      '1. Tenant / each contracting tenant',
                      '2. For SIIPL – authorised signatory',
                      '3. SIIPL Legal reviewer (approval acknowledgement)',
                      '4. Property & Maintenance Manager (handover verification)',
                    ].map((title, i) => {
                      const k = `f2sig_${i}`;
                      const sig = (form2Data[k] as Record<string, string>) ?? {};
                      return (
                        <View
                          key={title}
                          style={{
                            backgroundColor: '#FAF5EB',
                            borderWidth: 1,
                            borderColor: THEME.cardBorder,
                            borderRadius: 10,
                            padding: 12,
                            marginBottom: 10,
                            gap: 8,
                          }}>
                          <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '800' }}>
                            {title}
                          </AppText>
                          <TextInput
                            value={sig.name ?? ''}
                            onChangeText={val => setForm2Data(prev => ({ ...prev, [k]: { ...sig, name: val } }))}
                            placeholder="Name"
                            placeholderTextColor="#94A3B8"
                            style={styles.input}
                          />
                          <Pressable
                            onPress={() =>
                              setDatePickerTarget({
                                label: `${title} — Date`,
                                onSelect: val => setForm2Data(prev => ({ ...prev, [k]: { ...sig, date: val } })),
                              })
                            }
                            style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                            <AppText variant="body" color={sig.date ? THEME.ink : '#94A3B8'}>
                              {sig.date || 'dd/mm/yyyy'}
                            </AppText>
                            <Icon name="calendar" size={16} color={THEME.muted} />
                          </Pressable>
                          <TextInput
                            value={sig.place ?? ''}
                            onChangeText={val => setForm2Data(prev => ({ ...prev, [k]: { ...sig, place: val } }))}
                            placeholder="Place"
                            placeholderTextColor="#94A3B8"
                            style={styles.input}
                          />
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <Pressable
                              onPress={() => Alert.alert('Upload Signature', `Select signature image for ${title}.`)}
                              style={[styles.outlineBtn, { flex: 1 }]}>
                              <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                                Upload
                              </AppText>
                            </Pressable>
                            <Pressable
                              onPress={() => Alert.alert('Sign', `Electronic signature pad for ${title}.`)}
                              style={[styles.burgundyBtn, { flex: 1 }]}>
                              <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>
                                Sign
                              </AppText>
                            </Pressable>
                          </View>
                        </View>
                      );
                    })}
                    <TextInput
                      value={String(form2Data.f2witness1 ?? '')}
                      onChangeText={val => setForm2Data(prev => ({ ...prev, f2witness1: val }))}
                      placeholder="Witness 1 (Name / address / signature)"
                      placeholderTextColor="#94A3B8"
                      style={[styles.input, { marginBottom: 10 }]}
                    />
                    <TextInput
                      value={String(form2Data.f2witness2 ?? '')}
                      onChangeText={val => setForm2Data(prev => ({ ...prev, f2witness2: val }))}
                      placeholder="Witness 2 (Name / address / signature)"
                      placeholderTextColor="#94A3B8"
                      style={styles.input}
                    />
                  </View>
                </View>
              )}
            </View>
          ) : activeForm === 'FORM3' ? (
            <View style={{ gap: 12 }}>
              {/* Header Card */}
              <View style={styles.card}>
                <AppText variant="h3" color={THEME.ink} style={{ fontWeight: '800' }}>
                  Property &amp; Maintenance Operations
                </AppText>
                <AppText variant="caption" color={THEME.muted} style={{ marginTop: 2 }}>
                  Head-Lease Acquisition, Mandatory Clearance Gates, Tenant Handover, Financial Ledgers &amp; Exit Settlement.
                </AppText>
              </View>

              {/* 4 Horizontal Stage Cards */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.subTabScroll}
                contentContainerStyle={{ alignItems: 'center', gap: 8, paddingVertical: 2 }}>
                {([
                  { stage: 1 as const, label: 'STAGE 1', title: 'Owner Acquisition & Gates' },
                  { stage: 2 as const, label: 'STAGE 2', title: 'Tenant Handover & Gates' },
                  { stage: 3 as const, label: 'STAGE 3', title: 'Ongoing Finance & Ops' },
                  { stage: 4 as const, label: 'STAGE 4', title: 'Renewal, Exit & Closure' },
                ]).map(s => {
                  const active = form3Stage === s.stage;
                  return (
                    <Pressable
                      key={s.stage}
                      onPress={() => setForm3Stage(s.stage)}
                      style={[
                        styles.subTab,
                        active && styles.subTabActive,
                        { paddingVertical: 10, paddingHorizontal: 14, alignItems: 'flex-start' },
                      ]}>
                      <AppText variant="caption" color={active ? '#FDE68A' : THEME.burgundy} style={{ fontSize: 10, fontWeight: '800' }}>
                        {s.label}
                      </AppText>
                      <AppText variant="caption" numberOfLines={1} color={active ? '#FFFFFF' : THEME.ink} style={{ fontWeight: '700' }}>
                        {s.title}
                      </AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Property Selector & Reviewer Meta */}
              <View style={styles.card}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  PROPERTY &amp; REVIEWER DETAILS
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <Pressable
                    onPress={() => setPropertyMenuOpen(true)}
                    style={[styles.input, { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                    <AppText variant="body" numberOfLines={1} color={selectedPropertyId ? THEME.ink : '#94A3B8'} style={{ flex: 1, marginRight: 8 }}>
                      {(() => {
                        if (!selectedPropertyId) return 'Select a property';
                        const p = properties.find(x => String(x.id ?? x.propertyId) === String(selectedPropertyId));
                        const title = p?.title || p?.propertyTitle || p?.propertyName || p?.name || `Property ${selectedPropertyId}`;
                        const city = p?.city || p?.locality || '';
                        return `${selectedPropertyId} - ${title}${city ? ` (${city})` : ''}`;
                      })()}
                    </AppText>
                    <Icon name="chevronDown" size={16} color={THEME.muted} />
                  </Pressable>
                  <View
                    style={{
                      backgroundColor: '#FDF2F4',
                      borderWidth: 1,
                      borderColor: '#F3D0D7',
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 10,
                    }}>
                    <AppText variant="caption" color={THEME.burgundy} style={{ fontWeight: '700', fontSize: 11 }}>
                      {properties.length} Properties
                    </AppText>
                  </View>
                </View>
                <TextInput
                  value={String(form3Data.reviewerName ?? '')}
                  onChangeText={val => setForm3Data(prev => ({ ...prev, reviewerName: val }))}
                  placeholder="Reviewer Name *"
                  placeholderTextColor="#94A3B8"
                  style={[styles.input, { marginBottom: 10 }]}
                />
                <Pressable
                  onPress={() =>
                    setDatePickerTarget({
                      label: 'Review Date *',
                      onSelect: val => setForm3Data(prev => ({ ...prev, reviewDate: val })),
                    })
                  }
                  style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                  <AppText variant="body" color={form3Data.reviewDate ? THEME.ink : '#94A3B8'}>
                    {form3Data.reviewDate || 'dd/mm/yyyy'}
                  </AppText>
                  <Icon name="calendar" size={16} color={THEME.muted} />
                </Pressable>
              </View>

              {/* Stage Checklist Items */}
              <View style={styles.card}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  {form3Stage === 1
                    ? 'STAGE 1 — OWNER ACQUISITION & GATES'
                    : form3Stage === 2
                      ? 'STAGE 2 — TENANT HANDOVER & GATES'
                      : form3Stage === 3
                        ? 'STAGE 3 — ONGOING FINANCE & OPS'
                        : 'STAGE 4 — RENEWAL, EXIT & CLOSURE'}
                </AppText>
                {form3Stage === 1 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={[styles.subTabScroll, { marginBottom: 10, backgroundColor: 'transparent' }]}
                    contentContainerStyle={{ alignItems: 'center', gap: 6, paddingVertical: 2 }}>
                    {([
                      { key: 'legal', label: '1. Legal & Authority Docs' },
                      { key: 'inventory', label: '2. Inventory, Photos & Condition' },
                      { key: 'terms', label: '3. Term Sheet & Handover' },
                      { key: 'gates', label: '4. Mandatory Approval Gates' },
                      { key: 'agreements', label: '5. Owner Agreements & Payouts' },
                    ] as const).map(st => {
                      const active = form3SubTab === st.key;
                      return (
                        <Pressable
                          key={st.key}
                          onPress={() => setForm3SubTab(st.key)}
                          style={[styles.subTab, active && styles.subTabActive]}>
                          <AppText
                            variant="caption"
                            numberOfLines={1}
                            color={active ? '#FFFFFF' : THEME.muted}
                            style={{ fontWeight: '700', fontSize: 11 }}>
                            {st.label}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}
                {(() => {
                  const items =
                    form3Stage === 1
                      ? CHECKLIST_A_ITEMS.filter(it => it.tab === form3SubTab).map(it => ({
                        id: it.no,
                        title: it.title,
                      }))
                      : CHECKLIST_B_ITEMS.filter(it => it.stage === form3Stage).map(it => ({
                        id: it.no,
                        title: it.title,
                      }));
                  return items.map(item => {
                    const key = `f3_item_${item.id}`;
                    const row = (form3Data[key] as Record<string, string>) ?? {};
                    return (
                      <View
                        key={item.id}
                        style={{
                          backgroundColor: '#FAF5EB',
                          borderWidth: 1,
                          borderColor: THEME.cardBorder,
                          borderRadius: 10,
                          padding: 12,
                          marginBottom: 10,
                          gap: 8,
                        }}>
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 4 }}>
                            <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', flexShrink: 1 }}>
                              {item.title}
                              <AppText color="#DC2626"> *</AppText>
                            </AppText>
                            <Pressable
                              onPress={() =>
                                Alert.alert(
                                  item.title,
                                  FORM3_DOC_REQUIRED.has(item.id)
                                    ? 'Mandatory document upload (PDF/Images, max 10 MB) required before marking Pass.'
                                    : 'Optional document upload. Add remarks (5–500 chars) if applicable.',
                                )
                              }
                              style={{ paddingHorizontal: 2, paddingTop: 1 }}>
                              <AppText variant="caption" color={THEME.muted} style={{ fontSize: 10, fontWeight: '700' }}>
                                ⓘ
                              </AppText>
                            </Pressable>
                          </View>
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor:
                                (row.status ?? 'Pending') === 'Pass'
                                  ? '#DCFCE7'
                                  : (row.status ?? 'Pending') === 'Fail'
                                    ? '#FEE2E2'
                                    : '#FEF3C7',
                              borderWidth: 1,
                              borderColor:
                                (row.status ?? 'Pending') === 'Pass'
                                  ? '#86EFAC'
                                  : (row.status ?? 'Pending') === 'Fail'
                                    ? '#FCA5A5'
                                    : '#FCD34D',
                            }}>
                            <AppText
                              variant="caption"
                              color={
                                (row.status ?? 'Pending') === 'Pass'
                                  ? '#15803D'
                                  : (row.status ?? 'Pending') === 'Fail'
                                    ? '#B91C1C'
                                    : '#B45309'
                              }
                              style={{ fontSize: 10.5, fontWeight: '700' }}>
                              {row.status ?? 'Pending'}
                            </AppText>
                          </View>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          {(['Pending', 'Pass', 'Fail', 'N/A'] as const)
                            .filter(opt => !(opt === 'N/A' && FORM3_NO_NA.has(item.id)))
                            .map(opt => {
                              const active = (row.status ?? 'Pending') === opt;
                              const bg = opt === 'Pass' ? '#15803D' : opt === 'Fail' ? '#B91C1C' : opt === 'Pending' ? '#B45309' : '#475569';
                              return (
                                <Pressable
                                  key={opt}
                                  onPress={() => setForm3Data(prev => ({ ...prev, [key]: { ...row, status: opt } }))}
                                  style={{
                                    flex: 1,
                                    paddingVertical: 6,
                                    borderRadius: 6,
                                    alignItems: 'center',
                                    backgroundColor: active ? bg : '#FFFFFF',
                                    borderWidth: 1,
                                    borderColor: active ? bg : '#CBD5E1',
                                  }}>
                                  <AppText variant="caption" color={active ? '#FFFFFF' : THEME.muted} style={{ fontSize: 10.5, fontWeight: '700' }}>
                                    {opt}
                                  </AppText>
                                </Pressable>
                              );
                            })}
                        </View>
                        <TextInput
                          value={row.remarks ?? ''}
                          onChangeText={val => setForm3Data(prev => ({ ...prev, [key]: { ...row, remarks: val } }))}
                          placeholder="Remarks / Ref"
                          placeholderTextColor="#94A3B8"
                          maxLength={500}
                          style={styles.input}
                        />
                        {(() => {
                          const filesKey = `f3_files_${item.id}`;
                          const attachedFiles = Array.isArray(form3Data[filesKey])
                            ? (form3Data[filesKey] as Array<{ name: string; uri: string; type?: string; size?: number | null }>)
                            : [];
                          return (
                            <View style={{ gap: 8 }}>
                              <Pressable
                                onPress={async () => {
                                  try {
                                    const res = await pick({
                                      type: [types.pdf, types.images],
                                      allowMultiSelection: true,
                                    });
                                    const maxBytes = 10 * 1024 * 1024;
                                    const valid: Array<{ name: string; uri: string; type?: string; size?: number | null }> = [];
                                    for (const f of res) {
                                      if (typeof f.size === 'number' && f.size > maxBytes) {
                                        Alert.alert('File Too Large', `"${f.name || 'File'}" exceeds the 10 MB limit.`);
                                        continue;
                                      }
                                      valid.push({
                                        name: f.name || `doc_${Date.now()}`,
                                        uri: f.uri,
                                        type: f.type || undefined,
                                        size: f.size,
                                      });
                                    }
                                    if (valid.length > 0) {
                                      setForm3Data(prev => ({
                                        ...prev,
                                        [filesKey]: [...attachedFiles, ...valid],
                                      }));
                                    }
                                  } catch (err: any) {
                                    if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) {
                                      return;
                                    }
                                    Alert.alert('Attach Failed', err?.message || 'Could not open file picker.');
                                  }
                                }}
                                style={[
                                  styles.outlineBtn,
                                  {
                                    flexDirection: 'row',
                                    gap: 6,
                                    alignSelf: 'flex-start',
                                    paddingVertical: 7,
                                    paddingHorizontal: 12,
                                  },
                                ]}>
                                <Icon name="fileText" size={13} color={THEME.ink} />
                                <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                                  Attach Docs (PDF/Images)
                                  {FORM3_DOC_REQUIRED.has(item.id) ? (
                                    <AppText color="#DC2626"> *</AppText>
                                  ) : null}
                                </AppText>
                              </Pressable>
                              {attachedFiles.length > 0 ? (
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                  {attachedFiles.map((f, fi) => (
                                    <View
                                      key={`${f.uri}-${fi}`}
                                      style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 6,
                                        backgroundColor: '#FFFFFF',
                                        borderWidth: 1,
                                        borderColor: THEME.cardBorder,
                                        borderRadius: 6,
                                        paddingHorizontal: 8,
                                        paddingVertical: 4,
                                        maxWidth: '100%',
                                      }}>
                                      <AppText
                                        variant="caption"
                                        color={THEME.ink}
                                        numberOfLines={1}
                                        style={{ fontSize: 11, maxWidth: 180 }}>
                                        {f.name}
                                      </AppText>
                                      <Pressable
                                        onPress={() =>
                                          setForm3Data(prev => ({
                                            ...prev,
                                            [filesKey]: attachedFiles.filter((_, idx) => idx !== fi),
                                          }))
                                        }
                                        style={{ paddingHorizontal: 2 }}>
                                        <AppText variant="caption" color="#B91C1C" style={{ fontWeight: '800', fontSize: 13 }}>
                                          ×
                                        </AppText>
                                      </Pressable>
                                    </View>
                                  ))}
                                </View>
                              ) : null}
                            </View>
                          );
                        })()}
                      </View>
                    );
                  });
                })()}
              </View>

              {/* Mandatory Approval Gate Sign-offs */}
              <View style={styles.card}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  MANDATORY APPROVAL GATE SIGN-OFFS
                </AppText>
                {[
                  { key: 'gateLegal', label: 'Legal Clearance *' },
                  { key: 'gateMaint', label: 'Maintenance Clearance *' },
                  { key: 'gateFinal', label: 'Final SIIPL Approval *' },
                ].map(g => (
                  <View key={g.key} style={{ marginBottom: 10 }}>
                    <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                      {g.label}
                    </AppText>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {(['PENDING', 'APPROVED', 'HOLD', 'REJECTED'] as const).map(opt => {
                        const active = (form3Data[g.key] ?? 'PENDING') === opt;
                        return (
                          <Pressable
                            key={opt}
                            onPress={() => setForm3Data(prev => ({ ...prev, [g.key]: opt }))}
                            style={{
                              flex: 1,
                              paddingVertical: 6,
                              borderRadius: 6,
                              alignItems: 'center',
                              backgroundColor: active ? THEME.burgundy : '#FFFFFF',
                              borderWidth: 1,
                              borderColor: active ? THEME.burgundy : '#CBD5E1',
                            }}>
                            <AppText variant="caption" color={active ? '#FFFFFF' : THEME.muted} style={{ fontSize: 10, fontWeight: '700' }}>
                              {opt}
                            </AppText>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>
              {/* Action Bar */}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={() => Alert.alert('Draft Saved', 'Form 3 Stage 1 checklist draft saved.')}
                  style={[styles.outlineBtn, { flex: 1, paddingVertical: 11 }]}>
                  <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                    Save Draft
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => {
                    if (form3Stage === 1) {
                      const order = ['legal', 'inventory', 'terms', 'gates', 'agreements'] as const;
                      const idx = order.indexOf(form3SubTab);
                      if (idx >= 0 && idx < order.length - 1) {
                        setForm3SubTab(order[idx + 1]);
                      } else {
                        setForm3Stage(2);
                      }
                    } else if (form3Stage < 4) {
                      setForm3Stage((form3Stage + 1) as 1 | 2 | 3 | 4);
                    } else {
                      Alert.alert('Saved', 'All Form 3 stages completed.');
                    }
                  }}
                  style={[styles.burgundyBtn, { flex: 1, paddingVertical: 11 }]}>
                  <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>
                    {'Save & Next →'}
                  </AppText>
                </Pressable>
              </View>
              {/* Saved Property Checklist Record Summary Card */}
              <View style={styles.card}>
                <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                  SAVED PROPERTY CHECKLIST RECORD
                </AppText>
                {(() => {
                  if (!selectedPropertyId) {
                    return (
                      <AppText variant="caption" color={THEME.muted}>
                        Select a property to view saved checklist record.
                      </AppText>
                    );
                  }
                  const sel = properties.find(x => String(x.id ?? x.propertyId) === String(selectedPropertyId));
                  const selTitle = sel?.title || sel?.propertyTitle || sel?.propertyName || sel?.name || `Property ${selectedPropertyId}`;
                  const selCity = sel?.city || sel?.locality || '';
                  const aPassed = CHECKLIST_A_ITEMS.filter(
                    it => (form3Data[`f3_item_${it.no}`] as Record<string, string>)?.status === 'Pass',
                  ).length;
                  const bPassed = CHECKLIST_B_ITEMS.filter(
                    it => (form3Data[`f3_item_${it.no}`] as Record<string, string>)?.status === 'Pass',
                  ).length;
                  const totalMediaFiles = Object.entries(form3Data).reduce((sum, [k, v]) => {
                    if (k.startsWith('f3_files_') && Array.isArray(v)) {
                      return sum + v.length;
                    }
                    return sum;
                  }, 0);
                  const approvalStatus = String(form3Data.gateFinal ?? 'Pending');
                  return (
                    <View style={{ gap: 6 }}>
                      <AppText variant="caption" color={THEME.ink}>
                        Property ID: <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>#{selectedPropertyId}</AppText>
                      </AppText>
                      <AppText variant="caption" color={THEME.ink}>
                        Property &amp; City:{' '}
                        <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>
                          {selTitle}{selCity ? ` (${selCity})` : ''}
                        </AppText>
                      </AppText>
                      <AppText variant="caption" color={THEME.ink}>
                        Checklist A (Owner): <AppText variant="caption" color="#15803D" style={{ fontWeight: '800' }}>{aPassed} / 31 Passed</AppText>
                      </AppText>
                      <AppText variant="caption" color={THEME.ink}>
                        Checklist B (Tenant): <AppText variant="caption" color="#15803D" style={{ fontWeight: '800' }}>{bPassed} / 28 Passed</AppText>
                      </AppText>
                      <AppText variant="caption" color={THEME.ink}>
                        Media Files: <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '800' }}>{totalMediaFiles} Files</AppText>
                      </AppText>
                      <AppText variant="caption" color={THEME.ink}>
                        Approval Status: <AppText variant="caption" color={THEME.burgundy} style={{ fontWeight: '800' }}>{approvalStatus}</AppText>
                      </AppText>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                        <Pressable
                          onPress={() => Alert.alert('Download PDF', 'Form 3 Checklist PDF export triggered.')}
                          style={[styles.burgundyBtn, { flex: 1 }]}>
                          <AppText variant="caption" numberOfLines={1} color="#FFFFFF" style={{ fontWeight: '700' }}>
                            Download PDF
                          </AppText>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            Alert.alert(
                              'Saved Record',
                              `#${selectedPropertyId} — ${selTitle}${selCity ? ` (${selCity})` : ''}\nChecklist A: ${aPassed}/31\nChecklist B: ${bPassed}/28\nMedia Files: ${totalMediaFiles} Files\nStatus: ${approvalStatus}`,
                            )
                          }
                          style={[styles.outlineBtn, { flex: 1 }]}>
                          <AppText variant="caption" numberOfLines={1} color={THEME.ink} style={{ fontWeight: '700' }}>
                            View
                          </AppText>
                        </Pressable>
                      </View>
                    </View>
                  );
                })()}
              </View>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {/* Form 4 Header Card */}
              <View style={styles.card}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="h3" color={THEME.ink} style={{ fontWeight: '800' }}>
                      Owner to SIIPL Subletting Agreement
                    </AppText>
                    <AppText variant="caption" color={THEME.muted} style={{ marginTop: 2 }}>
                      Schedules A–G • {form4List.length} subletting agreement record(s)
                    </AppText>
                  </View>
                  <View style={{ backgroundColor: '#FDF2F2', borderWidth: 1, borderColor: '#F5C2C4', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                    <AppText variant="caption" color={THEME.burgundy} style={{ fontSize: 10, fontWeight: '800' }}>
                      Form 004
                    </AppText>
                  </View>
                </View>
              </View>

              {/* 5 Horizontal Tabs (Schedules A–G) */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.subTabScroll}
                contentContainerStyle={{ alignItems: 'center', gap: 8, paddingVertical: 2 }}>
                {([
                  { key: 'A', label: 'Property Information' },
                  { key: 'B', label: 'Commercial Schedule' },
                  { key: 'CD', label: 'Inspection & Documentation' },
                  { key: 'EF', label: 'Maintenance & Subletting' },
                  { key: 'G', label: 'Exit' },
                ] as const).map(tab => {
                  const active = form4Tab === tab.key;
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => setForm4Tab(tab.key)}
                      style={[styles.subTab, active && styles.subTabActive]}>
                      <AppText variant="caption" numberOfLines={1} color={active ? '#FFFFFF' : THEME.muted} style={{ fontWeight: '700' }}>
                        {tab.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {form4Tab === 'A' ? (
                <View style={styles.card}>
                  <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                    SCHEDULE A — PROPERTY IDENTIFICATION
                  </AppText>
                  {[
                    { key: 'f4_propId', label: 'Property ID' },
                    { key: 'f4_propAddress', label: 'Full Property Address', multiline: true },
                    { key: 'f4_cityState', label: 'City / State / PIN' },
                    { key: 'f4_ownerName', label: 'Owner Legal Name' },
                    { key: 'f4_unitArea', label: 'Unit / Floor / Area (sq. ft.)' },
                    { key: 'f4_parking', label: 'Parking & Access Details' },
                  ].map(f => (
                    <View key={f.key} style={{ marginBottom: 10 }}>
                      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                        {f.label}
                      </AppText>
                      <TextInput
                        value={String(form4Data[f.key] ?? '')}
                        onChangeText={val => setForm4Data(prev => ({ ...prev, [f.key]: val }))}
                        placeholder={f.label}
                        placeholderTextColor="#94A3B8"
                        multiline={f.multiline}
                        style={[styles.input, f.multiline && { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 }]}
                      />
                    </View>
                  ))}
                </View>
              ) : form4Tab === 'B' ? (
                <View style={styles.card}>
                  <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                    SCHEDULE B — COMMERCIAL &amp; CONTACT DETAILS
                  </AppText>
                  {[
                    { key: 'f4_rent', label: 'Monthly Rent (₹)' },
                    { key: 'f4_deposit', label: 'Security Deposit (₹)' },
                    { key: 'f4_dueDay', label: 'Payment Due Day (1–31)' },
                    { key: 'f4_term', label: 'Lease Term (Months)' },
                    { key: 'f4_escalation', label: 'Escalation (%)' },
                    { key: 'f4_ownerContact', label: 'Owner Phone / Email' },
                    { key: 'f4_siiplContact', label: 'SIIPL Contact / Notice Email' },
                  ].map(f => (
                    <View key={f.key} style={{ marginBottom: 10 }}>
                      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                        {f.label}
                      </AppText>
                      <TextInput
                        value={String(form4Data[f.key] ?? '')}
                        onChangeText={val => setForm4Data(prev => ({ ...prev, [f.key]: val }))}
                        placeholder={f.label}
                        placeholderTextColor="#94A3B8"
                        style={styles.input}
                      />
                    </View>
                  ))}
                </View>
              ) : form4Tab === 'CD' ? (
                <View style={styles.card}>
                  <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                    SCHEDULE C — INSPECTION (11 CATEGORIES)
                  </AppText>
                  {[
                    'Living Room', 'Bedrooms', 'Kitchen', 'Bathrooms', 'Electrical',
                    'Plumbing', 'AC & Appliances', 'Doors & Windows', 'Safety & Fire',
                    'Parking & Common Area', 'Exterior & Structure',
                  ].map((cat, idx) => (
                    <TextInput
                      key={cat}
                      value={String(form4Data[`f4_c_${idx}`] ?? '')}
                      onChangeText={val => setForm4Data(prev => ({ ...prev, [`f4_c_${idx}`]: val }))}
                      placeholder={`${idx + 1}. ${cat} — condition / remarks`}
                      placeholderTextColor="#94A3B8"
                      style={[styles.input, { marginBottom: 8 }]}
                    />
                  ))}
                  <AppText variant="label" color={THEME.burgundy} style={[styles.sectionTitle, { marginTop: 10 }]}>
                    SCHEDULE D — OWNER DOCUMENT VERIFICATION (19 TYPES)
                  </AppText>
                  {[
                    'Sale Deed', 'Mother Deed', 'EC', 'Khata Extract', 'Khata Certificate',
                    'Property Tax Receipt', 'OC / CC', 'Approved Plan', 'Owner PAN', 'Owner Aadhaar',
                    'Co-owner Consent', 'POA', 'Bank Passbook / Cheque', 'Society NOC',
                    'Electricity Bill', 'Water Bill', 'Gas Connection', 'Insurance Copy', 'Other Docs',
                  ].map((doc, idx) => {
                    const checked = form4Data[`f4_d_${idx}`] === true;
                    return (
                      <Pressable
                        key={doc}
                        onPress={() => setForm4Data(prev => ({ ...prev, [`f4_d_${idx}`]: !checked }))}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
                        <View
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 4,
                            borderWidth: 1.5,
                            borderColor: checked ? THEME.burgundy : '#94A3B8',
                            backgroundColor: checked ? THEME.burgundy : '#FFFFFF',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}>
                          {checked ? <Icon name="check" size={11} color="#FFFFFF" /> : null}
                        </View>
                        <AppText variant="caption" color={THEME.ink} style={{ flex: 1 }}>
                          {idx + 1}. {doc}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              ) : form4Tab === 'EF' ? (
                <View style={styles.card}>
                  <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                    SCHEDULE E — MAINTENANCE &amp; COST ALLOCATION
                  </AppText>
                  {[
                    'Minor Electrical Repairs', 'Minor Plumbing', 'Painting (Exit)', 'Structural Repairs',
                    'Waterproofing', 'AC Servicing', 'Geyser Repairs', 'Appliance Maintenance',
                    'Society Maintenance', 'Property Tax', 'Electricity Bill', 'Water Bill',
                    'Internet / Cable', 'Pest Control', 'Emergency Repairs',
                  ].map((item, idx) => (
                    <TextInput
                      key={item}
                      value={String(form4Data[`f4_e_${idx}`] ?? '')}
                      onChangeText={val => setForm4Data(prev => ({ ...prev, [`f4_e_${idx}`]: val }))}
                      placeholder={`${idx + 1}. ${item} (Owner / SIIPL / Configurable)`}
                      placeholderTextColor="#94A3B8"
                      style={[styles.input, { marginBottom: 8 }]}
                    />
                  ))}
                  <AppText variant="label" color={THEME.burgundy} style={[styles.sectionTitle, { marginTop: 10 }]}>
                    SCHEDULE F — SUBLETTING OPERATING PROTOCOL
                  </AppText>
                  <TextInput
                    value={String(form4Data.f4_f_notes ?? '')}
                    onChangeText={val => setForm4Data(prev => ({ ...prev, f4_f_notes: val }))}
                    placeholder="Subtenant screening, deposit handling, inspection & escalation protocol..."
                    placeholderTextColor="#94A3B8"
                    multiline
                    style={[styles.input, { minHeight: 90, textAlignVertical: 'top', paddingTop: 10 }]}
                  />
                </View>
              ) : (
                <View style={styles.card}>
                  <AppText variant="label" color={THEME.burgundy} style={styles.sectionTitle}>
                    SCHEDULE G — EXIT &amp; HANDOVER
                  </AppText>
                  {[
                    { key: 'f4_g_exitDate', label: 'Planned Exit / Handover Date', isDate: true },
                    { key: 'f4_g_notice', label: 'Notice Period Compliance' },
                    { key: 'f4_g_meters', label: 'Final Electricity / Water Meter Readings' },
                    { key: 'f4_g_keys', label: 'Keys & Access Cards Returned' },
                    { key: 'f4_g_deductions', label: 'Permitted Deposit Deductions / Settlement', multiline: true },
                  ].map(f => (
                    <View key={f.key} style={{ marginBottom: 10 }}>
                      <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700', marginBottom: 4 }}>
                        {f.label}
                      </AppText>
                      {f.isDate ? (
                        <Pressable
                          onPress={() =>
                            setDatePickerTarget({
                              label: f.label,
                              onSelect: val => setForm4Data(prev => ({ ...prev, [f.key]: val })),
                            })
                          }
                          style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                          <AppText variant="body" color={form4Data[f.key] ? THEME.ink : '#94A3B8'}>
                            {form4Data[f.key] || 'dd/mm/yyyy'}
                          </AppText>
                          <Icon name="calendar" size={16} color={THEME.muted} />
                        </Pressable>
                      ) : (
                        <TextInput
                          value={String(form4Data[f.key] ?? '')}
                          onChangeText={val => setForm4Data(prev => ({ ...prev, [f.key]: val }))}
                          placeholder={f.label}
                          placeholderTextColor="#94A3B8"
                          multiline={f.multiline}
                          style={[styles.input, f.multiline && { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 }]}
                        />
                      )}
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {/* Sticky Bottom Action Bar */}
        {activeForm === 'FORM3' ? null : (
          <View style={[styles.stickyFooter, { paddingBottom: insets.bottom + 10 }]}>
            {activeForm === 'FORM1' && isAdmin && !isAgent ? (
              <AppText variant="caption" color={THEME.muted} style={{ flex: 1, textAlign: 'center', fontWeight: '700' }}>
                Admin: view-only access. Only Real Estate Agent can save or submit Form 1.
              </AppText>
            ) : (
              <>
                <Pressable onPress={handleSaveDraft} disabled={saving} style={styles.outlineBtn}>
                  <AppText variant="caption" color={THEME.burgundy} style={{ fontWeight: '700' }}>
                    {saving ? 'Saving…' : 'Save Draft'}
                  </AppText>
                </Pressable>
                <Pressable onPress={handleSubmit} disabled={saving || isPart1Locked} style={[styles.burgundyBtn, isPart1Locked && { opacity: 0.5 }]}>
                  <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>
                    Submit
                  </AppText>
                </Pressable>
              </>
            )}
          </View>
        )}

        {/* Form 2 Tenant Application Picker Modal */}
        <Modal
          visible={form2AppPickerOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setForm2AppPickerOpen(false)}>
          <Pressable style={styles.modalBg} onPress={() => setForm2AppPickerOpen(false)}>
            <Pressable
              onPress={e => e.stopPropagation()}
              style={[styles.historySheet, { paddingBottom: insets.bottom + 14 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <AppText variant="h3" color={THEME.ink} style={{ fontWeight: '800' }}>
                  Select a Tenant Application ({filteredForm2Apps.length})
                </AppText>
                <Pressable onPress={() => setForm2AppPickerOpen(false)} style={{ padding: 4 }}>
                  <Icon name="x" size={20} color={THEME.muted} />
                </Pressable>
              </View>
              <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingRight: 8 }]}>
                <TextInput
                  value={String(form2Data.__search ?? '')}
                  onChangeText={val => setForm2Data(prev => ({ ...prev, __search: val }))}
                  placeholder="Search property ID, tenant, location or ref..."
                  placeholderTextColor="#94A3B8"
                  style={{ flex: 1, color: THEME.ink, fontSize: 13 }}
                />
                {form2Data.__search ? (
                  <Pressable onPress={() => setForm2Data(prev => ({ ...prev, __search: '' }))} hitSlop={8}>
                    <Icon name="x" size={14} color={THEME.muted} />
                  </Pressable>
                ) : null}
              </View>
              <ScrollView showsVerticalScrollIndicator={false}>
                {filteredForm2Apps.length === 0 ? (
                  <AppText variant="caption" color={THEME.muted} style={{ paddingVertical: 16, textAlign: 'center' }}>
                    No matching applications
                  </AppText>
                ) : (
                  filteredForm2Apps.map((app, i) => {
                    const label = formatForm2AppLabel(app);
                    const active = form2Data.__selectedAppLabel === label;
                    return (
                      <Pressable
                        key={`${app.id ?? app.applicationId ?? i}`}
                        onPress={() => {
                          setForm2Data(prev => ({
                            ...prev,
                            __selectedAppLabel: label,
                            __agreementCode: app.agreementCode ?? app.id ?? '—',
                            __status: String(app.status ?? 'DRAFT').toUpperCase(),
                            applicationPropertyId: String(app.propertyId ?? app.applicationId ?? app.id ?? ''),
                            tenantFullLegalName: String(app.applicantName ?? app.tenantName ?? app.fullName ?? ''),
                            f2sig_0: {
                              ...((prev.f2sig_0 as Record<string, string>) ?? {}),
                              name: String(app.applicantName ?? app.tenantName ?? app.fullName ?? ''),
                            },
                            mobileAndEmail: [app.mobileNumber, app.emailAddress].filter(Boolean).join(' / '),
                            currentPermanentAddress: String(app.address ?? app.location ?? app.city ?? ''),
                          }));
                          setForm2AppPickerOpen(false);
                          const appId = app.applicationId ?? app.id;
                          const propId = app.propertyId;
                          if (appId) {
                            getForm2ById(appId)
                              .then(res => {
                                const rec = res?.data ?? res;
                                const fd = rec?.formData ?? rec;
                                if (fd && typeof fd === 'object') {
                                  setForm2Data(prev => ({
                                    ...prev,
                                    __agreementId: rec?.id ?? prev.__agreementId,
                                    __agreementCode: rec?.agreementCode ?? rec?.id ?? prev.__agreementCode,
                                    __status: String(rec?.status ?? prev.__status ?? 'DRAFT').toUpperCase(),
                                    ...(fd.part1 || {}),
                                    ...(fd.part3 || {}),
                                  }));
                                }
                              })
                              .catch(() => { });
                          }
                          if (propId) {
                            getPropertyById(propId)
                              .then(res => {
                                const p = res?.data ?? res;
                                if (p && typeof p === 'object') {
                                  setForm2Data(prev => ({
                                    ...prev,
                                    currentPermanentAddress: prev.currentPermanentAddress || String(p.address ?? p.location ?? p.city ?? ''),
                                    f2p3_address: prev.f2p3_address || String(p.address ?? p.location ?? p.city ?? ''),
                                    f2p3_rent: prev.f2p3_rent || String(p.monthlyRent ?? p.rent ?? ''),
                                    f2p3_deposit: prev.f2p3_deposit || String(p.securityDeposit ?? p.depositAmount ?? ''),
                                  }));
                                }
                              })
                              .catch(() => { });
                          }
                        }}
                        style={[
                          styles.dropdownItem,
                          { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13 },
                          active && { backgroundColor: '#FDF2F2' },
                        ]}>
                        <AppText
                          variant="body"
                          color={active ? THEME.burgundy : THEME.ink}
                          style={{ flex: 1, fontWeight: active ? '700' : '500', fontSize: 13.5 }}>
                          {label}
                        </AppText>
                        {active ? <Icon name="check" size={16} color={THEME.burgundy} /> : null}
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        {/* Property Picker Bottom Sheet Modal */}
        <Modal
          visible={propertyMenuOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setPropertyMenuOpen(false)}>
          <Pressable style={styles.modalBg} onPress={() => setPropertyMenuOpen(false)}>
            <Pressable
              onPress={e => e.stopPropagation()}
              style={[styles.historySheet, { paddingBottom: insets.bottom + 14 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <AppText variant="h3" color={THEME.ink} style={{ fontWeight: '800' }}>
                  Select a property
                </AppText>
                <Pressable onPress={() => setPropertyMenuOpen(false)} style={{ padding: 4 }}>
                  <Icon name="x" size={20} color={THEME.muted} />
                </Pressable>
              </View>
              <ScrollView showsVerticalScrollIndicator={false}>
                {properties.length === 0 ? (
                  <AppText variant="caption" color={THEME.muted} style={{ paddingVertical: 16, textAlign: 'center' }}>
                    No properties found.
                  </AppText>
                ) : (
                  properties.map(prop => {
                    const pid = String(prop.id ?? prop.propertyId ?? '');
                    const active = selectedPropertyId === pid;
                    return (
                      <Pressable
                        key={pid}
                        onPress={() => {
                          setSelectedPropertyId(pid);
                          setPropertyMenuOpen(false);
                          if (activeForm === 'FORM1') {
                            if (form1Tab === 'part-1') {
                              (async () => {
                                try {
                                  const parseFormData = (record: any): Record<string, any> => {
                                    let data =
                                      record?.formData ??
                                      record?.form_data ??
                                      record?.formDataJson ??
                                      record?.form_data_json ??
                                      record?.formDetails ??
                                      record?.form_details ??
                                      {};
                                    if (typeof data === 'string') {
                                      try {
                                        data = JSON.parse(data);
                                      } catch {
                                        data = {};
                                      }
                                    }
                                    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
                                  };
                                  const getPropertyId = (record: any): string | null => {
                                    if (!record || typeof record !== 'object') return null;
                                    const direct =
                                      record.propertyId ??
                                      record.property_id ??
                                      record.propertyID ??
                                      record.property?.id ??
                                      record.property?.propertyId ??
                                      record.property?.property_id ??
                                      null;
                                    if (direct !== null && direct !== undefined) return String(direct);
                                    const fd = parseFormData(record);
                                    const nested = fd.property_id ?? fd.propertyId ?? fd.propertyID ?? fd.property?.id ?? null;
                                    return nested !== null && nested !== undefined ? String(nested) : null;
                                  };
                                  const res = await listPropertyOwnerInfo();
                                  console.log('[Form1 P1] selectedPropertyId:', pid);
                                  console.log('[Form1 P1] raw list response:', res);
                                  const list = Array.isArray(res)
                                    ? res
                                    : res?.records ?? res?.content ?? res?.data ?? res?.result ?? res?.items ?? res?.list ?? [];
                                  const arr = Array.isArray(list) ? list : [];
                                  const match = arr.find((r: any) => getPropertyId(r) === String(pid));
                                  if (match) {
                                    let full = match;
                                    if (match.id) {
                                      try {
                                        const detail = await getPropertyOwnerInfo(match.id);
                                        if (detail && typeof detail === 'object') {
                                          full = (detail as any)?.data ?? detail;
                                        }
                                      } catch (detailErr: any) {
                                        console.log('[Form1 P1] detail fetch error:', detailErr?.response?.status, detailErr?.message);
                                      }
                                    }
                                    const fd = parseFormData(full);
                                    const merged = { ...full, ...fd };
                                    console.log('[Form1 P1] matched record id:', full.id, 'formData keys:', Object.keys(fd));
                                    setRecordId(full.id ? String(full.id) : null);
                                    setStatus(String(full.workflowStatus ?? full.workflow_status ?? full.status ?? 'DRAFT'));
                                    setP1(prev => {
                                      const next: Record<string, string> = { ...prev };
                                      for (const k of Object.keys(prev)) {
                                        const snake = P1_SNAKE_MAP[k];
                                        const val = (snake ? merged[snake] : undefined) ?? merged[k];
                                        next[k] = val !== undefined && val !== null ? String(val) : '';
                                      }
                                      return next;
                                    });
                                  } else {
                                    console.log('[Form1 P1] no matching record for propertyId:', pid, 'total records:', arr.length);
                                    setRecordId(null);
                                    setStatus('DRAFT');
                                    setP1(prev => Object.fromEntries(Object.keys(prev).map(k => [k, ''])));
                                  }
                                } catch (err: any) {
                                  const code = err?.response?.status;
                                  const msg = err?.response?.data?.message || err?.message || String(err);
                                  console.log('[Form1 P1] list fetch error:', code, msg);
                                  Alert.alert('Load Failed', `Failed to load property #${pid} (${code || 'error'}): ${msg}`);
                                  setRecordId(null);
                                  setStatus('DRAFT');
                                  setP1(prev => Object.fromEntries(Object.keys(prev).map(k => [k, ''])));
                                }
                              })();
                            } else {
                              loadTabData(form1Tab, pid);
                            }
                          }
                        }}
                        style={[
                          styles.dropdownItem,
                          { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13 },
                          active && { backgroundColor: '#FDF2F2' },
                        ]}>
                        <AppText
                          variant="body"
                          color={active ? THEME.burgundy : THEME.ink}
                          style={{ flex: 1, fontWeight: active ? '700' : '500', fontSize: 13.5 }}>
                          {formatPropertyOption(prop)}
                        </AppText>
                        {active ? <Icon name="check" size={16} color={THEME.burgundy} /> : null}
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        {/* Shared Calendar Date Picker Modal */}
        <Modal
          visible={datePickerTarget !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setDatePickerTarget(null)}>
          <Pressable style={styles.modalBg} onPress={() => setDatePickerTarget(null)}>
            <Pressable
              onPress={e => e.stopPropagation()}
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: 16,
                padding: 16,
                width: '100%',
                maxWidth: 340,
                alignSelf: 'center',
              }}>
              {(() => {
                const year = calendarMonth.getFullYear();
                const month = calendarMonth.getMonth();
                const firstDay = new Date(year, month, 1).getDay();
                const daysInMonth = new Date(year, month + 1, 0).getDate();
                const monthLabel = calendarMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' });
                const cells: Array<number | null> = [];
                for (let i = 0; i < firstDay; i += 1) cells.push(null);
                for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
                return (
                  <>
                    <AppText variant="caption" color={THEME.burgundy} style={{ fontWeight: '800', marginBottom: 6 }}>
                      {datePickerTarget?.label}
                    </AppText>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                      <Pressable onPress={() => setCalendarMonth(new Date(year, month - 1, 1))} style={{ padding: 6 }}>
                        <Icon name="chevronLeft" size={18} color={THEME.ink} />
                      </Pressable>
                      <AppText variant="label" color={THEME.ink} style={{ fontWeight: '700' }}>
                        {monthLabel}
                      </AppText>
                      <Pressable onPress={() => setCalendarMonth(new Date(year, month + 1, 1))} style={{ padding: 6 }}>
                        <Icon name="chevronRight" size={18} color={THEME.ink} />
                      </Pressable>
                    </View>
                    <View style={{ flexDirection: 'row', marginBottom: 6 }}>
                      {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(w => (
                        <AppText key={w} variant="caption" color={THEME.muted} align="center" style={{ flex: 1, fontWeight: '700' }}>
                          {w}
                        </AppText>
                      ))}
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                      {cells.map((day, idx) => {
                        if (day === null) {
                          return <View key={`e-${idx}`} style={{ width: '14.28%', height: 38 }} />;
                        }
                        const dd = String(day).padStart(2, '0');
                        const mm = String(month + 1).padStart(2, '0');
                        const formatted = `${dd}/${mm}/${year}`;
                        return (
                          <Pressable
                            key={formatted}
                            onPress={() => {
                              datePickerTarget?.onSelect(formatted);
                              setDatePickerTarget(null);
                            }}
                            style={{
                              width: '14.28%',
                              height: 38,
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderRadius: 19,
                            }}>
                            <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '600' }}>
                              {day}
                            </AppText>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
                      <Pressable
                        onPress={() => {
                          datePickerTarget?.onSelect('');
                          setDatePickerTarget(null);
                        }}
                        style={styles.outlineBtn}>
                        <AppText variant="caption" color={THEME.ink} style={{ fontWeight: '700' }}>Clear</AppText>
                      </Pressable>
                      <Pressable onPress={() => setDatePickerTarget(null)} style={styles.burgundyBtn}>
                        <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>Close</AppText>
                      </Pressable>
                    </View>
                  </>
                );
              })()}
            </Pressable>
          </Pressable>
        </Modal>

        {/* Tooltip Modal */}
        <Modal visible={tooltip !== null} transparent animationType="fade" onRequestClose={() => setTooltip(null)}>
          <Pressable style={styles.modalBg} onPress={() => setTooltip(null)}>
            <View style={styles.tooltipCard}>
              <AppText variant="label" color={THEME.burgundy} style={{ fontWeight: '800' }}>
                {tooltip?.title}
              </AppText>
              <AppText variant="caption" color={THEME.ink} style={{ marginTop: 6 }}>
                {tooltip?.text}
              </AppText>
            </View>
          </Pressable>
        </Modal>

        {/* History Modal */}
        <Modal visible={historyOpen} transparent animationType="slide" onRequestClose={() => setHistoryOpen(false)}>
          <View style={styles.modalBg}>
            <View style={[styles.historySheet, { paddingBottom: insets.bottom + 14 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <AppText variant="h3" color={THEME.ink} style={{ fontWeight: '800' }}>
                  Audit History
                </AppText>
                <Pressable onPress={() => setHistoryOpen(false)}>
                  <Icon name="x" size={20} color={THEME.muted} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={{ gap: 8 }}>
                {historyItems.length === 0 ? (
                  <AppText variant="caption" color={THEME.muted}>No audit history recorded yet.</AppText>
                ) : (
                  historyItems.map((h, i) => (
                    <View key={i} style={styles.listRow}>
                      <AppText variant="label" color={THEME.ink}>{h.action ?? h.status ?? 'Updated'}</AppText>
                      <AppText variant="caption" color={THEME.muted}>{h.remarks ?? h.createdAt ?? ''}</AppText>
                    </View>
                  ))
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: THEME.creamBg },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: '#FFFFFF',
      paddingHorizontal: 14,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: THEME.cardBorder,
    },
    statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
    switcherScroll: { flexGrow: 0, flexShrink: 0, backgroundColor: THEME.creamBg },
    subTabScroll: { flexGrow: 0, flexShrink: 0, backgroundColor: THEME.creamBg },
    pillTab: {
      minHeight: 38,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: THEME.cardBorder,
      justifyContent: 'center',
      alignItems: 'center',
    },
    pillTabActive: { backgroundColor: THEME.burgundy, borderColor: THEME.burgundy },
    subTab: {
      minHeight: 36,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: '#CBD5E1',
      justifyContent: 'center',
      alignItems: 'center',
    },
    subTabActive: { backgroundColor: THEME.burgundy, borderColor: THEME.burgundy },
    auditBanner: {
      backgroundColor: THEME.bannerBg,
      borderWidth: 1,
      borderColor: THEME.cardBorder,
      borderRadius: 12,
      padding: 12,
      marginBottom: 12,
      gap: 10,
    },
    card: {
      backgroundColor: THEME.cardBg,
      borderWidth: 1,
      borderColor: THEME.cardBorder,
      borderRadius: 14,
      padding: 14,
      gap: 16,
    },
    section: { gap: 4 },
    sectionTitle: {
      fontWeight: '800',
      fontSize: 12.5,
      letterSpacing: 0.4,
      borderBottomWidth: 1.5,
      borderBottomColor: THEME.burgundy,
      paddingBottom: 6,
      marginBottom: 10,
    },
    input: {
      backgroundColor: THEME.inputBg,
      borderWidth: 1,
      borderColor: THEME.inputBorder,
      borderRadius: 8,
      paddingHorizontal: 12,
      height: 44,
      color: THEME.ink,
      fontSize: 13.5,
    },
    dropdownList: {
      marginTop: 4,
      borderWidth: 1,
      borderColor: THEME.inputBorder,
      borderRadius: 8,
      backgroundColor: '#FFFFFF',
      maxHeight: 200,
      overflow: 'hidden',
    },
    dropdownItem: {
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: '#F1F5F9',
    },
    listRow: {
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: '#F1F5F9',
    },
    burgundyBtn: {
      backgroundColor: THEME.burgundy,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    outlineBtn: {
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: THEME.cardBorder,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stickyFooter: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      backgroundColor: '#FFFFFF',
      paddingHorizontal: 16,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: THEME.cardBorder,
    },
    modalBg: {
      flex: 1,
      backgroundColor: 'rgba(15,23,42,0.45)',
      justifyContent: 'center',
      padding: 20,
    },
    tooltipCard: {
      backgroundColor: '#FFFFFF',
      borderRadius: 12,
      padding: 16,
    },
    historySheet: {
      backgroundColor: '#FFFFFF',
      borderRadius: 16,
      padding: 16,
      maxHeight: '75%',
    },
  });

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { sessionStore } from '../api/auth';
import {
  createEnquiry,
  createProjectEnquiry,
  resolveValidPropertyType,
  USER_ENQUIRY_PROPERTY_TYPES,
} from '../api/enquiries';
import { AppText, Button, Card, Icon, Screen, TextField } from '../components';
import { useSubmit } from '../hooks/useSubmit';
import { colors, radius, shadow, spacing } from '../theme';
import type { EnquiryPayload } from '../types/api';
import type { RootStackParamList } from '../types/navigation';
import { telUrl } from '../utils/links';
import { FieldErrors, validateEnquiry } from '../utils/validation';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'Enquiry'>;

const SIIPL_SUPPORT_PHONE = '+918660743112';
const TOPIC_PRESETS = [
  'Leasing Questions',
  'Construction & Architecture',
  'Plot / Land Purchase',
  'Interior & Renovation',
  'General Enquiry',
];

const PROPERTY_TYPE_OPTIONS = [
  'Apartment',
  'Independent House',
  'Villa',
  'Studio',
  'Other',
] as const;

const BEDROOM_OPTIONS = ['1 BHK', '2 BHK', '3 BHK', '4+ BHK', 'NO_PREFERENCE'] as const;
const PREFERRED_FOR_OPTIONS = ['BOYS', 'GIRLS', 'FAMILIES'] as const;
const CONTACT_METHOD_OPTIONS = ['PHONE', 'EMAIL', 'BOTH'] as const;

export function EnquiryScreen() {
  const nav = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const route = useRoute<Route>();
  const hasSubmittedRef = useRef(false);
  const [customPropertyType, setCustomPropertyType] = useState('');

  const getInitialForm = useCallback(
    (params?: RootStackParamList['Enquiry']) => {
      const rawCategory = params?.propertyType || params?.propertyTitle || '';
      const matchedPropType = rawCategory
        ? resolveValidPropertyType(rawCategory)
        : 'Apartment';

      const user = sessionStore.getUser();
      const budgetStr = params?.price ? String(params.price) : '';
      const termStr = (params?.listingType || '').toUpperCase() === 'LEASE' ? 'lease' : 'rental';

      const defaultMessage = params?.propertyTitle
        ? `Hi, I am interested in ${params.propertyTitle}${params.propertyId ? ` (ID: ${params.propertyId})` : ''}${params.location ? ` in ${params.location}` : ''}${params.price ? ` for ₹${params.price.toLocaleString('en-IN')}` : ''}. Please share availability and ${termStr} details.`
        : '';

      return {
        name: user?.name && !user.name.startsWith('+') && !/^\d+$/.test(user.name) ? user.name : '',
        phone: user?.phone ? user.phone.replace(/\D/g, '').slice(-10) : '',
        email: user?.email || '',
        city: params?.location || '',
        propertyType: matchedPropType,
        monthlyBudget: budgetStr,
        moveInDate: '',
        bedroomPreference: '' as '' | typeof BEDROOM_OPTIONS[number],
        numberOfOccupants: '1',
        preferredFor: '' as '' | typeof PREFERRED_FOR_OPTIONS[number],
        preferredContactMethod: 'PHONE' as '' | typeof CONTACT_METHOD_OPTIONS[number],
        topic: params?.propertyTitle ? 'Rental & Leasing Questions' : TOPIC_PRESETS[0],
        message: defaultMessage,
      };
    },
    [],
  );

  const [form, setForm] = useState(() => getInitialForm(route.params));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submittedRefId, setSubmittedRefId] = useState<string | null>(null);

  // Sync form when navigated to with new property route params
  useEffect(() => {
    if (route.params) {
      setForm(getInitialForm(route.params));
      setErrors({});
    }
  }, [route.params, getInitialForm]);

  const { status, errorMessage, submit, reset, submitting } = useSubmit(
    async (payload: EnquiryPayload) => {
      const currentParams = route.params;
      if (currentParams?.projectId !== undefined) {
        return createProjectEnquiry({
          projectId: currentParams.projectId,
          customerName: payload.name,
          email: payload.email,
          mobileNumber: payload.phone,
          message: payload.message,
          location: payload.location,
        });
      }
      const res = await createEnquiry(payload);
      if (res && typeof res.enquiryReference === 'string' && res.enquiryReference.trim()) {
        setSubmittedRefId(res.enquiryReference.trim());
      } else {
        setSubmittedRefId(null);
      }
      return res;
    },
  );

  // Clear form and reset submission state when screen gains focus or is reopened
  useFocusEffect(
    useCallback(() => {
      if (hasSubmittedRef.current) {
        hasSubmittedRef.current = false;
        reset();
        setForm(getInitialForm(route.params));
        setCustomPropertyType('');
        setErrors({});
      }
    }, [getInitialForm, reset, route.params]),
  );

  // Clear form immediately when navigating away after submission
  useEffect(() => {
    const unsubscribe = nav.addListener('blur', () => {
      if (hasSubmittedRef.current || status === 'success') {
        hasSubmittedRef.current = false;
        reset();
        setForm(getInitialForm());
        setErrors({});
      }
    });
    return unsubscribe;
  }, [getInitialForm, nav, reset, status]);

  const handleSubmit = async () => {
    const resolvedPropertyType =
      (form.propertyType as string) === 'Other' ? customPropertyType.trim() : form.propertyType.trim();
    const errs = validateEnquiry({
      name: form.name,
      phone: form.phone,
      email: form.email,
      city: form.city,
      propertyType: resolvedPropertyType,
      monthlyBudget: form.monthlyBudget,
      moveInDate: form.moveInDate,
      message: form.message,
    });
    if ((form.propertyType as string) === 'Other' && !customPropertyType.trim()) {
      errs.propertyType = 'Please enter your property type.';
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const budgetDigits = form.monthlyBudget.replace(/\D/g, '');
    const budgetNum = budgetDigits ? Number(budgetDigits) : undefined;

    const isRentOrLeaseRequirement =
      Boolean(route.params?.listingType) ||
      Boolean(route.params?.propertyId) ||
      form.topic === 'Leasing Questions';

    const occupantsDigits = form.numberOfOccupants.replace(/\D/g, '');
    const occupantsNum = occupantsDigits ? Number(occupantsDigits) : undefined;

    const payload: EnquiryPayload = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      location: form.city.trim(),
      preferredCity: form.city.trim(),
      propertyType: resolvedPropertyType || 'Apartment',
      monthlyBudget: budgetNum,
      preferredMoveInDate: form.moveInDate.trim() || undefined,
      bedroomPreference: form.bedroomPreference || undefined,
      numberOfOccupants: occupantsNum,
      preferredFor: form.preferredFor || undefined,
      preferredContactMethod: form.preferredContactMethod || undefined,
      propertyId: route.params?.propertyId,
      enquiryType: isRentOrLeaseRequirement
        ? route.params?.listingType || 'RENT'
        : 'GENERAL',
      lookingFor: isRentOrLeaseRequirement
        ? route.params?.listingType || 'RENT'
        : undefined,
      message: [
        `[Topic: ${form.topic}]`,
        `City / Location: ${form.city.trim()}`,
        `Property Type: ${resolvedPropertyType}`,
        budgetNum ? `Monthly Budget: ₹${budgetNum.toLocaleString('en-IN')}` : '',
        `Preferred Move-in Date: ${form.moveInDate.trim()}`,
        '',
        form.message.trim(),
      ].filter(Boolean).join('\n'),
    };

    await submit(payload);
    hasSubmittedRef.current = true;
  };

  const handleCallSupport = () => {
    Linking.openURL(telUrl(SIIPL_SUPPORT_PHONE)).catch(() => { });
  };

  if (status === 'success') {
    return (
      <Screen>
        <Card style={styles.successCard}>
          <View style={styles.iconCircleSuccess}>
            <Icon name="check" size={32} color={colors.success} />
          </View>
          <AppText variant="h2" color={colors.primary} align="center">
            Enquiry Received!
          </AppText>
          <AppText color={colors.body} align="center" style={styles.successSub}>
            Thank you for reaching out to InfoNest. Our real estate and engineering team has received your inquiry and will contact you within 24 business hours.
          </AppText>
          <View style={styles.summaryPill}>
            {submittedRefId ? (
              <AppText variant="label" color={colors.primary} style={{ marginBottom: 4, fontWeight: '800' }}>
                Reference: {submittedRefId}
              </AppText>
            ) : null}
            <AppText variant="caption" color={colors.muted}>
              Contact: {form.phone} • {form.email}
            </AppText>
            {form.city ? (
              <AppText variant="caption" color={colors.primary} style={{ marginTop: 2, fontWeight: '600' }}>
                {((form.propertyType as string) === 'Other' ? customPropertyType.trim() : form.propertyType) || form.propertyType} in {form.city} • Move-in: {form.moveInDate}
              </AppText>
            ) : null}
          </View>
          <Button
            label="Send Another Message"
            variant="secondary"
            onPress={() => {
              hasSubmittedRef.current = false;
              setSubmittedRefId(null);
              reset();
              setForm(getInitialForm());
              setErrors({});
            }}
          />
          <Button
            label="Back to Home"
            variant="ghost"
            style={{ marginTop: spacing.sm }}
            onPress={() => {
              hasSubmittedRef.current = false;
              setSubmittedRefId(null);
              reset();
              setForm(getInitialForm());
              setErrors({});
              nav.navigate('Tabs', { screen: 'DashboardTab' });
            }}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen scroll={false} padded={false} keyboardAware>
      {/* Fixed Unified Navy Header matching Support & Assistance */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top + spacing.xs, 16) }]}>
        <View style={styles.brandRow}>
          <Pressable
            onPress={() => nav.goBack()}
            hitSlop={8}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Icon name="chevronLeft" size={16} color="#FFFFFF" />
            <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700', fontSize: 13 }}>
              Back
            </AppText>
          </Pressable>
          <View style={styles.brandDot} />
          <AppText variant="caption" color="#F5C2C4" style={styles.brandSubtitle}>
            CUSTOMER DESK
          </AppText>
        </View>
        <AppText variant="h2" color="#FFFFFF" style={styles.headerTitle}>
          Get in Touch
        </AppText>
        <AppText variant="body" color="#CBD5E1" style={styles.headerSubtitle}>
          Need help with properties, building design, or agreements? Send us your enquiry. We are here to help you.
        </AppText>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: spacing.lg,
          paddingBottom: insets.bottom + spacing.xl,
        }}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled={true}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false}>

        {/* Property Context Banner (if navigated from details) */}
        {route.params?.propertyTitle || route.params?.propertyId ? (
          <View style={styles.contextCard}>
            <View style={styles.contextIconCircle}>
              <Icon name="building" size={18} color={colors.primary} />
            </View>
            <View style={styles.contextTextWrap}>
              <AppText variant="caption" color={colors.primary} style={styles.contextTag}>
                INQUIRING ABOUT
              </AppText>
              <AppText variant="label" color={colors.ink} numberOfLines={1}>
                {route.params.propertyTitle || `Property ID: ${route.params.propertyId}`}
              </AppText>
              {route.params.location ? (
                <AppText variant="caption" color={colors.muted} numberOfLines={1}>
                  {route.params.location}
                </AppText>
              ) : null}
              {route.params.price ? (
                <AppText variant="caption" color={colors.primary} style={{ fontWeight: '700', marginTop: 2 }}>
                  ₹{route.params.price.toLocaleString('en-IN')}{route.params.listingType === 'LEASE' ? ' (Lease)' : ' / month'}
                </AppText>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Main Enquiry Form */}
        <Card style={styles.formCard}>
          {errorMessage ? (
            <View style={styles.errorBox}>
              <Icon name="alert" size={18} color={colors.error} />
              <AppText variant="caption" color={colors.error} style={styles.errorText}>
                {errorMessage}
              </AppText>
            </View>
          ) : null}

          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionIconWrap}>
              <Icon name="mail" size={16} color={colors.primary} />
            </View>
            <AppText variant="subheading" color={colors.ink} style={styles.sectionTitle}>
              Your Contact Information
            </AppText>
          </View>

          <TextField
            label="Your Full Name"
            required
            placeholder="e.g. Arun Kumar"
            value={form.name}
            onChangeText={t => {
              setForm(f => ({ ...f, name: t }));
              if (errors.name) setErrors(e => ({ ...e, name: undefined }));
            }}
            error={errors.name}
          />

          <TextField
            label="Mobile Phone Number"
            required
            placeholder="10-digit mobile number"
            keyboardType="phone-pad"
            maxLength={10}
            value={form.phone}
            onChangeText={t => {
              setForm(f => ({ ...f, phone: t.replace(/\D/g, '').slice(0, 10) }));
              if (errors.phone) setErrors(e => ({ ...e, phone: undefined }));
            }}
            error={errors.phone}
          />

          <TextField
            label="Email Address"
            required
            placeholder="e.g. arun@gmail.com"
            keyboardType="email-address"
            autoCapitalize="none"
            value={form.email}
            onChangeText={t => {
              setForm(f => ({ ...f, email: t }));
              if (errors.email) setErrors(e => ({ ...e, email: undefined }));
            }}
            error={errors.email}
          />

          <TextField
            label="City / Preferred Location"
            required
            placeholder="e.g. Bengaluru, Coimbatore, Chennai"
            value={form.city}
            onChangeText={t => {
              setForm(f => ({ ...f, city: t }));
              if (errors.city) setErrors(e => ({ ...e, city: undefined }));
            }}
            error={errors.city}
          />

          {/* Property Type Selection Chips */}
          <AppText variant="label" color={colors.body} style={styles.fieldLabel}>
            Property Type <AppText color={colors.error}>*</AppText>
          </AppText>
          <View style={styles.topicRow}>
            {PROPERTY_TYPE_OPTIONS.map(pt => {
              const active = form.propertyType === pt;
              return (
                <Pressable
                  key={pt}
                  style={[styles.topicChip, active && styles.topicChipActive]}
                  onPress={() => {
                    setForm(f => ({ ...f, propertyType: pt as typeof f.propertyType }));
                    if (errors.propertyType) setErrors(e => ({ ...e, propertyType: undefined }));
                  }}>
                  <AppText variant="caption" color={active ? colors.white : colors.body} style={styles.topicChipText}>
                    {pt}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          {(form.propertyType as string) === 'Other' ? (
            <TextField
              label="Specify Property Type"
              required
              placeholder="e.g. Penthouse, Farmhouse, Duplex"
              value={customPropertyType}
              onChangeText={t => {
                setCustomPropertyType(t);
                if (errors.propertyType) setErrors(e => ({ ...e, propertyType: undefined }));
              }}
              error={errors.propertyType}
            />
          ) : errors.propertyType ? (
            <AppText variant="caption" color={colors.error} style={{ marginTop: -8, marginBottom: spacing.sm }}>
              {errors.propertyType}
            </AppText>
          ) : null}

          <TextField
            label="Monthly Budget (₹)"
            placeholder="Enter budget"
            keyboardType="numeric"
            value={form.monthlyBudget}
            onChangeText={t => {
              const clean = t.replace(/\D/g, '');
              setForm(f => ({ ...f, monthlyBudget: clean }));
              if (errors.monthlyBudget) setErrors(e => ({ ...e, monthlyBudget: undefined }));
            }}
            error={errors.monthlyBudget}
          />

          <TextField
            label="Preferred Move-in Date"
            placeholder="YYYY-MM-DD"
            pickerMode="date"
            value={form.moveInDate}
            onChangeText={t => {
              setForm(f => ({ ...f, moveInDate: t }));
              if (errors.moveInDate) setErrors(e => ({ ...e, moveInDate: undefined }));
            }}
            error={errors.moveInDate}
          />

          {/* Bedroom Preference (Optional) */}
          <AppText variant="label" color={colors.body} style={styles.fieldLabel}>
            Bedroom Preference
          </AppText>
          <View style={styles.topicRow}>
            {BEDROOM_OPTIONS.map(opt => {
              const active = form.bedroomPreference === opt;
              return (
                <Pressable
                  key={opt}
                  style={[styles.topicChip, active && styles.topicChipActive]}
                  onPress={() => setForm(f => ({ ...f, bedroomPreference: active ? '' : opt }))}>
                  <AppText variant="caption" color={active ? colors.white : colors.body} style={styles.topicChipText}>
                    {opt === 'NO_PREFERENCE' ? 'No Preference' : opt}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <TextField
            label="Number of Occupants"
            placeholder="e.g. 2"
            keyboardType="number-pad"
            maxLength={2}
            value={form.numberOfOccupants}
            onChangeText={t => setForm(f => ({ ...f, numberOfOccupants: t.replace(/\D/g, '') }))}
          />

          {/* Preferred For (Optional) */}
          <AppText variant="label" color={colors.body} style={styles.fieldLabel}>
            Preferred For
          </AppText>
          <View style={styles.topicRow}>
            {PREFERRED_FOR_OPTIONS.map(opt => {
              const active = form.preferredFor === opt;
              return (
                <Pressable
                  key={opt}
                  style={[styles.topicChip, active && styles.topicChipActive]}
                  onPress={() => setForm(f => ({ ...f, preferredFor: active ? '' : opt }))}>
                  <AppText variant="caption" color={active ? colors.white : colors.body} style={styles.topicChipText}>
                    {opt.charAt(0) + opt.slice(1).toLowerCase()}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          {/* Preferred Contact Method (Optional) */}
          <AppText variant="label" color={colors.body} style={styles.fieldLabel}>
            Preferred Contact Method
          </AppText>
          <View style={styles.topicRow}>
            {CONTACT_METHOD_OPTIONS.map(opt => {
              const active = form.preferredContactMethod === opt;
              return (
                <Pressable
                  key={opt}
                  style={[styles.topicChip, active && styles.topicChipActive]}
                  onPress={() => setForm(f => ({ ...f, preferredContactMethod: active ? '' : opt }))}>
                  <AppText variant="caption" color={active ? colors.white : colors.body} style={styles.topicChipText}>
                    {opt.charAt(0) + opt.slice(1).toLowerCase()}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          {/* Message */}

          <TextField
            label="Detailed Message or Questions"
            required
            placeholder="Describe your requirements, preferred plot dimensions, or question..."
            multiline
            numberOfLines={4}
            value={form.message}
            onChangeText={t => {
              setForm(f => ({ ...f, message: t }));
              if (errors.message) setErrors(e => ({ ...e, message: undefined }));
            }}
            error={errors.message}
          />

          <Button
            label={submitting ? 'Submitting Message...' : 'Submit Enquiry'}
            loading={submitting}
            disabled={submitting}
            style={styles.submitBtn}
            onPress={handleSubmit}
          />
        </Card>

        {/* Immediate Phone Help Card */}
        <Card style={styles.callCard}>
          <View style={styles.callRow}>
            <View style={styles.callIconWrap}>
              <Icon name="phone" size={18} color={colors.primary} />
            </View>
            <View style={styles.callTextCol}>
              <AppText variant="label" color={colors.ink}>
                Need instant answers?
              </AppText>
              <AppText variant="caption" color={colors.muted}>
                Reach our customer desk directly during business hours.
              </AppText>
            </View>
            <Pressable
              style={styles.callNowBtn}
              onPress={handleCallSupport}
              accessibilityRole="button"
              accessibilityLabel="Call support phone directly">
              <AppText variant="caption" color={colors.white} style={styles.callNowText}>
                Call Us
              </AppText>
            </Pressable>
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: '#17365D',
    paddingHorizontal: spacing.lg,
    paddingBottom: 20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
    marginRight: 4,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  brandDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: '#940106',
  },
  brandSubtitle: {
    fontWeight: '800',
    letterSpacing: 0.9,
    fontSize: 10,
  },
  headerTitle: {
    marginBottom: 6,
    fontWeight: '900',
  },
  headerSubtitle: {
    lineHeight: 19,
    fontSize: 13,
  },
  contextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.xl,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  contextIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contextTextWrap: {
    flex: 1,
  },
  contextTag: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  formCard: {
    marginBottom: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  sectionIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionTitle: {
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: spacing.xs,
    marginTop: spacing.xs,
  },
  topicRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    marginBottom: spacing.md,
  },
  topicChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.softBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  topicChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  topicChipText: {
    fontWeight: '600',
    fontSize: 11,
  },
  submitBtn: {
    marginTop: spacing.md,
  },
  callCard: {
    marginBottom: spacing.xxl,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    padding: spacing.md,
    ...shadow.card,
  },
  callRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  callIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callTextCol: {
    flex: 1,
  },
  callNowBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  callNowText: {
    fontWeight: '700',
    fontSize: 12,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
    backgroundColor: colors.errorBg,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  errorText: {
    flex: 1,
  },
  successCard: {
    padding: spacing.xl,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  iconCircleSuccess: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.successBg,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  successSub: {
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
    lineHeight: 22,
  },
  summaryPill: {
    backgroundColor: colors.softBg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    marginBottom: spacing.xl,
  },
});

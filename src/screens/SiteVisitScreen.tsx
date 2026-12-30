import React, { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RouteProp } from '@react-navigation/native';
import { buildSiteVisitEnquiry, createEnquiry } from '../api/enquiries';
import { getAllRentalListings } from '../api/rent';
import { AppText, Button, Card, Icon, Screen, TextField } from '../components';
import { useSubmit } from '../hooks/useSubmit';
import { colors, radius, shadow, spacing } from '../theme';
import type { RentProperty } from '../types/api';
import type { RootStackParamList } from '../types/navigation';
import { telUrl } from '../utils/links';
import { FieldErrors, validateSiteVisit } from '../utils/validation';

import { sessionStore } from '../api/auth';
import {
  type ActivitySessionId,
  heartbeatVisitModal,
  recordVisitModalEvent,
  startVisitModal,
} from '../api/customerActivity';
import { createPropertyVisit } from '../api/propertyVisits';
import { pmsVisitNotificationBus } from '../utils/pmsVisitNotificationBus';
import { propertyOccupancyStore } from '../utils/propertyOccupancyStore';

type Route = RouteProp<RootStackParamList, 'SiteVisit'>;

const SIIPL_COORDINATOR_PHONE = '+918660743112';
const TIME_SLOTS = [
  { label: 'Morning (10:00-11:00)', value: '10:00-11:00' },
  { label: 'Noon (11:00-12:00)', value: '11:00-12:00' },
  { label: 'Afternoon (14:00-15:00)', value: '14:00-15:00' },
  { label: 'Evening (16:00-17:00)', value: '16:00-17:00' },
];

export function SiteVisitScreen() {
  const nav = useNavigation();
  const insets = useSafeAreaInsets();
  const route = useRoute<Route>();
  const initialParams = route.params;

  const todayStr = new Date().toISOString().split('T')[0];
  const currentUser = sessionStore.getUser();

  const [form, setForm] = useState({
    name: currentUser?.name || '',
    phone: currentUser?.phone ? currentUser.phone.replace(/\D/g, '').slice(-10) : '',
    location: initialParams?.location || initialParams?.propertyTitle || '',
    visitDate: todayStr,
    preferredTime: TIME_SLOTS[0].value,
    notes: '',
  });

  React.useEffect(() => {
    if (route.params) {
      setForm(prev => ({
        ...prev,
        location: route.params?.location || route.params?.propertyTitle || prev.location,
      }));
    }
  }, [route.params]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [createdPropertyBooking, setCreatedPropertyBooking] = useState(false);
  const [availableProperties, setAvailableProperties] = useState<RentProperty[]>([]);
  const [selectedProperty, setSelectedProperty] = useState<RentProperty | null>(null);
  const activePropertyId = initialParams?.propertyId ?? selectedProperty?.id;
  const isOccupied = activePropertyId ? propertyOccupancyStore.isPropertyOccupied(activePropertyId) : false;
  const visitModalSessionRef = useRef<ActivitySessionId | null>(null);
  const visitSubmittedRef = useRef(false);

  useEffect(() => {
    let active = true;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const startTracking = async () => {
      try {
        const sessionId = await startVisitModal({
          propertyId: initialParams?.propertyId,
          propertyTitle: initialParams?.propertyTitle,
          propertyType: initialParams?.propertyType || initialParams?.listingType,
          location: initialParams?.location,
          selectedVisitDate: todayStr,
          selectedTimeSlot: TIME_SLOTS[0].value,
          modalType: 'BOOK_FREE_SITE_VISIT',
          source: 'SITE_VISIT_SCREEN',
        });
        if (!active || sessionId == null) return;
        visitModalSessionRef.current = sessionId;
        await recordVisitModalEvent(sessionId, {
          eventType: 'MODAL_OPENED',
          eventDetails: {
            propertyId: initialParams?.propertyId,
            propertyTitle: initialParams?.propertyTitle,
            location: initialParams?.location,
          },
        });
      } catch {
        // Activity tracking must not block site visit booking.
      }
    };

    void startTracking();
    heartbeat = setInterval(() => {
      const sessionId = visitModalSessionRef.current;
      if (AppState.currentState === 'active' && sessionId != null) {
        void heartbeatVisitModal(sessionId).catch(() => {});
      }
    }, 30000);

    return () => {
      active = false;
      if (heartbeat) clearInterval(heartbeat);
      const sessionId = visitModalSessionRef.current;
      if (sessionId != null && !visitSubmittedRef.current) {
        void recordVisitModalEvent(sessionId, {
          eventType: 'MODAL_CLOSED',
          eventDetails: { propertyId: initialParams?.propertyId },
        }).catch(() => {});
      }
      visitModalSessionRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (initialParams?.propertyId) {
      return;
    }
    let mounted = true;
    getAllRentalListings()
      .then(list => {
        if (!mounted) return;
        const bookable = list.filter(item => !propertyOccupancyStore.isPropertyOccupied(item.id));
        setAvailableProperties(bookable.slice(0, 20));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [initialParams?.propertyId]);

  const { status, errorMessage, submit, reset, submitting } = useSubmit(async (payload: any) => {
    if (activePropertyId && propertyOccupancyStore.isPropertyOccupied(activePropertyId)) {
      throw new Error('This property currently has an active tenancy and cannot be scheduled for visits.');
    }
    // If user is authenticated and a specific property is selected (from detail page or picker),
    // submit to the dedicated Property Visit API so it appears in Admin Dashboard -> Property Visits.
    if (sessionStore.isAuthenticated() && activePropertyId !== undefined) {
      const numericPropertyId = typeof activePropertyId === 'number'
        ? activePropertyId
        : parseInt(String(activePropertyId), 10);

      const resolvedType = String(
        initialParams?.listingType ||
          selectedProperty?.listingType ||
          selectedProperty?.rentLeaseType ||
          'RENT',
      ).toUpperCase();
      const propType = resolvedType === 'LEASE' ? 'LEASE' : 'RENT';

      if (!isNaN(numericPropertyId)) {
        const booking = await createPropertyVisit({
          propertyId: numericPropertyId,
          propertyType: propType,
          preferredVisitDate: form.visitDate,
          preferredTime: form.preferredTime,
          visitNotes: form.notes ? form.notes.trim() : `Visit requested by ${form.name || 'Customer'} (${form.phone || 'N/A'})`,
        });
        setCreatedPropertyBooking(true);
        visitSubmittedRef.current = true;
        if (visitModalSessionRef.current != null) {
          void recordVisitModalEvent(visitModalSessionRef.current, {
            eventType: 'VISIT_BOOKING_SUBMITTED',
            eventDetails: {
              propertyId: numericPropertyId,
              propertyType: propType,
              bookingId: booking?.id ?? (booking as any)?.bookingId,
              selectedVisitDate: form.visitDate,
              selectedTimeSlot: form.preferredTime,
            },
          });
        }
        pmsVisitNotificationBus.notifyVisitBookingCreated(booking);
        return booking;
      }
    }

    // Default / guest or general-location enquiry fallback
    setCreatedPropertyBooking(false);
    const enquiryResult = await createEnquiry(payload);
    visitSubmittedRef.current = true;
    if (visitModalSessionRef.current != null) {
      void recordVisitModalEvent(visitModalSessionRef.current, {
        eventType: 'VISIT_ENQUIRY_SUBMITTED',
        eventDetails: {
          propertyId: activePropertyId,
          location: form.location,
          selectedVisitDate: form.visitDate,
          selectedTimeSlot: form.preferredTime,
        },
      });
    }
    return enquiryResult;
  });

  const validate = () => {
    const errs = validateSiteVisit({
      name: form.name,
      phone: form.phone,
      location: form.location,
      visitDate: form.visitDate,
    });
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    const payload = buildSiteVisitEnquiry({
      name: form.name,
      phone: form.phone,
      location: form.location,
      visitDate: `${form.visitDate} [Slot: ${form.preferredTime}]${form.notes ? ` Notes: ${form.notes.trim()}` : ''}`,
      propertyType: (initialParams as any)?.propertyType || ((initialParams?.listingType || '').toUpperCase() === 'LEASE' ? 'Residential Lease' : 'Apartment'),
    });

    // If property context is present, tag it
    if (activePropertyId !== undefined) {
      payload.propertyId = activePropertyId;
      const listing = initialParams?.listingType || selectedProperty?.listingType || selectedProperty?.rentLeaseType;
      if (listing) {
        payload.enquiryType = listing;
      }
    }

    await submit(payload);
  };

  const handleCallCoordinator = () => {
    Linking.openURL(telUrl(SIIPL_COORDINATOR_PHONE)).catch(() => {});
  };

  if (status === 'success') {
    return (
      <Screen contentContainerStyle={styles.successScreenContent}>
        <Card style={styles.successCard}>
          <View style={styles.successTopAccent} />

          <View style={styles.iconHaloSuccess}>
            <View style={styles.iconCircleSuccess}>
              <Icon name="check" size={30} color="#16A34A" />
            </View>
          </View>

          <View style={styles.successStatusPill}>
            <View style={styles.successStatusDot} />
            <AppText variant="caption" color="#15803D" style={styles.successStatusText}>
              {createdPropertyBooking ? 'BOOKING REQUESTED' : 'ENQUIRY RECEIVED'}
            </AppText>
          </View>

          <AppText variant="h2" color={colors.primary} align="center" style={styles.successTitle}>
            Site Visit Submitted!
          </AppText>

          <AppText color={colors.body} align="center" style={styles.successSub}>
            {createdPropertyBooking
              ? 'Your visit request has been sent to our field team. The coordinator will confirm your final appointment timing.'
              : 'Your site visit enquiry has been sent to our team. To track a rental or lease visit directly, sign in and request from that property\u2019s page.'}
          </AppText>

          <View style={styles.summaryBox}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryIconWrap}>
                <Icon name="mapPin" size={15} color={colors.primary} />
              </View>
              <View style={styles.summaryTextWrap}>
                <AppText variant="caption" color={colors.muted} style={styles.summaryLabel}>
                  Location / Property
                </AppText>
                <AppText variant="label" color={colors.ink} numberOfLines={2}>
                  {form.location || 'Selected Property'}
                </AppText>
              </View>
            </View>

            <View style={styles.summaryDivider} />

            <View style={styles.summaryMetaRow}>
              <View style={[styles.summaryRow, { flex: 1 }]}>
                <View style={styles.summaryIconWrap}>
                  <Icon name="calendar" size={15} color={colors.primary} />
                </View>
                <View style={styles.summaryTextWrap}>
                  <AppText variant="caption" color={colors.muted} style={styles.summaryLabel}>
                    Preferred Date
                  </AppText>
                  <AppText variant="label" color={colors.ink}>
                    {form.visitDate}
                  </AppText>
                </View>
              </View>

              <View style={[styles.summaryRow, { flex: 1 }]}>
                <View style={styles.summaryIconWrap}>
                  <Icon name="clock" size={15} color={colors.primary} />
                </View>
                <View style={styles.summaryTextWrap}>
                  <AppText variant="caption" color={colors.muted} style={styles.summaryLabel}>
                    Time Slot
                  </AppText>
                  <AppText variant="label" color={colors.ink}>
                    {form.preferredTime}
                  </AppText>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.successActions}>
            <Button
              label="Done"
              variant="primary"
              onPress={() => {
                if (nav.canGoBack()) {
                  nav.goBack();
                } else {
                  reset();
                  setCreatedPropertyBooking(false);
                }
              }}
            />
            <Button
              label="Schedule Another Visit"
              variant="outline"
              onPress={() => {
                reset();
                setCreatedPropertyBooking(false);
                setForm({
                  name: currentUser?.name || '',
                  phone: currentUser?.phone ? currentUser.phone.replace(/\D/g, '').slice(-10) : '',
                  location: initialParams?.location || initialParams?.propertyTitle || '',
                  visitDate: todayStr,
                  preferredTime: TIME_SLOTS[0].value,
                  notes: '',
                });
              }}
            />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen scroll={false} padded={false} keyboardAware>
      {/* Fixed Edge-to-edge Navy Header matching List Your Property */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: '#17365D',
            borderTopLeftRadius: 0,
            borderTopRightRadius: 0,
            borderBottomLeftRadius: 24,
            borderBottomRightRadius: 24,
            paddingTop: Math.max(insets.top + 4, 16),
            paddingHorizontal: 20,
            paddingBottom: 22,
          },
        ]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Pressable
            onPress={() => nav.goBack()}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 999,
              backgroundColor: 'rgba(255,255,255,0.14)',
            }}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Icon name="chevronLeft" size={16} color="#FFFFFF" />
            <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700', marginLeft: 2 }}>
              Back
            </AppText>
          </Pressable>
          <View style={[styles.brandRow, { marginBottom: 0 }]}>
            <View style={styles.brandDot} />
            <AppText variant="caption" color="#F5C2C4" style={styles.brandSubtitle}>
              WALKTHROUGH & INSPECTION
            </AppText>
          </View>
        </View>
        <AppText variant="h2" color="#FFFFFF" style={styles.headerTitle}>
          Book a Free Site Visit
        </AppText>
        <AppText variant="body" color="#CBD5E1" style={styles.headerSubtitle}>
          Experience build quality in person and inspect properties accompanied by a certified InfoNest field engineer.
        </AppText>
      </View>

      {/* Property Context Banner (if navigated from property) */}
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
      {initialParams?.propertyTitle || initialParams?.propertyId ? (
        <View style={styles.contextCard}>
          <View style={styles.contextIconCircle}>
            <Icon name="building" size={18} color={colors.primary} />
          </View>
          <View style={styles.contextTextWrap}>
            <AppText variant="caption" color={colors.primary} style={styles.contextTag}>
              SELECTED PROPERTY
            </AppText>
            <AppText variant="label" color={colors.ink} numberOfLines={1}>
              {initialParams.propertyTitle || `Property ID: ${initialParams.propertyId}`}
            </AppText>
            {initialParams.location ? (
              <AppText variant="caption" color={colors.muted} numberOfLines={1}>
                {initialParams.location}
              </AppText>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Main Form */}
      <Card style={styles.formCard}>
        {isOccupied ? (
          <View style={[styles.errorBox, { backgroundColor: '#FEE2E2', borderColor: '#F87171' }]}>
            <Icon name="alert" size={18} color="#991B1B" />
            <AppText variant="caption" color="#991B1B" style={styles.errorText}>
              This property is currently occupied / leased. Site visits cannot be scheduled until the current tenancy completes.
            </AppText>
          </View>
        ) : null}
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
            <Icon name="calendar" size={16} color={colors.primary} />
          </View>
          <AppText variant="subheading" color={colors.ink} style={styles.sectionTitle}>
            Visitor & Timing Details
          </AppText>
        </View>

        <TextField
          label="Your Full Name"
          required
          placeholder="e.g. Santhosh Kumar"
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

        {!initialParams?.propertyId && availableProperties.length > 0 ? (
          <View style={styles.propertyPickerSection}>
            <AppText variant="label" color={colors.ink} style={styles.propertyPickerLabel}>
              Select Property (Optional — books directly in Admin Visits)
            </AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.propertyPickerRow}>
              <Pressable
                style={[styles.propertyChip, !selectedProperty && styles.propertyChipActive]}
                onPress={() => setSelectedProperty(null)}>
                <AppText
                  variant="caption"
                  color={!selectedProperty ? colors.white : colors.body}
                  style={styles.slotChipText}>
                  General Location
                </AppText>
              </Pressable>
              {availableProperties.map(prop => {
                const isSelected = selectedProperty?.id === prop.id;
                const typeTag = String(prop.listingType || prop.rentLeaseType || 'RENT').toUpperCase();
                const titleText = prop.aboutProperty || prop.bedroomType || prop.propertyType || `Property #${prop.id}`;
                const locText = [prop.area, prop.city].filter(Boolean).join(', ');
                return (
                  <Pressable
                    key={`${typeTag}-${prop.id}`}
                    style={[styles.propertyChip, isSelected && styles.propertyChipActive]}
                    onPress={() => {
                      setSelectedProperty(prop);
                      const filledLocation = [titleText, locText].filter(Boolean).join(' - ');
                      setForm(f => ({ ...f, location: filledLocation }));
                      if (errors.location) setErrors(e => ({ ...e, location: undefined }));
                      if (visitModalSessionRef.current != null) {
                        void recordVisitModalEvent(visitModalSessionRef.current, {
                          eventType: 'PROPERTY_SELECTED',
                          fieldName: 'propertyId',
                          newValue: String(prop.id),
                          eventDetails: {
                            propertyId: prop.id,
                            propertyTitle: titleText,
                            propertyType: typeTag,
                            location: filledLocation,
                          },
                        });
                      }
                    }}>
                    <AppText
                      variant="caption"
                      color={isSelected ? colors.white : colors.ink}
                      style={styles.slotChipText}
                      numberOfLines={1}>
                      {`[${typeTag}] ${titleText}${prop.city ? ` • ${prop.city}` : ''}`}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <TextField
          label="Project or Location"
          required
          placeholder="e.g. Nilaya Villa, Whitefield, Bengaluru"
          value={form.location}
          onChangeText={t => {
            setForm(f => ({ ...f, location: t }));
            if (errors.location) setErrors(e => ({ ...e, location: undefined }));
          }}
          error={errors.location}
        />

        <TextField
          label="Preferred Visit Date (YYYY-MM-DD)"
          required
          pickerMode="date"
          placeholder="YYYY-MM-DD"
          value={form.visitDate}
          onChangeText={t => {
            setForm(f => ({ ...f, visitDate: t }));
            if (errors.visitDate) setErrors(e => ({ ...e, visitDate: undefined }));
            if (visitModalSessionRef.current != null && t) {
              void recordVisitModalEvent(visitModalSessionRef.current, {
                eventType: 'VISIT_DATE_SELECTED',
                fieldName: 'selectedVisitDate',
                newValue: t,
              });
            }
          }}
          error={errors.visitDate}
        />

        <TextField
          label="Preferred Time Slot"
          required
          pickerMode="time"
          placeholder="10:00-11:00"
          value={form.preferredTime}
          onChangeText={t => {
            setForm(f => ({ ...f, preferredTime: t }));
            if (errors.preferredTime) setErrors(e => ({ ...e, preferredTime: undefined }));
            if (visitModalSessionRef.current != null && t) {
              void recordVisitModalEvent(visitModalSessionRef.current, {
                eventType: 'TIME_SLOT_SELECTED',
                fieldName: 'selectedTimeSlot',
                newValue: t,
              });
            }
          }}
          error={errors.preferredTime}
        />

        {/* Quick Time Slot Chips */}
        <AppText variant="caption" color={colors.muted} style={{ marginBottom: 6, marginTop: -8 }}>
          Or select a quick time slot:
        </AppText>
        <View style={styles.timeSlotRow}>
          {TIME_SLOTS.map(slot => {
            const active = form.preferredTime === slot.value;
            return (
              <Pressable
                key={slot.value}
                style={[styles.slotChip, active && styles.slotChipActive]}
                onPress={() => {
                  setForm(f => ({ ...f, preferredTime: slot.value }));
                  if (visitModalSessionRef.current != null) {
                    void recordVisitModalEvent(visitModalSessionRef.current, {
                      eventType: 'TIME_SLOT_SELECTED',
                      fieldName: 'selectedTimeSlot',
                      newValue: slot.value,
                    });
                  }
                }}>
                <AppText variant="caption" color={active ? colors.white : colors.body} style={styles.slotChipText}>
                  {slot.value}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        <TextField
          label="Notes / Questions (Optional)"
          placeholder="Mention if you require transportation assistance, engineer walk-through, or floor plan drawings..."
          multiline
          numberOfLines={3}
          value={form.notes}
          onChangeText={t => setForm(f => ({ ...f, notes: t }))}
        />

        <View style={styles.honestNotice}>
          <Icon name="shield" size={16} color={colors.primary} />
          <AppText variant="caption" color={colors.body} style={styles.honestNoticeText}>
            Site visits are free of cost. Our coordinator will contact you 2 hours prior to the requested slot to verify arrival.
          </AppText>
        </View>

        <Button
          label={isOccupied ? 'Property Currently Occupied' : submitting ? 'Submitting Request...' : 'Confirm Visit Request'}
          loading={submitting}
          disabled={submitting || isOccupied}
          style={styles.submitBtn}
          onPress={handleSubmit}
        />
      </Card>

      {/* Direct Call Coordinator Card */}
      <Card style={styles.callCard}>
        <View style={styles.callRow}>
          <View style={styles.callIconWrap}>
            <Icon name="phone" size={18} color={colors.primary} />
          </View>
          <View style={styles.callTextCol}>
            <AppText variant="label" color={colors.ink}>
              Prefer speaking with a coordinator?
            </AppText>
            <AppText variant="caption" color={colors.muted}>
              Dial our field desk directly for instant scheduling.
            </AppText>
          </View>
          <Pressable
            style={styles.callNowBtn}
            onPress={handleCallCoordinator}
            accessibilityRole="button"
            accessibilityLabel="Call field coordinator">
            <AppText variant="caption" color={colors.white} style={styles.callNowText}>
              Call Desk
            </AppText>
          </Pressable>
        </View>
      </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {},
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  brandDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: '#940106',
  },
  brandSubtitle: {
    fontWeight: '800',
    letterSpacing: 0.8,
    fontSize: 10,
  },
  headerTitle: {
    fontWeight: '900',
    marginBottom: 4,
  },
  headerSubtitle: {
    lineHeight: 18,
    fontSize: 12.5,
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
  timeSlotRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  slotChip: {
    width: '48.5%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.softBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  slotChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  slotChipText: {
    fontWeight: '700',
    fontSize: 12,
  },
  honestNotice: {
    flexDirection: 'row',
    gap: spacing.xs,
    padding: spacing.sm,
    backgroundColor: colors.softBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    marginBottom: spacing.lg,
  },
  honestNoticeText: {
    flex: 1,
    lineHeight: 16,
    fontSize: 11,
  },
  submitBtn: {
    marginTop: spacing.xs,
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
  successScreenContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.xl,
  },
  successCard: {
    padding: spacing.xl,
    paddingTop: spacing.xl + 4,
    alignItems: 'center',
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadow.modal,
  },
  successTopAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 5,
    backgroundColor: '#16A34A',
  },
  iconHaloSuccess: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#F0FDF4',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  iconCircleSuccess: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  successStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
    marginBottom: spacing.sm,
  },
  successStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#16A34A',
  },
  successStatusText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  successTitle: {
    marginBottom: spacing.xs,
  },
  successSub: {
    marginBottom: spacing.lg,
    lineHeight: 20,
    fontSize: 13.5,
  },
  summaryBox: {
    alignSelf: 'stretch',
    backgroundColor: colors.pageBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.xl,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  summaryIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  summaryTextWrap: {
    flex: 1,
  },
  summaryLabel: {
    fontSize: 11,
    marginBottom: 1,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  summaryMetaRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  successActions: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  propertyPickerSection: {
    marginBottom: spacing.md,
  },
  propertyPickerLabel: {
    marginBottom: spacing.xs,
    fontWeight: '600',
  },
  propertyPickerRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingVertical: 2,
  },
  propertyChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.softBg,
    maxWidth: 230,
  },
  propertyChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
});

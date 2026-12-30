import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../components/AppText';
import { Icon } from '../components/Icon';
import { RoleGuard } from '../components/RoleGuard';
import { sessionStore } from '../api/auth';
import { normalizeUserRole } from '../utils/pmsAccess';
import {
  acknowledgeCustomerActivity,
  getCustomerActivityCustomerCount,
  getCustomerActivityEvents,
  getCustomerActivityPage,
  getCustomerActivityUnacknowledgedCount,
  type CustomerActivity,
  type CustomerActivityEvent,
  type CustomerActivityTab,
} from '../api/customerActivity';

type QuickFilter = 'ALL' | 'LIVE' | 'UNACKNOWLEDGED' | 'ACKNOWLEDGED';

const TABS: { key: CustomerActivityTab; label: string; subtitle: string }[] = [
  {
    key: 'PROPERTY_VIEWING',
    label: 'Property Viewing',
    subtitle: 'Customer property viewing sessions',
  },
  {
    key: 'SEARCH',
    label: 'Search Activity',
    subtitle: 'Customer searches and filter changes',
  },
  {
    key: 'VISIT_MODAL',
    label: 'Visit Modal',
    subtitle: 'Customer visit booking interactions',
  },
];

const QUICK_FILTERS: { key: QuickFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'LIVE', label: 'Live Only' },
  { key: 'UNACKNOWLEDGED', label: 'Unacknowledged' },
  { key: 'ACKNOWLEDGED', label: 'Acknowledged' },
];

const MAROON = '#7A1B2E';
const EMERALD = '#10B981';
const AMBER = '#F59E0B';
const PAGE_SIZE = 20;

function extractRecords(page: any): CustomerActivity[] {
  if (Array.isArray(page)) return page;
  if (Array.isArray(page?.records)) return page.records;
  if (Array.isArray(page?.content)) return page.content;
  if (Array.isArray(page?.items)) return page.items;
  if (Array.isArray(page?.data)) return page.data;
  return [];
}

function extractNumber(value: any, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const num = Number(
    value?.count ??
      value?.unacknowledgedCount ??
      value?.customerCount ??
      value?.distinctCustomerCount ??
      value?.total ??
      value?.totalElements ??
      value?.data,
  );
  return Number.isFinite(num) ? num : fallback;
}

function extractEvents(res: any): CustomerActivityEvent[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.events)) return res.events;
  if (Array.isArray(res?.content)) return res.content;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

function isAck(item: CustomerActivity): boolean {
  return item.acknowledged === true || String(item.acknowledged).toLowerCase() === 'true' || Boolean(item.acknowledgedAt);
}

function isLive(item: CustomerActivity): boolean {
  return item.live === true || String(item.live).toLowerCase() === 'true';
}

function formatDateTime(val: unknown): string {
  if (!val) return '—';
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleString();
}

function formatRelative(val: unknown): string {
  if (!val) return '—';
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function parseFilters(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function getInitials(name?: string): string {
  const parts = String(name || 'Customer').trim().split(/\s+/);
  return ((parts[0]?.[0] || 'C') + (parts[1]?.[0] || '')).toUpperCase();
}

function humanizeEventType(val?: string): string {
  return String(val || 'EVENT').replace(/_/g, ' ');
}

function AdminCustomerViewingTracker() {
  const nav = useNavigation();
  const insets = useSafeAreaInsets();
  const userRole = normalizeUserRole(sessionStore.getUser());
  const canAcknowledge =
    userRole === 'ADMIN' || userRole === 'PMS_ADMIN' || userRole === 'STAFF';

  const [activeTab, setActiveTab] = useState<CustomerActivityTab>('PROPERTY_VIEWING');
  const [activities, setActivities] = useState<CustomerActivity[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [unacknowledgedCount, setUnacknowledgedCount] = useState(0);
  const [uniqueCustomerCount, setUniqueCustomerCount] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('ALL');

  const [selectedActivity, setSelectedActivity] = useState<CustomerActivity | null>(null);
  const [events, setEvents] = useState<CustomerActivityEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [acknowledgingId, setAcknowledgingId] = useState<string | number | null>(null);

  const requestSeq = useRef(0);

  const fetchTabData = useCallback(
    async (tab: CustomerActivityTab, pageNum = 0, mode: 'initial' | 'refresh' | 'append' = 'initial') => {
      const seq = ++requestSeq.current;
      if (mode === 'initial') setLoading(true);
      else if (mode === 'refresh') setRefreshing(true);
      else setLoadingMore(true);

      try {
        const [pageRes, unackRes, custCountRes] = await Promise.all([
          getCustomerActivityPage(tab, { page: pageNum, size: PAGE_SIZE }),
          getCustomerActivityUnacknowledgedCount(tab),
          tab === 'SEARCH' || tab === 'VISIT_MODAL'
            ? getCustomerActivityCustomerCount(tab)
            : Promise.resolve(null),
        ]);
        if (seq !== requestSeq.current) return;

        const records = extractRecords(pageRes);
        setActivities(prev => (mode === 'append' ? [...prev, ...records] : records));
        setTotalElements(extractNumber(pageRes?.totalElements ?? pageRes?.total, records.length));
        setUnacknowledgedCount(extractNumber(unackRes, 0));
        setUniqueCustomerCount(
          custCountRes !== null ? extractNumber(custCountRes, 0) : null,
        );
        setPage(pageNum);
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      void fetchTabData(activeTab, 0, 'initial');
    }, [activeTab, fetchTabData]),
  );

  useEffect(() => {
    setSearchQuery('');
    setQuickFilter('ALL');
  }, [activeTab]);

  const liveCount = useMemo(
    () => activities.filter(isLive).length,
    [activities],
  );

  const computedUniqueCustomers = useMemo(() => {
    if (uniqueCustomerCount !== null) return uniqueCustomerCount;
    return new Set(
      activities
        .map(a => a.customerId ?? a.customerEmail ?? a.customerPhone)
        .filter(Boolean)
        .map(String),
    ).size;
  }, [activities, uniqueCustomerCount]);

  const filteredActivities = useMemo(() => {
    let list = activities;
    if (quickFilter === 'LIVE') list = list.filter(isLive);
    else if (quickFilter === 'UNACKNOWLEDGED') list = list.filter(a => !isAck(a));
    else if (quickFilter === 'ACKNOWLEDGED') list = list.filter(isAck);

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(a => {
      const hay = [
        a.customerName,
        a.customerEmail,
        a.customerPhone,
        a.propertyId,
        a.propertyTitle,
        a.city,
        a.area,
        a.location,
        a.searchLocation,
        a.filtersJson,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [activities, quickFilter, searchQuery]);

  const openDetailModal = useCallback(
    async (activity: CustomerActivity) => {
      setSelectedActivity(activity);
      setEvents([]);
      if (activeTab === 'SEARCH' || activeTab === 'VISIT_MODAL') {
        setEventsLoading(true);
        try {
          const res = await getCustomerActivityEvents(activity.id);
          setEvents(extractEvents(res));
        } finally {
          setEventsLoading(false);
        }
      }
    },
    [activeTab],
  );

  const handleAcknowledge = useCallback(
    async (activity: CustomerActivity) => {
      if (!canAcknowledge || isAck(activity)) return;
      setAcknowledgingId(activity.id);
      try {
        await acknowledgeCustomerActivity(activity.id, activeTab);
        const ackAt = new Date().toISOString();
        setActivities(prev =>
          prev.map(item =>
            String(item.id) === String(activity.id)
              ? { ...item, acknowledged: true, acknowledgedAt: ackAt }
              : item,
          ),
        );
        setSelectedActivity(prev =>
          prev && String(prev.id) === String(activity.id)
            ? { ...prev, acknowledged: true, acknowledgedAt: ackAt }
            : prev,
        );
        setUnacknowledgedCount(prev => Math.max(0, prev - 1));
      } catch (err) {
        Alert.alert(
          'Acknowledge failed',
          err instanceof Error ? err.message : 'Could not acknowledge activity.',
        );
      } finally {
        setAcknowledgingId(null);
      }
    },
    [activeTab, canAcknowledge],
  );

  const currentTabMeta = TABS.find(t => t.key === activeTab) || TABS[0];

  const renderCard = ({ item }: { item: CustomerActivity }) => {
    const live = isLive(item);
    const ack = isAck(item);
    const customerName = String(item.customerName || item.fullName || 'Guest Customer');
    const filters = parseFilters(item.filtersJson);
    const lastTs = item.lastActivityAt || item.lastHeartbeatAt || item.updatedAt || item.createdAt || item.startedAt;

    return (
      <Pressable
        onPress={() => void openDetailModal(item)}
        style={styles.card}
        accessibilityRole="button">
        {/* Top Row: Avatar + Name/Contact + Status Pills */}
        <View style={styles.cardTopRow}>
          <View style={styles.avatar}>
            <AppText variant="caption" color={MAROON} style={styles.avatarText}>
              {getInitials(customerName)}
            </AppText>
          </View>
          <View style={{ flex: 1, marginRight: 8 }}>
            <AppText variant="label" color="#0F172A" style={styles.customerName} numberOfLines={1}>
              {customerName}
            </AppText>
            <AppText variant="caption" color="#64748B" numberOfLines={1}>
              {[item.customerPhone, item.customerEmail].filter(Boolean).join(' · ') || 'No contact info'}
            </AppText>
          </View>
          <View style={styles.pillCol}>
            <View style={[styles.statusPill, live ? styles.livePill : styles.inactivePill]}>
              <View style={[styles.statusDot, { backgroundColor: live ? EMERALD : '#94A3B8' }]} />
              <AppText variant="caption" style={{ fontSize: 10, fontWeight: '800', color: live ? '#047857' : '#475569' }}>
                {live ? 'LIVE' : 'INACTIVE'}
              </AppText>
            </View>
            <View style={[styles.statusPill, ack ? styles.ackPill : styles.unackPill]}>
              <Icon name={ack ? 'checkCircle' : 'clock'} size={10} color={ack ? '#047857' : '#B45309'} />
              <AppText variant="caption" style={{ fontSize: 10, fontWeight: '700', color: ack ? '#047857' : '#B45309' }}>
                {ack ? 'Acknowledged' : 'Pending'}
              </AppText>
            </View>
          </View>
        </View>

        {/* Tab-Specific Summary Box */}
        <View style={styles.summaryBox}>
          {activeTab === 'PROPERTY_VIEWING' ? (
            <>
              <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }} numberOfLines={1}>
                {item.propertyTitle || `Property #${item.propertyId ?? '—'}`}
                {item.propertyType ? ` · ${String(item.propertyType).toUpperCase()}` : ''}
              </AppText>
              <AppText variant="caption" color="#64748B" numberOfLines={1}>
                {[item.propertyId ? `ID #${item.propertyId}` : '', item.area || item.city || item.location || '']
                  .filter(Boolean)
                  .join(' · ') || 'Viewing session'}
              </AppText>
            </>
          ) : activeTab === 'SEARCH' ? (
            <>
              <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }} numberOfLines={1}>
                {String(
                  item.searchLocation ||
                    item.city ||
                    filters.city ||
                    filters.location ||
                    filters.keyword ||
                    'Property search',
                )}
              </AppText>
              <AppText variant="caption" color="#64748B" numberOfLines={1}>
                {[
                  filters.propertyType || item.propertyType,
                  filters.bedroomType || filters.bedrooms,
                  item.resultCount !== undefined ? `${item.resultCount} results` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Filter criteria applied'}
              </AppText>
            </>
          ) : (
            <>
              <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }} numberOfLines={1}>
                {item.propertyTitle || (item.propertyId ? `Property #${item.propertyId}` : 'Visit booking modal')}
              </AppText>
              <AppText variant="caption" color="#64748B" numberOfLines={1}>
                {[
                  item.bookingId ? `Booking #${item.bookingId}` : 'Not booked',
                  item.selectedVisitDate || item.preferredVisitDate || '',
                  item.selectedTimeSlot || item.preferredTime || '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
            </>
          )}
        </View>

        {/* Footer */}
        <View style={styles.cardFooter}>
          <AppText variant="caption" color="#64748B" style={{ fontSize: 11.5 }}>
            Active {formatRelative(lastTs)}
          </AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => void openDetailModal(item)}
              style={styles.detailBtn}>
              <AppText variant="caption" color="#334155" style={{ fontWeight: '700', fontSize: 12 }}>
                View Details
              </AppText>
            </Pressable>
            {canAcknowledge && !ack ? (
              <Pressable
                disabled={acknowledgingId === item.id}
                onPress={() => void handleAcknowledge(item)}
                style={[styles.ackBtn, acknowledgingId === item.id && { opacity: 0.6 }]}>
                <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700', fontSize: 12 }}>
                  {acknowledgingId === item.id ? 'Saving…' : 'Acknowledge'}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.screen}>
      {/* Unified Curved Navy Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: '#17365D',
            paddingTop: Math.max(insets.top, 28) + 10,
            paddingBottom: 16,
            borderBottomLeftRadius: 24,
            borderBottomRightRadius: 24,
            borderBottomWidth: 0,
          },
        ]}>
        <Pressable
          onPress={() => nav.goBack()}
          hitSlop={8}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 999,
            backgroundColor: 'rgba(255,255,255,0.16)',
            marginRight: 10,
          }}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Icon name="chevronLeft" size={16} color="#FFFFFF" />
          <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700', fontSize: 13 }}>
            Back
          </AppText>
        </Pressable>
        <View style={{ flex: 1, marginRight: 10 }}>
          <AppText variant="h2" color="#FFFFFF" style={styles.headerTitle} numberOfLines={1}>
            Customer Viewing Tracker
          </AppText>
          <AppText variant="caption" color="#CBD5E1" numberOfLines={1}>
            Monitor live property views &amp; searches
          </AppText>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {unacknowledgedCount > 0 ? (
            <View style={styles.alertBadge}>
              <AppText variant="caption" color="#B45309" style={{ fontWeight: '800', fontSize: 11 }}>
                {unacknowledgedCount} pending
              </AppText>
            </View>
          ) : null}
          <Pressable
            onPress={() => void fetchTabData(activeTab, 0, 'refresh')}
            style={styles.refreshBtn}
            accessibilityRole="button"
            accessibilityLabel="Refresh activity tracker">
            {refreshing ? (
              <ActivityIndicator size="small" color={MAROON} />
            ) : (
              <Icon name="refresh" size={16} color={MAROON} />
            )}
          </Pressable>
        </View>
      </View>

      {/* 3-Tab Switcher */}
      <View style={styles.tabRow}>
        {TABS.map(tab => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={[styles.tabBtn, active && styles.tabBtnActive]}>
              <AppText
                variant="caption"
                color={active ? '#FFFFFF' : '#475569'}
                style={{ fontWeight: '700', fontSize: 11.5 }}
                numberOfLines={1}>
                {tab.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <AppText variant="caption" color="#64748B" style={styles.tabSubtitle}>
        {currentTabMeta.subtitle}
      </AppText>

      {/* Summary Metrics Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0, minHeight: 76 }}
        contentContainerStyle={styles.metricsRow}>
        <View style={styles.metricCard}>
          <AppText variant="caption" color="#64748B" style={styles.metricLabel}>
            TOTAL SESSIONS
          </AppText>
          <AppText variant="h2" color="#0F172A" style={styles.metricValue}>
            {totalElements}
          </AppText>
        </View>
        <View style={styles.metricCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={[styles.statusDot, { backgroundColor: EMERALD }]} />
            <AppText variant="caption" color="#047857" style={styles.metricLabel}>
              LIVE NOW
            </AppText>
          </View>
          <AppText variant="h2" color="#047857" style={styles.metricValue}>
            {liveCount}
          </AppText>
        </View>
        <View style={styles.metricCard}>
          <AppText variant="caption" color="#B45309" style={styles.metricLabel}>
            UNACKNOWLEDGED
          </AppText>
          <AppText variant="h2" color="#B45309" style={styles.metricValue}>
            {unacknowledgedCount}
          </AppText>
        </View>
        <View style={styles.metricCard}>
          <AppText variant="caption" color={MAROON} style={styles.metricLabel}>
            UNIQUE CUSTOMERS
          </AppText>
          <AppText variant="h2" color={MAROON} style={styles.metricValue}>
            {computedUniqueCustomers}
          </AppText>
        </View>
      </ScrollView>

      {/* Search & Quick Filter Bar */}
      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Icon name="search" size={16} color="#94A3B8" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search name, phone, email, property, city..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Icon name="x" size={16} color="#94A3B8" />
            </Pressable>
          ) : null}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingTop: 8 }}>
          {QUICK_FILTERS.map(f => {
            const active = quickFilter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setQuickFilter(f.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}>
                <AppText
                  variant="caption"
                  color={active ? '#FFFFFF' : '#475569'}
                  style={{ fontWeight: '700', fontSize: 11.5 }}>
                  {f.label}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Activity List */}
      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={MAROON} />
          <AppText variant="caption" color="#64748B" style={{ marginTop: 10 }}>
            Loading customer activity...
          </AppText>
        </View>
      ) : (
        <FlatList
          data={filteredActivities}
          keyExtractor={(item, idx) => String(item.id ?? idx)}
          renderItem={renderCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void fetchTabData(activeTab, 0, 'refresh')}
              tintColor={MAROON}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Icon name="eye" size={30} color="#CBD5E1" />
              <AppText variant="label" color="#334155" style={{ marginTop: 8 }}>
                No activity records found
              </AppText>
              <AppText variant="caption" color="#64748B" style={{ marginTop: 4, textAlign: 'center' }}>
                Try changing the tab, search query, or filter chip.
              </AppText>
            </View>
          }
          ListFooterComponent={
            activities.length > 0 && activities.length < totalElements ? (
              <Pressable
                disabled={loadingMore}
                onPress={() => void fetchTabData(activeTab, page + 1, 'append')}
                style={styles.loadMoreBtn}>
                {loadingMore ? (
                  <ActivityIndicator size="small" color={MAROON} />
                ) : (
                  <AppText variant="caption" color={MAROON} style={{ fontWeight: '800' }}>
                    Load More ({activities.length} / {totalElements})
                  </AppText>
                )}
              </Pressable>
            ) : undefined
          }
        />
      )}

      {/* Detail & Event History Modal */}
      <Modal
        visible={Boolean(selectedActivity)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedActivity(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <AppText variant="h3" color="#0F172A" numberOfLines={1}>
                  {String(selectedActivity?.customerName || 'Customer Details')}
                </AppText>
                <View style={[styles.statusPill, selectedActivity && isLive(selectedActivity) ? styles.livePill : styles.inactivePill, { alignSelf: 'flex-start', marginTop: 4 }]}>
                  <View
                    style={[
                      styles.statusDot,
                      {
                        backgroundColor:
                          selectedActivity && isLive(selectedActivity) ? EMERALD : '#94A3B8',
                      },
                    ]}
                  />
                  <AppText
                    variant="caption"
                    style={{
                      fontSize: 10,
                      fontWeight: '800',
                      color:
                        selectedActivity && isLive(selectedActivity) ? '#047857' : '#475569',
                    }}>
                    {selectedActivity && isLive(selectedActivity) ? 'LIVE' : 'INACTIVE'}
                  </AppText>
                </View>
              </View>
              <Pressable onPress={() => setSelectedActivity(null)} hitSlop={8}>
                <Icon name="x" size={20} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false}>
              {/* Section 1: Customer Information */}
              <View style={styles.sectionBox}>
                <AppText variant="caption" color={MAROON} style={styles.sectionTitle}>
                  CUSTOMER INFORMATION
                </AppText>
                <AppText variant="caption" color="#334155">Name: {String(selectedActivity?.customerName || '—')}</AppText>
                <AppText variant="caption" color="#334155">Email: {String(selectedActivity?.customerEmail || '—')}</AppText>
                <AppText variant="caption" color="#334155">
                  Phone: {String(selectedActivity?.customerMobile || selectedActivity?.mobileNumber || selectedActivity?.phone || selectedActivity?.customerPhone || '—')}
                </AppText>
                <AppText variant="caption" color="#334155">
                  Account Status: {String(selectedActivity?.accountStatus || 'CUSTOMER')}
                </AppText>
                <AppText variant="caption" color="#334155">Customer ID: {String(selectedActivity?.customerId ?? '—')}</AppText>
              </View>

              {/* Section 2: Tab Details */}
              <View style={styles.sectionBox}>
                <AppText variant="caption" color={MAROON} style={styles.sectionTitle}>
                  {activeTab === 'PROPERTY_VIEWING'
                    ? 'PROPERTY DETAILS'
                    : activeTab === 'SEARCH'
                      ? 'SEARCH CRITERIA'
                      : 'VISIT MODAL DETAILS'}
                </AppText>
                {activeTab === 'PROPERTY_VIEWING' ? (
                  <>
                    <AppText variant="caption" color="#334155">Property ID: #{String(selectedActivity?.propertyId ?? '—')}</AppText>
                    <AppText variant="caption" color="#334155">Type: {String(selectedActivity?.propertyType || '—')}</AppText>
                    <AppText variant="caption" color="#334155">Title: {String(selectedActivity?.propertyTitle || '—')}</AppText>
                    <AppText variant="caption" color="#334155">Location: {String(selectedActivity?.area || selectedActivity?.city || selectedActivity?.location || '—')}</AppText>
                  </>
                ) : activeTab === 'SEARCH' ? (
                  <AppText variant="caption" color="#334155">
                    {Object.entries(parseFilters(selectedActivity?.filtersJson))
                      .map(([k, v]) => `${k}: ${String(v)}`)
                      .join('\n') || 'No filter details recorded.'}
                  </AppText>
                ) : (
                  <>
                    <AppText variant="caption" color="#334155">
                      Booking: {selectedActivity?.bookingId ? `#${selectedActivity.bookingId}` : 'Not booked'}
                    </AppText>
                    <AppText variant="caption" color="#334155">
                      Visit Date: {String(selectedActivity?.selectedVisitDate || selectedActivity?.preferredVisitDate || '—')}
                    </AppText>
                    <AppText variant="caption" color="#334155">
                      Time Slot: {String(selectedActivity?.selectedTimeSlot || selectedActivity?.preferredTime || '—')}
                    </AppText>
                  </>
                )}
              </View>

              {/* Section 3: Session Information */}
              <View style={styles.sectionBox}>
                <AppText variant="caption" color={MAROON} style={styles.sectionTitle}>
                  SESSION INFORMATION
                </AppText>
                <AppText variant="caption" color="#334155">
                  Started: {formatDateTime(selectedActivity?.startedAt || selectedActivity?.firstViewedAt || selectedActivity?.createdAt)}
                </AppText>
                <AppText variant="caption" color="#334155">
                  Last Activity: {formatDateTime(selectedActivity?.lastActivityAt || selectedActivity?.lastViewedAt || selectedActivity?.startedAt || selectedActivity?.firstViewedAt || selectedActivity?.updatedAt)}
                </AppText>
                {activeTab === 'SEARCH' ? (
                  <AppText variant="caption" color="#334155">
                    Last Heartbeat: {formatDateTime(selectedActivity?.lastHeartbeatAt || selectedActivity?.lastActivityAt || selectedActivity?.startedAt)}
                  </AppText>
                ) : null}
                <AppText variant="caption" color="#334155">
                  Logged In Status: {selectedActivity && isLive(selectedActivity) ? 'LIVE' : 'INACTIVE'}
                </AppText>
                <AppText variant="caption" color="#334155">
                  Last Active: {formatRelative(selectedActivity?.lastActivityAt || selectedActivity?.lastViewedAt || selectedActivity?.lastHeartbeatAt || selectedActivity?.updatedAt)}
                </AppText>
              </View>

              {/* Section 4: Event History Timeline */}
              {(activeTab === 'SEARCH' || activeTab === 'VISIT_MODAL') ? (
                <View style={styles.sectionBox}>
                  <AppText variant="caption" color={MAROON} style={styles.sectionTitle}>
                    EVENT HISTORY TIMELINE
                  </AppText>
                  {eventsLoading ? (
                    <ActivityIndicator size="small" color={MAROON} />
                  ) : events.length === 0 ? (
                    <AppText variant="caption" color="#64748B">
                      No events recorded yet.
                    </AppText>
                  ) : (
                    <View style={styles.timelineWrap}>
                      {events.map((ev, idx) => (
                        <View key={String(ev.id ?? idx)} style={styles.timelineItem}>
                          <View style={styles.timelineDot} />
                          <View style={{ flex: 1 }}>
                            <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }}>
                              {humanizeEventType(ev.eventType)}
                            </AppText>
                            <AppText variant="caption" color="#64748B" style={{ fontSize: 11 }}>
                              {formatDateTime(ev.createdAt)}
                            </AppText>
                            {ev.fieldName ? (
                              <AppText variant="caption" color="#334155" style={{ fontSize: 11.5 }}>
                                {ev.fieldName}: {String(ev.oldValue ?? '—')} → {String(ev.newValue ?? '—')}
                              </AppText>
                            ) : null}
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ) : null}
            </ScrollView>

            <View style={[styles.modalFooter, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
              <AppText variant="caption" color="#64748B" style={{ flex: 1, fontSize: 11.5 }}>
                {selectedActivity && isAck(selectedActivity)
                  ? `Acknowledged ${formatDateTime(selectedActivity.acknowledgedAt)}`
                  : 'Awaiting acknowledgement'}
              </AppText>
              <Pressable onPress={() => setSelectedActivity(null)} style={styles.detailBtn}>
                <AppText variant="caption" color="#334155" style={{ fontWeight: '700' }}>
                  Close
                </AppText>
              </Pressable>
              {canAcknowledge && selectedActivity && !isAck(selectedActivity) ? (
                <Pressable
                  disabled={acknowledgingId === selectedActivity.id}
                  onPress={() => void handleAcknowledge(selectedActivity)}
                  style={styles.ackBtn}>
                  <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>
                    {acknowledgingId === selectedActivity.id ? 'Saving…' : 'Acknowledge'}
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function AdminCustomerViewingTrackerScreen() {
  return (
    <RoleGuard screenName="AdminCustomerViewingTracker">
      <AdminCustomerViewingTracker />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAFAFA' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: { fontSize: 19, fontWeight: '800' },
  alertBadge: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: MAROON,
    borderColor: MAROON,
  },
  tabSubtitle: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 8,
    fontSize: 11.5,
  },
  metricsRow: {
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  metricCard: {
    minWidth: 124,
    minHeight: 62,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  metricLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  metricValue: { fontWeight: '800', marginTop: 2, fontSize: 20 },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 42,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 13,
    color: '#0F172A',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  filterChipActive: {
    backgroundColor: MAROON,
    borderColor: MAROON,
  },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  listContent: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FDF2F4',
    borderWidth: 1,
    borderColor: '#F3D0D8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '800', fontSize: 13 },
  customerName: { fontSize: 14.5, fontWeight: '800' },
  pillCol: { alignItems: 'flex-end', gap: 4 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  livePill: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  inactivePill: { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' },
  ackPill: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  unackPill: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  summaryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  ackBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: MAROON,
  },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 20 },
  loadMoreBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    marginTop: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalBody: { padding: 16, gap: 12 },
  sectionBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  sectionTitle: { fontWeight: '800', fontSize: 10.5, letterSpacing: 0.5, marginBottom: 4 },
  timelineWrap: {
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(122,27,46,0.25)',
    paddingLeft: 12,
    gap: 10,
  },
  timelineItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: MAROON,
    marginLeft: -17,
    marginTop: 4,
  },
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
});

export default AdminCustomerViewingTrackerScreen;

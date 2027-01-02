import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { apiGet } from '../api/client';
import { getPmsAdminRecords } from '../api/pmsAdmin';
import { sessionStore } from '../api/auth';
import { AppText, Icon } from '../components';
import { RoleGuard } from '../components/RoleGuard';
import { canAccessAdminScreen, normalizeUserRole } from '../utils/pmsAccess';

type HistoryEvent = {
  id?: string | number;
  propertyId?: string | number;
  property_id?: string | number;
  rentPropertyId?: string | number;
  mediaId?: string | number;
  action?: string;
  eventType?: string;
  status?: string;
  newStatus?: string;
  note?: string;
  remarks?: string;
  description?: string;
  comments?: string;
  actionBy?: string;
  officerName?: string;
  reviewedBy?: string;
  officerEmail?: string;
  role?: string;
  createdAt?: string;
  actionAt?: string;
  reviewedAt?: string;
  updatedAt?: string;
};

type TrackerPropertyRow = {
  key: string;
  propertyId: string;
  propertyType: 'RENT' | 'LEASE' | 'PROPERTY';
  title: string;
  location: string;
  status: string;
  officers: string[];
  events: HistoryEvent[];
  totalDurationMs: number | null;
};

function toArray(payload: unknown): any[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>;
    if (Array.isArray(rec.data)) return rec.data;
    if (Array.isArray(rec.content)) return rec.content;
    if (Array.isArray(rec.items)) return rec.items;
    if (Array.isArray(rec.history)) return rec.history;
  }
  return [];
}

function getEventTime(event: HistoryEvent): number {
  const raw = event.createdAt ?? event.actionAt ?? event.reviewedAt ?? event.updatedAt ?? '';
  const ts = raw ? new Date(raw).getTime() : NaN;
  return Number.isFinite(ts) ? ts : 0;
}

function getEventOfficer(event: HistoryEvent): string {
  const raw = event.actionBy ?? event.officerEmail ?? event.officerName ?? event.reviewedBy ?? '';
  return String(raw).trim();
}

function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return 'No history recorded';
  if (ms < 60_000) return 'Less than 1m';
  const totalMinutes = Math.floor(ms / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes}m`);
  return parts.join(' ');
}

function formatTimestamp(raw?: string): string {
  if (!raw) return '—';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return String(raw);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getPropertyStatus(prop: any): string {
  if (prop?.published === true) return 'PUBLISHED';
  if (prop?.approvalStatus && String(prop.approvalStatus).trim()) {
    return String(prop.approvalStatus).replace(/_/g, ' ').toUpperCase();
  }
  if (prop?.verified === true) return 'VERIFIED';
  if (prop?.submittedForVerification === true) return 'SUBMITTED FOR VERIFICATION';
  const fallback = prop?.publicationStatus ?? prop?.verificationStatus ?? prop?.status;
  return fallback ? String(fallback).replace(/_/g, ' ').toUpperCase() : 'PENDING';
}

function getStatusColors(status: string): { bg: string; text: string } {
  const s = status.toUpperCase();
  if (s === 'PUBLISHED' || s === 'APPROVED' || s === 'VERIFIED') {
    return { bg: '#DCFCE7', text: '#15803D' };
  }
  if (s.includes('REJECT') || s.includes('CHANGE')) {
    return { bg: '#FEE2E2', text: '#B91C1C' };
  }
  if (s === 'PENDING') {
    return { bg: '#FEF3C7', text: '#B45309' };
  }
  if (s.includes('SUBMITTED')) {
    return { bg: '#F1F5F9', text: '#334155' };
  }
  return { bg: '#F1F5F9', text: '#475569' };
}

export function AdminPropertyReviewTrackerScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const role = normalizeUserRole(sessionStore.getUser()?.role);

  const [rows, setRows] = useState<TrackerPropertyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedRow, setSelectedRow] = useState<TrackerPropertyRow | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [historyRes, rentRes, leaseRes] = await Promise.allSettled([
        apiGet<unknown>('/admin/property-review-history'),
        apiGet<unknown>('/admin/properties/rent?page=0&size=100'),
        apiGet<unknown>('/admin/properties/lease?page=0&size=100'),
      ]);

      const historyList: HistoryEvent[] =
        historyRes.status === 'fulfilled' ? toArray(historyRes.value) : [];

      const eventsByProp = new Map<string, HistoryEvent[]>();
      historyList.forEach(ev => {
        const pid = String(ev.propertyId ?? ev.property_id ?? ev.rentPropertyId ?? '').trim();
        if (!pid) return;
        const arr = eventsByProp.get(pid) ?? [];
        arr.push(ev);
        eventsByProp.set(pid, arr);
      });

      const merged = new Map<string, TrackerPropertyRow>();

      const addProperties = (list: any[], type: 'RENT' | 'LEASE') => {
        list.forEach(prop => {
          const pid = String(prop?.id ?? prop?.propertyId ?? prop?.property_id ?? '').trim();
          if (!pid) return;
          const evs = (eventsByProp.get(pid) ?? [])
            .slice()
            .sort((a, b) => getEventTime(a) - getEventTime(b));
          const officers = Array.from(
            new Set(evs.map(getEventOfficer).filter(Boolean)),
          );
          let totalDurationMs: number | null = null;
          if (evs.length >= 2) {
            const first = getEventTime(evs[0]);
            const last = getEventTime(evs[evs.length - 1]);
            if (first > 0 && last >= first) totalDurationMs = last - first;
          } else if (evs.length === 1) {
            totalDurationMs = 0;
          }
          const location = [prop?.area, prop?.city].filter(Boolean).join(', ');
          const rawStatus = getPropertyStatus(prop);
          merged.set(`${type}-${pid}`, {
            key: `${type}-${pid}`,
            propertyId: pid,
            propertyType: type,
            title: String(
              prop?.propertyTitle ||
                prop?.propertyName ||
                prop?.title ||
                prop?.name ||
                `Property #${pid}`,
            ),
            location,
            status: rawStatus,
            officers,
            events: evs,
            totalDurationMs,
          });
        });
      };

      if (rentRes.status === 'fulfilled') addProperties(toArray(rentRes.value), 'RENT');
      if (leaseRes.status === 'fulfilled') addProperties(toArray(leaseRes.value), 'LEASE');

      // Fallback only if both property APIs returned empty
      if (merged.size === 0) {
        const [fallbackRent, fallbackLease] = await Promise.allSettled([
          getPmsAdminRecords('rent'),
          getPmsAdminRecords('lease'),
        ]);
        if (fallbackRent.status === 'fulfilled') addProperties(toArray(fallbackRent.value), 'RENT');
        if (fallbackLease.status === 'fulfilled') addProperties(toArray(fallbackLease.value), 'LEASE');
      }

      const sortedRows = Array.from(merged.values()).sort(
        (a, b) => Number(b.propertyId || 0) - Number(a.propertyId || 0),
      );
      setRows(sortedRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load property review tracker.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData]),
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      r =>
        r.propertyId.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.officers.some(o => o.toLowerCase().includes(q)),
    );
  }, [rows, search]);

  return (
    <RoleGuard
      allowed={canAccessAdminScreen(role, 'AdminPropertyReviewTracker')}
      title="Access Restricted"
      message="You do not have permission to view the Property Review Tracker.">
      <View style={styles.container}>
        {/* Unified Curved Navy Header */}
        <View
          style={{
            backgroundColor: '#17365D',
            paddingTop: Math.max(insets.top, 28) + 8,
            paddingBottom: 16,
            paddingHorizontal: 16,
            borderBottomLeftRadius: 24,
            borderBottomRightRadius: 24,
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable
              onPress={() => navigation.goBack()}
              hitSlop={8}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.16)',
              }}
              accessibilityRole="button"
              accessibilityLabel="Go back">
              <Icon name="chevronLeft" size={16} color="#FFFFFF" />
              <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700', fontSize: 13 }}>
                Back
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => loadData(true)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              accessibilityRole="button"
              accessibilityLabel="Refresh property review tracker">
              <Icon name="refresh" size={16} color="#0F172A" />
            </Pressable>
          </View>
          <View style={{ marginTop: 12 }}>
            <AppText
              variant="caption"
              color="#CBD5E1"
              style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.9 }}>
              REVIEW TRACKER
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <AppText variant="h2" color="#FFFFFF" style={{ fontWeight: '800' }}>
                Property Review Tracker
              </AppText>
              <View
                style={{
                  backgroundColor: 'rgba(255,255,255,0.18)',
                  paddingHorizontal: 9,
                  paddingVertical: 2,
                  borderRadius: 999,
                }}>
                <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '800', fontSize: 12 }}>
                  {filteredRows.length}
                </AppText>
              </View>
            </View>
          </View>
        </View>

        {/* Search & Count */}
        <View style={styles.searchSection}>
          <View style={styles.searchBox}>
            <Icon name="search" size={16} color="#94A3B8" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search property ID or name"
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
            />
          </View>
          <AppText variant="caption" color="#475569" style={{ marginTop: 8 }}>
            Total Properties:{' '}
            <AppText variant="caption" color="#0F172A" style={{ fontWeight: '800' }}>
              {filteredRows.length}
            </AppText>
          </AppText>
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color="#2563EB" />
            <AppText variant="caption" color="#64748B" style={{ marginTop: 10 }}>
              Loading property review history…
            </AppText>
          </View>
        ) : error ? (
          <View style={styles.centered}>
            <AppText variant="body" color="#B91C1C" align="center">
              {error}
            </AppText>
            <Pressable onPress={() => loadData(false)} style={[styles.refreshBtn, { marginTop: 12 }]}>
              <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }}>
                Retry
              </AppText>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={{
              padding: 16,
              paddingBottom: insets.bottom + 24,
              gap: 12,
            }}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} tintColor="#2563EB" />
            }>
            {filteredRows.length === 0 ? (
              <View style={styles.emptyCard}>
                <AppText variant="body" color="#64748B">
                  No matching properties found.
                </AppText>
              </View>
            ) : (
              filteredRows.map((row, index) => {
                const badge = getStatusColors(row.status);
                const durationLabel = formatDuration(row.totalDurationMs);
                return (
                  <View key={row.key} style={styles.card}>
                    <View style={styles.cardTopRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        <AppText variant="caption" color="#94A3B8" style={{ fontWeight: '700' }}>
                          {index + 1}.
                        </AppText>
                        <AppText variant="label" color="#0F172A" style={{ fontWeight: '800' }}>
                          #{row.propertyId}
                        </AppText>
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                        <AppText
                          variant="caption"
                          color={badge.text}
                          style={{ fontSize: 10, fontWeight: '800' }}>
                          {row.status}
                        </AppText>
                      </View>
                    </View>

                    <AppText variant="body" color="#0F172A" style={{ fontWeight: '700', marginTop: 6 }}>
                      {row.title}
                    </AppText>
                    {row.location ? (
                      <AppText variant="caption" color="#64748B" style={{ marginTop: 2 }}>
                        {row.location}
                      </AppText>
                    ) : null}

                    <View style={styles.metaBlock}>
                      <AppText variant="caption" color="#94A3B8" style={styles.metaLabel}>
                        OFFICERS INVOLVED
                      </AppText>
                      <AppText variant="caption" color={row.officers.length ? '#334155' : '#94A3B8'}>
                        {row.officers.length > 0 ? row.officers.join(', ') : 'Not recorded'}
                      </AppText>
                    </View>

                    <View style={styles.cardFooter}>
                      <View style={styles.durationPill}>
                        <Icon name="clock" size={12} color="#1D4ED8" />
                        <AppText variant="caption" color="#1D4ED8" style={{ fontWeight: '700', fontSize: 11 }}>
                          {durationLabel}
                        </AppText>
                      </View>
                      <Pressable
                        onPress={() => setSelectedRow(row)}
                        style={styles.viewHistoryBtn}
                        accessibilityRole="button">
                        <Icon name="eye" size={13} color="#FFFFFF" />
                        <AppText variant="caption" color="#FFFFFF" numberOfLines={1} style={{ fontWeight: '700' }}>
                          View History
                        </AppText>
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
            <View
              style={{
                backgroundColor: '#FFFBEB',
                borderWidth: 1,
                borderColor: '#FDE68A',
                borderRadius: 10,
                padding: 12,
                marginTop: 4,
              }}>
              <AppText variant="caption" color="#92400E" style={{ fontSize: 11.5, lineHeight: 17 }}>
                Note: Total duration and days between actions are calculated from recorded review timestamps. They do not represent actual officer working hours.
              </AppText>
            </View>
          </ScrollView>
        )}

        {/* Review History Timeline Modal */}
        <Modal
          visible={selectedRow !== null}
          transparent
          animationType="slide"
          onRequestClose={() => setSelectedRow(null)}>
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 12 }]}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <AppText variant="h3" color="#0F172A" style={{ fontWeight: '800' }}>
                    Property Review History
                  </AppText>
                  <AppText variant="caption" color="#64748B">
                    {selectedRow?.title} · Property #{selectedRow?.propertyId}
                  </AppText>
                </View>
                <Pressable onPress={() => setSelectedRow(null)} style={{ padding: 6 }}>
                  <Icon name="x" size={20} color="#475569" />
                </Pressable>
              </View>

              {(() => {
                const allEvents = selectedRow?.events ?? [];
                const propertyEvents = allEvents.filter(ev => ev.mediaId === undefined || ev.mediaId === null || String(ev.mediaId).trim() === '');
                const mediaGroups = new Map<string, HistoryEvent[]>();
                allEvents.forEach(ev => {
                  if (ev.mediaId === undefined || ev.mediaId === null || String(ev.mediaId).trim() === '') return;
                  const mid = String(ev.mediaId).trim();
                  const arr = mediaGroups.get(mid) ?? [];
                  arr.push(ev);
                  mediaGroups.set(mid, arr);
                });
                const renderEventRow = (ev: HistoryEvent, idx: number, list: HistoryEvent[], accentColor: string) => {
                  const prevTime = idx > 0 ? getEventTime(list[idx - 1]) : 0;
                  const currTime = getEventTime(ev);
                  const stepMs = idx > 0 && prevTime > 0 && currTime >= prevTime ? currTime - prevTime : null;
                  const officer = getEventOfficer(ev) || 'System';
                  const note = ev.note ?? ev.remarks ?? ev.description ?? ev.comments;
                  const title = String(ev.action ?? ev.eventType ?? ev.newStatus ?? ev.status ?? 'Updated')
                    .replace(/_/g, ' ');
                  return (
                    <View key={`${ev.id ?? idx}`} style={[styles.timelineItem, { borderLeftColor: accentColor }]}>
                      <View style={styles.timelineHeader}>
                        <AppText variant="label" color="#0F172A" style={{ fontWeight: '700', flex: 1 }}>
                          {title}
                        </AppText>
                        {stepMs !== null ? (
                          <AppText variant="caption" color={accentColor} style={{ fontSize: 10, fontWeight: '700' }}>
                            +{formatDuration(stepMs)}
                          </AppText>
                        ) : null}
                      </View>
                      <AppText variant="caption" color="#64748B" style={{ marginTop: 2 }}>
                        {formatTimestamp(ev.createdAt ?? ev.actionAt ?? ev.reviewedAt ?? ev.updatedAt)}
                      </AppText>
                      <AppText variant="caption" color="#334155" style={{ marginTop: 4, fontWeight: '600' }}>
                        {officer}
                        {ev.role ? ` (${ev.role})` : ''}
                      </AppText>
                      {note ? (
                        <AppText variant="caption" color="#475569" style={{ marginTop: 4 }}>
                          {String(note)}
                        </AppText>
                      ) : null}
                    </View>
                  );
                };

                return (
                  <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
                    {/* 3 Summary Metric Cards */}
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <View style={{ flex: 1, backgroundColor: '#EFF6FF', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#BFDBFE' }}>
                        <AppText variant="caption" color="#64748B" style={{ fontSize: 10 }}>
                          Property review duration
                        </AppText>
                        <AppText variant="label" color="#1D4ED8" style={{ fontWeight: '800', marginTop: 2 }}>
                          {formatDuration(selectedRow?.totalDurationMs ?? null)}
                        </AppText>
                      </View>
                      <View style={{ flex: 1, backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E2E8F0' }}>
                        <AppText variant="caption" color="#64748B" style={{ fontSize: 10 }}>
                          Officers involved
                        </AppText>
                        <AppText variant="label" color="#0F172A" style={{ fontWeight: '800', marginTop: 2 }}>
                          {selectedRow?.officers.length ?? 0}
                        </AppText>
                      </View>
                      <View style={{ flex: 1, backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E2E8F0' }}>
                        <AppText variant="caption" color="#64748B" style={{ fontSize: 10 }}>
                          Total recorded actions
                        </AppText>
                        <AppText variant="label" color="#0F172A" style={{ fontWeight: '800', marginTop: 2 }}>
                          {allEvents.length}
                        </AppText>
                      </View>
                    </View>

                    {allEvents.length === 0 ? (
                      <AppText variant="body" color="#64748B" align="center" style={{ paddingVertical: 24 }}>
                        No review history has been recorded for this property.
                      </AppText>
                    ) : (
                      <>
                        {/* Section 1: Property Review History */}
                        <View style={{ gap: 8 }}>
                          <AppText variant="label" color="#0F172A" style={{ fontWeight: '800' }}>
                            Property Review History
                          </AppText>
                          {propertyEvents.length === 0 ? (
                            <AppText variant="caption" color="#94A3B8">
                              No property-level review events recorded.
                            </AppText>
                          ) : (
                            propertyEvents.map((ev, idx) => renderEventRow(ev, idx, propertyEvents, '#2563EB'))
                          )}
                        </View>

                        {/* Section 2: Per-Media Review History */}
                        {Array.from(mediaGroups.entries()).map(([mid, list]) => {
                          const sorted = list.slice().sort((a, b) => getEventTime(a) - getEventTime(b));
                          let mediaDur: number | null = null;
                          if (sorted.length >= 2) {
                            const f = getEventTime(sorted[0]);
                            const l = getEventTime(sorted[sorted.length - 1]);
                            if (f > 0 && l >= f) mediaDur = l - f;
                          } else if (sorted.length === 1) {
                            mediaDur = 0;
                          }
                          return (
                            <View key={`media-${mid}`} style={{ gap: 8, marginTop: 4 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                                <AppText variant="label" color="#0F172A" style={{ fontWeight: '800' }}>
                                  Media #{mid} Review History
                                </AppText>
                                <View style={styles.mediaBadge}>
                                  <AppText variant="caption" color="#7C3AED" style={{ fontSize: 10, fontWeight: '700' }}>
                                    Media duration: {formatDuration(mediaDur)}
                                  </AppText>
                                </View>
                              </View>
                              {sorted.map((ev, idx) => renderEventRow(ev, idx, sorted, '#7C3AED'))}
                            </View>
                          );
                        })}
                      </>
                    )}
                  </ScrollView>
                );
              })()}

              <View
                style={{
                  paddingHorizontal: 16,
                  paddingTop: 10,
                  borderTopWidth: 1,
                  borderTopColor: '#E2E8F0',
                  alignItems: 'flex-end',
                }}>
                <Pressable
                  onPress={() => setSelectedRow(null)}
                  style={{
                    paddingHorizontal: 18,
                    paddingVertical: 9,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: '#CBD5E1',
                    backgroundColor: '#FFFFFF',
                  }}>
                  <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }}>
                    Close
                  </AppText>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  searchSection: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    backgroundColor: '#F8FAFC',
  },
  searchInput: { flex: 1, fontSize: 13, color: '#0F172A' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  metaBlock: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  metaLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5, marginBottom: 2 },
  cardFooter: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  durationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  viewHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#940106',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '82%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  timelineItem: {
    borderLeftWidth: 2,
    borderLeftColor: '#2563EB',
    paddingLeft: 12,
    paddingVertical: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
  },
  timelineHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  mediaBadge: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
});

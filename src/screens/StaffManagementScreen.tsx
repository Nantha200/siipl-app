import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import {
  createPmsUser,
  deletePmsUser,
  disablePmsUser,
  enablePmsUser,
  listPmsUsers,
  resetPmsUserPassword,
  updatePmsUser,
  type StaffUser,
} from '../api/staff';

const MAROON = '#7A1B2E';
const ROLES = [
  'ADMIN',
  'SUPER_ADMIN',
  'COMPANY_REAL_ESTATE_AGENT',
  'COMPANY_FIELD_OFFICER',
  'COMPANY_COMPLIANCE_OFFICER',
  'FREELANCER',
  'PROPERTY_MANAGER',
] as const;
type AllowedRole = (typeof ROLES)[number];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getInitials(name?: string): string {
  const parts = String(name || 'S').trim().split(/\s+/);
  return ((parts[0]?.[0] || 'S') + (parts[1]?.[0] || '')).toUpperCase();
}

function isConstraintError(err: any): boolean {
  const status = err?.status ?? err?.response?.status;
  const msg = String(err?.message ?? err?.response?.data?.message ?? '').toLowerCase();
  return (
    status === 409 ||
    msg.includes('foreign key') ||
    msg.includes('constraint') ||
    msg.includes('assigned') ||
    msg.includes('referenced')
  );
}

function StaffManagementContent() {
  const nav = useNavigation();
  const insets = useSafeAreaInsets();
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | AllowedRole>('ALL');

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<StaffUser | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AllowedRole>('COMPANY_REAL_ESTATE_AGENT');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changePassword, setChangePassword] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reset Password modal
  const [resetTarget, setResetTarget] = useState<StaffUser | null>(null);
  const [newPass, setNewPass] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmNewPass, setShowConfirmNewPass] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<StaffUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | number | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', e => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const loadUsers = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const list = await listPmsUsers();
      setUsers(list);
    } catch (err) {
      Alert.alert(
        'Load failed',
        err instanceof Error ? err.message : 'Unable to fetch staff list.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadUsers(false);
    }, [loadUsers]),
  );

  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter(u => u.enabled).length;
    const disabled = total - active;
    const staffCount = users.filter(u => u.role === 'STAFF').length;
    const pmsAdminCount = users.filter(u => u.role === 'PMS_ADMIN').length;
    return { total, active, disabled, staffCount, pmsAdminCount };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter(u => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [roleFilter, searchQuery, users]);

  const openAddModal = () => {
    setEditingUser(null);
    setFullName('');
    setEmail('');
    setRole('COMPANY_REAL_ESTATE_AGENT');
    setPassword('');
    setConfirmPassword('');
    setChangePassword(false);
    setShowPass(false);
    setShowConfirmPass(false);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (u: StaffUser) => {
    setEditingUser(u);
    setFullName(u.fullName);
    setEmail(u.email);
    setRole((ROLES.includes(u.role as AllowedRole) ? u.role : 'COMPANY_REAL_ESTATE_AGENT') as AllowedRole);
    setPassword('');
    setConfirmPassword('');
    setChangePassword(false);
    setShowPass(false);
    setShowConfirmPass(false);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveForm = async () => {
    setFormError(null);
    if (!fullName.trim()) {
      setFormError('Full name is required.');
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (!editingUser) {
      if (password.length < 12) {
        setFormError('Password must be at least 12 characters.');
        return;
      }
    } else if (changePassword) {
      if (password.length < 12) {
        setFormError('New password must be at least 12 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Passwords do not match.');
        return;
      }
    }

    setSaving(true);
    try {
      if (!editingUser) {
        await createPmsUser({ fullName, email, password, role });
      } else {
        await updatePmsUser(editingUser.id, { fullName, email, role });
        if (changePassword && password) {
          await resetPmsUserPassword(editingUser.id, {
            newPassword: password,
            confirmPassword,
          });
        }
      }
      setFormOpen(false);
      await loadUsers(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    setResetError(null);
    if (newPass.length < 12) {
      setResetError('New password must be at least 12 characters.');
      return;
    }
    if (newPass !== confirmNewPass) {
      setResetError('Passwords do not match.');
      return;
    }
    setResetting(true);
    try {
      await resetPmsUserPassword(resetTarget.id, {
        newPassword: newPass,
        confirmPassword: confirmNewPass,
      });
      setResetTarget(null);
      Alert.alert('Password Updated', 'Staff password has been reset successfully.');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setResetting(false);
    }
  };

  const handleToggleEnabled = async (u: StaffUser) => {
    setTogglingId(u.id);
    try {
      if (u.enabled) await disablePmsUser(u.id);
      else await enablePmsUser(u.id);
      await loadUsers(true);
    } catch (err) {
      Alert.alert('Update failed', err instanceof Error ? err.message : 'Unable to change status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deletePmsUser(deleteTarget.id);
      setDeleteTarget(null);
      await loadUsers(true);
    } catch (err: any) {
      setDeleteTarget(null);
      if (isConstraintError(err)) {
        Alert.alert(
          'Cannot Delete User',
          "Cannot delete this user because they have assigned records. Please use 'Disable' instead to revoke account access.",
        );
      } else {
        Alert.alert(
          'Delete failed',
          err instanceof Error ? err.message : 'Unable to delete staff member.',
        );
      }
    } finally {
      setDeleting(false);
    }
  };

  const renderCard = ({ item }: { item: StaffUser }) => {
    const isProtected = item.role === 'ADMIN' || item.role === 'SUPER_ADMIN';
    const isAdminRole = isProtected;
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.avatar}>
            <AppText variant="caption" color={MAROON} style={styles.avatarText}>
              {getInitials(item.fullName)}
            </AppText>
          </View>
          <View style={{ flex: 1, marginRight: 8 }}>
            <AppText variant="label" color="#0F172A" style={styles.name} numberOfLines={1}>
              {item.fullName}
            </AppText>
            <AppText variant="caption" color="#64748B" numberOfLines={1}>
              {item.email}
            </AppText>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <View style={[styles.badge, isAdminRole ? styles.adminBadge : styles.staffBadge]}>
              <AppText variant="caption" style={{ fontSize: 10, fontWeight: '800', color: isAdminRole ? '#6D28D9' : '#1D4ED8' }}>
                {item.role}
              </AppText>
            </View>
            <View style={[styles.badge, item.enabled ? styles.activeBadge : styles.disabledBadge]}>
              <AppText variant="caption" style={{ fontSize: 10, fontWeight: '800', color: item.enabled ? '#047857' : '#B91C1C' }}>
                {item.enabled ? 'Active' : 'Disabled'}
              </AppText>
            </View>
          </View>
        </View>

        <View style={styles.actionRow}>
          {isProtected ? (
            <View style={[styles.badge, { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5 }]}>
              <Icon name="shield" size={12} color="#475569" />
              <AppText variant="caption" color="#475569" style={{ fontSize: 11.5, fontWeight: '700' }}>
                Protected
              </AppText>
            </View>
          ) : (
            <>
              <Pressable style={styles.outlineBtn} onPress={() => openEditModal(item)}>
                <AppText variant="caption" color="#334155" style={styles.btnText}>Edit</AppText>
              </Pressable>
              <Pressable
                style={styles.outlineBtn}
                onPress={() => {
                  setResetTarget(item);
                  setNewPass('');
                  setConfirmNewPass('');
                  setShowNewPass(false);
                  setShowConfirmNewPass(false);
                  setResetError(null);
                }}>
                <AppText variant="caption" color="#334155" style={styles.btnText}>Reset Password</AppText>
              </Pressable>
              <Pressable
                style={styles.outlineBtn}
                disabled={togglingId === item.id}
                onPress={() => void handleToggleEnabled(item)}>
                <AppText variant="caption" color={item.enabled ? '#B45309' : '#047857'} style={styles.btnText}>
                  {item.enabled ? 'Disable' : 'Enable'}
                </AppText>
              </Pressable>
              <Pressable style={styles.deleteBtn} onPress={() => setDeleteTarget(item)}>
                <Icon name="trash" size={14} color="#DC2626" />
              </Pressable>
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      {/* Unified Responsive Curved Navy Header */}
      <View
        style={{
          backgroundColor: '#17365D',
          paddingTop: Math.max(insets.top, 28) + 10,
          paddingBottom: 16,
          paddingHorizontal: 16,
          borderBottomLeftRadius: 24,
          borderBottomRightRadius: 24,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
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
            }}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Icon name="chevronLeft" size={16} color="#FFFFFF" />
            <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700', fontSize: 13 }}>
              Back
            </AppText>
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable onPress={() => void loadUsers(true)} style={styles.refreshBtn}>
              {refreshing ? (
                <ActivityIndicator size="small" color={MAROON} />
              ) : (
                <Icon name="refresh" size={16} color={MAROON} />
              )}
            </Pressable>
            <Pressable onPress={openAddModal} style={styles.addBtn}>
              <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '800', fontSize: 12.5 }}>
                + Add Staff
              </AppText>
            </Pressable>
          </View>
        </View>
        <AppText variant="h2" color="#FFFFFF" style={[styles.headerTitle, { marginTop: 10 }]} numberOfLines={1}>
          Staff Management
        </AppText>
      </View>

      {/* Summary Metrics */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0, minHeight: 74 }}
        contentContainerStyle={styles.metricsRow}>
        {[
          { label: 'TOTAL STAFF', value: stats.total, color: '#0F172A' },
          { label: 'ACTIVE', value: stats.active, color: '#047857' },
          { label: 'DISABLED', value: stats.disabled, color: '#B91C1C' },
          { label: 'STAFF', value: stats.staffCount, color: '#1D4ED8' },
          { label: 'PMS_ADMIN', value: stats.pmsAdminCount, color: '#6D28D9' },
        ].map(m => (
          <View key={m.label} style={styles.metricCard}>
            <AppText variant="caption" color="#64748B" style={styles.metricLabel}>
              {m.label}
            </AppText>
            <AppText variant="h2" color={m.color} style={styles.metricValue}>
              {m.value}
            </AppText>
          </View>
        ))}
      </ScrollView>

      {/* Search & Role Filter */}
      <View style={styles.filterWrap}>
        <View style={styles.searchBox}>
          <Icon name="search" size={16} color="#94A3B8" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by full name or email..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginTop: 8, paddingRight: 8 }}>
          {(['ALL', ...ROLES] as const).map(r => {
            const active = roleFilter === r;
            return (
              <Pressable
                key={r}
                onPress={() => setRoleFilter(r)}
                style={[styles.chip, active && styles.chipActive]}>
                <AppText variant="caption" color={active ? '#FFFFFF' : '#475569'} style={{ fontWeight: '700', fontSize: 12 }}>
                  {r}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={MAROON} />
        </View>
      ) : (
        <FlatList
          data={filteredUsers}
          keyExtractor={item => String(item.id)}
          renderItem={renderCard}
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadUsers(true)}
              tintColor={MAROON}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <AppText variant="caption" color="#64748B">
                No staff members found.
              </AppText>
            </View>
          }
        />
      )}

      {/* Add / Edit Staff Modal */}
      <Modal visible={formOpen} transparent animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.modalCard, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHeader}>
              <AppText variant="h3" color="#0F172A">
                {editingUser ? 'Edit Staff' : 'Add Staff'}
              </AppText>
              <Pressable onPress={() => setFormOpen(false)} hitSlop={8}>
                <Icon name="x" size={20} color="#64748B" />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.modalBody,
                { paddingBottom: keyboardHeight > 0 ? keyboardHeight + 40 : 24 },
              ]}>
              {formError ? (
                <AppText variant="caption" color="#DC2626" style={{ fontWeight: '700' }}>
                  {formError}
                </AppText>
              ) : null}

              <AppText variant="caption" color="#334155" style={styles.label}>Full Name *</AppText>
              <TextInput style={styles.input} value={fullName} onChangeText={setFullName} placeholder="e.g. Arun Kumar" placeholderTextColor="#94A3B8" />

              <AppText variant="caption" color="#334155" style={styles.label}>Email *</AppText>
              <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="arun@example.com" placeholderTextColor="#94A3B8" autoCapitalize="none" keyboardType="email-address" />

              <AppText variant="caption" color="#334155" style={styles.label}>Role</AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {ROLES.map(r => (
                  <Pressable
                    key={r}
                    onPress={() => setRole(r)}
                    style={[styles.chip, role === r && styles.chipActive]}>
                    <AppText variant="caption" color={role === r ? '#FFFFFF' : '#334155'} style={{ fontWeight: '700', fontSize: 11.5 }}>
                      {r}
                    </AppText>
                  </Pressable>
                ))}
              </View>

              {editingUser ? (
                <Pressable
                  onPress={() => setChangePassword(v => !v)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
                  <View style={[styles.checkbox, changePassword && styles.checkboxChecked]}>
                    {changePassword ? <AppText variant="caption" color="#FFFFFF" style={{ fontSize: 11, fontWeight: '800' }}>✓</AppText> : null}
                  </View>
                  <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }}>
                    Change Password (optional)
                  </AppText>
                </Pressable>
              ) : null}

              {(!editingUser || changePassword) ? (
                <>
                  <AppText variant="caption" color="#334155" style={styles.label}>
                    {editingUser ? 'New Password *' : 'Password *'}
                  </AppText>
                  <View style={styles.passRow}>
                    <TextInput
                      style={styles.passInput}
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Min 12 characters"
                      placeholderTextColor="#94A3B8"
                      secureTextEntry={!showPass}
                      autoCapitalize="none"
                    />
                    <Pressable onPress={() => setShowPass(v => !v)} hitSlop={8}>
                      <Icon name={showPass ? 'eyeOff' : 'eye'} size={18} color="#64748B" />
                    </Pressable>
                  </View>
                  <AppText variant="caption" color="#64748B" style={{ fontSize: 11 }}>
                    Min 12 characters (include uppercase, number &amp; symbol).
                  </AppText>
                </>
              ) : null}

              {editingUser && changePassword ? (
                <>
                  <AppText variant="caption" color="#334155" style={styles.label}>Confirm New Password *</AppText>
                  <View style={styles.passRow}>
                    <TextInput
                      style={styles.passInput}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      placeholder="Repeat password"
                      placeholderTextColor="#94A3B8"
                      secureTextEntry={!showConfirmPass}
                      autoCapitalize="none"
                    />
                    <Pressable onPress={() => setShowConfirmPass(v => !v)} hitSlop={8}>
                      <Icon name={showConfirmPass ? 'eyeOff' : 'eye'} size={18} color="#64748B" />
                    </Pressable>
                  </View>
                </>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable style={[styles.outlineBtn, { flex: 1, alignItems: 'center' }]} onPress={() => setFormOpen(false)}>
                  <AppText variant="caption" color="#334155" style={styles.btnText}>Cancel</AppText>
                </Pressable>
                <Pressable
                  disabled={saving}
                  style={[styles.primaryBtn, { flex: 1, alignItems: 'center', opacity: saving ? 0.6 : 1 }]}
                  onPress={() => void handleSaveForm()}>
                  <AppText variant="caption" color="#FFFFFF" style={styles.btnText}>
                    {saving ? 'Saving…' : editingUser ? 'Save Changes' : 'Create Staff'}
                  </AppText>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reset Password Modal */}
      <Modal visible={Boolean(resetTarget)} transparent animationType="fade" onRequestClose={() => setResetTarget(null)}>
        <KeyboardAvoidingView style={styles.backdropCenter} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.dialogCard}>
            <AppText variant="h3" color="#0F172A">Reset Password</AppText>
            <AppText variant="caption" color="#64748B">{resetTarget?.email}</AppText>
            {resetError ? <AppText variant="caption" color="#DC2626" style={{ fontWeight: '700' }}>{resetError}</AppText> : null}
            <View style={styles.passRow}>
              <TextInput
                style={styles.passInput}
                value={newPass}
                onChangeText={setNewPass}
                placeholder="New password (min 12 chars)"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showNewPass}
                autoCapitalize="none"
              />
              <Pressable onPress={() => setShowNewPass(v => !v)} hitSlop={8}>
                <Icon name={showNewPass ? 'eyeOff' : 'eye'} size={18} color="#64748B" />
              </Pressable>
            </View>
            <View style={styles.passRow}>
              <TextInput
                style={styles.passInput}
                value={confirmNewPass}
                onChangeText={setConfirmNewPass}
                placeholder="Confirm new password"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showConfirmNewPass}
                autoCapitalize="none"
              />
              <Pressable onPress={() => setShowConfirmNewPass(v => !v)} hitSlop={8}>
                <Icon name={showConfirmNewPass ? 'eyeOff' : 'eye'} size={18} color="#64748B" />
              </Pressable>
            </View>
            <View style={styles.modalActions}>
              <Pressable style={[styles.outlineBtn, { flex: 1, alignItems: 'center' }]} onPress={() => setResetTarget(null)}>
                <AppText variant="caption" color="#334155" style={styles.btnText}>Cancel</AppText>
              </Pressable>
              <Pressable disabled={resetting} style={[styles.primaryBtn, { flex: 1, alignItems: 'center' }]} onPress={() => void handleResetPassword()}>
                <AppText variant="caption" color="#FFFFFF" style={styles.btnText}>{resetting ? 'Saving…' : 'Reset'}</AppText>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal visible={Boolean(deleteTarget)} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}>
        <View style={styles.backdropCenter}>
          <View style={styles.dialogCard}>
            <AppText variant="h3" color="#0F172A">Delete Staff Member?</AppText>
            <AppText variant="caption" color="#64748B">
              Are you sure you want to delete {deleteTarget?.fullName} ({deleteTarget?.email})? This cannot be undone.
            </AppText>
            <View style={styles.modalActions}>
              <Pressable style={[styles.outlineBtn, { flex: 1, alignItems: 'center' }]} onPress={() => setDeleteTarget(null)}>
                <AppText variant="caption" color="#334155" style={styles.btnText}>Cancel</AppText>
              </Pressable>
              <Pressable disabled={deleting} style={[styles.dangerBtn, { flex: 1, alignItems: 'center' }]} onPress={() => void handleConfirmDelete()}>
                <AppText variant="caption" color="#FFFFFF" style={styles.btnText}>{deleting ? 'Deleting…' : 'Delete'}</AppText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function StaffManagementScreen() {
  return (
    <RoleGuard screenName="AdminStaff">
      <StaffManagementContent />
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
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: { fontSize: 19, fontWeight: '800' },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  addBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: MAROON,
  },
  metricsRow: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  metricCard: {
    minWidth: 104,
    minHeight: 58,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  metricLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  metricValue: { fontWeight: '800', fontSize: 19, marginTop: 2 },
  filterWrap: { paddingHorizontal: 16, paddingBottom: 10 },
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
  searchInput: { flex: 1, marginLeft: 8, fontSize: 13, color: '#0F172A' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  chipActive: { backgroundColor: MAROON, borderColor: MAROON },
  list: { paddingHorizontal: 16, gap: 10 },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FDF2F4',
    borderWidth: 1,
    borderColor: '#F3D0D8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '800', fontSize: 14 },
  name: { fontWeight: '800', fontSize: 14.5 },
  badge: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999, borderWidth: 1 },
  adminBadge: { backgroundColor: '#F5F3FF', borderColor: '#DDD6FE' },
  staffBadge: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  activeBadge: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  disabledBadge: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  outlineBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: MAROON,
  },
  dangerBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#DC2626',
  },
  btnText: { fontWeight: '700', fontSize: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  backdropCenter: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '90%' },
  dialogCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, gap: 12 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalBody: { padding: 16, gap: 8 },
  label: { fontWeight: '700', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#0F172A',
    fontSize: 14,
    backgroundColor: '#FFFFFF',
  },
  passRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: '#FFFFFF',
    minHeight: 44,
  },
  passInput: { flex: 1, color: '#0F172A', fontSize: 14, paddingVertical: 10 },
  checkbox: {
    width: 19,
    height: 19,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: MAROON, borderColor: MAROON },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
});

export default StaffManagementScreen;

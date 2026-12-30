import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { http } from '../api/client';
import { logoutUser, sessionStore } from '../api/auth';
import { toApiError } from '../api/errors';
import { AppText, Icon } from '../components';
import { colors, radius, spacing } from '../theme';
import type { RootStackParamList } from '../types/navigation';
import { formatPmsRoleLabel } from '../utils/pmsAccess';

const MAROON = '#7A1B2E';
const MAROON_DARK = '#4A0E1A';
const EMERALD = '#10B981';

interface ProfileData {
  id?: string | number;
  name: string;
  email: string;
  phone: string;
  role: string;
}

function getInitials(name?: string, email?: string): string {
  const source = (name || email || 'A').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AdminSettingsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const cachedUser = sessionStore.getUser();

  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<ProfileData>({
    id: cachedUser?.id,
    name: (cachedUser as any)?.fullName || (cachedUser as any)?.name || 'Administrator',
    email: cachedUser?.email || '',
    phone:
      (cachedUser as any)?.phone ||
      (cachedUser as any)?.phoneNumber ||
      (cachedUser as any)?.mobileNumber ||
      '',
    role: String(cachedUser?.role || 'ADMIN'),
  });

  // Profile form state
  const [nameInput, setNameInput] = useState(account.name);
  const [emailInput, setEmailInput] = useState(account.email);
  const [phoneInput, setPhoneInput] = useState(account.phone);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isPmsUser = useMemo(() => {
    const r = account.role.toUpperCase();
    return r === 'STAFF' || r === 'PMS_ADMIN';
  }, [account.role]);

  const isProfileDirty = useMemo(() => {
    return (
      nameInput.trim() !== account.name.trim() ||
      emailInput.trim() !== account.email.trim() ||
      phoneInput.trim() !== account.phone.trim()
    );
  }, [nameInput, emailInput, phoneInput, account]);

  const passwordChecks = useMemo(() => {
    return [
      { label: 'At least 12 characters', ok: newPassword.length >= 12 },
      { label: 'Uppercase letter (A–Z)', ok: /[A-Z]/.test(newPassword) },
      { label: 'Lowercase letter (a–z)', ok: /[a-z]/.test(newPassword) },
      { label: 'Number (0–9)', ok: /[0-9]/.test(newPassword) },
      {
        label: 'Special character (!@#$...)',
        ok: /[^A-Za-z0-9]/.test(newPassword),
      },
      {
        label: 'Passwords match',
        ok: newPassword.length > 0 && newPassword === confirmPassword,
      },
    ];
  }, [newPassword, confirmPassword]);

  const allPasswordChecksOk = passwordChecks.every(c => c.ok);

  useEffect(() => {
    let mounted = true;
    const loadProfile = async () => {
      try {
        let fetched: any = null;
        try {
          const res = await http.get<any>('/auth/profile');
          fetched = res?.data?.data ?? res?.data ?? res;
        } catch {
          if (cachedUser?.id) {
            const res = await http.get<any>(`/pms-users/${cachedUser.id}`);
            fetched = res?.data?.data ?? res?.data ?? res;
          }
        }
        if (mounted && fetched && typeof fetched === 'object') {
          const merged: ProfileData = {
            id: fetched.id ?? cachedUser?.id,
            name:
              fetched.fullName ||
              fetched.name ||
              (cachedUser as any)?.fullName ||
              (cachedUser as any)?.name ||
              'Administrator',
            email: fetched.email || cachedUser?.email || '',
            phone:
              fetched.phone ||
              fetched.phoneNumber ||
              fetched.mobileNumber ||
              (cachedUser as any)?.phone ||
              (cachedUser as any)?.mobileNumber ||
              '',
            role: String(fetched.role || cachedUser?.role || 'ADMIN'),
          };
          setAccount(merged);
          setNameInput(merged.name);
          setEmailInput(merged.email);
          setPhoneInput(merged.phone);
        }
      } catch {
        // Keep cached profile silently
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void loadProfile();
    return () => {
      mounted = false;
    };
  }, [cachedUser?.id]);

  const handleResetProfile = () => {
    setNameInput(account.name);
    setEmailInput(account.email);
    setPhoneInput(account.phone);
    setProfileNotice(null);
  };

  const handleSaveProfile = async () => {
    const trimmedName = nameInput.trim();
    const trimmedEmail = emailInput.trim();
    const trimmedPhone = phoneInput.trim();

    if (!trimmedName) {
      setProfileNotice({ type: 'error', text: 'Full name is required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setProfileNotice({
        type: 'error',
        text: 'Please enter a valid email address.',
      });
      return;
    }

    setSavingProfile(true);
    setProfileNotice(null);
    try {
      if (isPmsUser && account.id) {
        await http.put(`/pms-users/${account.id}`, {
          fullName: trimmedName,
          email: trimmedEmail,
          role: account.role,
        });
      } else {
        await http.put('/auth/profile', {
          fullName: trimmedName,
          name: trimmedName,
          email: trimmedEmail,
          phone: trimmedPhone,
          mobileNumber: trimmedPhone,
        });
      }
      const next: ProfileData = {
        ...account,
        name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
      };
      setAccount(next);
      setProfileNotice({
        type: 'success',
        text: 'Profile information updated successfully.',
      });
    } catch (error) {
      const apiErr = toApiError(error);
      setProfileNotice({
        type: 'error',
        text:
          apiErr.message ||
          'Unable to update profile on this server endpoint.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async () => {
    setPasswordNotice(null);
    if (!isPmsUser && !currentPassword) {
      setPasswordNotice({
        type: 'error',
        text: 'Please enter your current password.',
      });
      return;
    }
    if (newPassword.length < 10) {
      setPasswordNotice({
        type: 'error',
        text: 'New password must be at least 12 characters long.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordNotice({
        type: 'error',
        text: 'New password and confirm password do not match.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      if (isPmsUser && account.id) {
        await http.put(`/pms-users/${account.id}/password`, {
          newPassword,
          confirmPassword,
        });
      } else {
        await http.put('/auth/change-password', {
          currentPassword,
          newPassword,
          confirmPassword,
        });
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice({
        type: 'success',
        text: 'Password changed successfully.',
      });
    } catch (error) {
      const apiErr = toApiError(error);
      setPasswordNotice({
        type: 'error',
        text:
          apiErr.message ||
          'Password update endpoint returned an error. Please try again later.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to end this session safely?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await logoutUser();
          } catch {
            sessionStore.clearSession();
          }
          navigation.reset({
            index: 0,
            routes: [{ name: 'AuthPortal' as any }],
          });
        },
      },
    ]);
  };

  const initials = getInitials(account.name, account.email);
  const roleLabel = formatPmsRoleLabel(account.role as any) || account.role;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + 28, 40) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Top Gradient-Styled Header Banner */}
        <View style={styles.heroBanner}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroPill}>
              <AppText variant="caption" color="#FDE2E7" style={styles.heroPillText}>
                Account &amp; Security Preferences
              </AppText>
            </View>
          </View>
          <AppText variant="h2" color="#FFFFFF" style={styles.heroTitle}>
            Account Settings
          </AppText>
          <AppText variant="caption" color="#F3D0D8" style={styles.heroSubtitle}>
            Manage your administrator profile details, contact information, and
            password credentials.
          </AppText>
          <View style={styles.heroUserChip}>
            <View style={styles.heroChipAvatar}>
              <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '800' }}>
                {initials}
              </AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText
                variant="caption"
                color="#FFFFFF"
                style={{ fontWeight: '700' }}
                numberOfLines={1}>
                {account.name}
              </AppText>
              <AppText
                variant="caption"
                color="#FDE2E7"
                style={{ fontSize: 10.5 }}
                numberOfLines={1}>
                {roleLabel}
              </AppText>
            </View>
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={MAROON} />
            <AppText variant="caption" color={colors.muted}>
              Syncing account profile…
            </AppText>
          </View>
        ) : null}

        {/* Account Summary Card */}
        <View style={styles.card}>
          <View style={styles.summaryHeader}>
            <View style={styles.avatarWrap}>
              <View style={styles.summaryAvatar}>
                <AppText variant="h3" color="#FFFFFF" style={{ fontWeight: '800' }}>
                  {initials}
                </AppText>
              </View>
              <View style={styles.activeDot} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <AppText variant="h3" color={colors.ink} numberOfLines={1}>
                  {account.name}
                </AppText>
                <View style={styles.activePill}>
                  <AppText variant="caption" color="#047857" style={styles.activePillText}>
                    Active
                  </AppText>
                </View>
              </View>
              <AppText variant="caption" color={colors.muted} numberOfLines={1}>
                {account.email || '—'}
              </AppText>
              <View style={styles.roleBadge}>
                <AppText variant="caption" color={MAROON} style={styles.roleBadgeText}>
                  {roleLabel}
                </AppText>
              </View>
            </View>
          </View>

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <AppText variant="caption" color={colors.muted} style={styles.metaLabel}>
                PHONE
              </AppText>
              <AppText variant="body" color={colors.ink} style={styles.metaValue}>
                {account.phone || 'Not provided'}
              </AppText>
            </View>
            <View style={styles.metaItem}>
              <AppText variant="caption" color={colors.muted} style={styles.metaLabel}>
                ACCOUNT ID
              </AppText>
              <AppText variant="body" color={colors.ink} style={styles.metaValue}>
                {account.id ? `#${account.id}` : '—'}
              </AppText>
            </View>
          </View>
        </View>

        {/* Profile Information Card */}
        <View style={styles.card}>
          <AppText variant="h3" color={colors.ink}>
            Profile Information
          </AppText>
          <AppText variant="caption" color={colors.muted} style={{ marginTop: 2, marginBottom: 12 }}>
            Update your name, email address, and contact phone number.
          </AppText>

          {profileNotice ? (
            <View
              style={[
                styles.noticeBox,
                profileNotice.type === 'success'
                  ? styles.noticeSuccess
                  : styles.noticeError,
              ]}>
              <AppText
                variant="caption"
                color={profileNotice.type === 'success' ? '#065F46' : '#991B1B'}>
                {profileNotice.text}
              </AppText>
            </View>
          ) : null}

          <AppText variant="caption" color={colors.ink} style={styles.fieldLabel}>
            Full Name
          </AppText>
          <TextInput
            value={nameInput}
            onChangeText={setNameInput}
            placeholder="Enter full name"
            placeholderTextColor={colors.muted}
            style={styles.input}
          />

          <AppText variant="caption" color={colors.ink} style={styles.fieldLabel}>
            Email Address
          </AppText>
          <TextInput
            value={emailInput}
            onChangeText={setEmailInput}
            placeholder="Enter email address"
            placeholderTextColor={colors.muted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <AppText variant="caption" color={colors.ink} style={styles.fieldLabel}>
            Phone Number
          </AppText>
          <TextInput
            value={phoneInput}
            onChangeText={setPhoneInput}
            placeholder="Enter phone number"
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            style={styles.input}
          />

          <View style={styles.buttonRow}>
            <Pressable
              onPress={handleResetProfile}
              disabled={!isProfileDirty || savingProfile}
              style={({ pressed }) => [
                styles.outlineBtn,
                (!isProfileDirty || savingProfile) && styles.btnDisabled,
                pressed && { opacity: 0.8 },
              ]}>
              <AppText variant="caption" color={colors.ink} style={styles.outlineBtnText}>
                Reset
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => void handleSaveProfile()}
              disabled={!isProfileDirty || savingProfile}
              style={({ pressed }) => [
                styles.primaryBtn,
                (!isProfileDirty || savingProfile) && styles.btnDisabled,
                pressed && { opacity: 0.85 },
              ]}>
              {savingProfile ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <AppText variant="caption" color="#FFFFFF" style={styles.primaryBtnText}>
                  Save Changes
                </AppText>
              )}
            </Pressable>
          </View>
        </View>

        {/* Change Password Card */}
        <View style={styles.card}>
          <AppText variant="h3" color={colors.ink}>
            Change Password
          </AppText>
          <AppText variant="caption" color={colors.muted} style={{ marginTop: 2, marginBottom: 12 }}>
            Use a strong, unique password to protect your account.
          </AppText>

          {passwordNotice ? (
            <View
              style={[
                styles.noticeBox,
                passwordNotice.type === 'success'
                  ? styles.noticeSuccess
                  : styles.noticeError,
              ]}>
              <AppText
                variant="caption"
                color={passwordNotice.type === 'success' ? '#065F46' : '#991B1B'}>
                {passwordNotice.text}
              </AppText>
            </View>
          ) : null}

          <AppText variant="caption" color={colors.ink} style={styles.fieldLabel}>
            Current Password
          </AppText>
          <View style={styles.passwordWrap}>
            <TextInput
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Enter current password"
              placeholderTextColor={colors.muted}
              secureTextEntry={!showCurrent}
              style={styles.passwordInput}
            />
            <Pressable
              onPress={() => setShowCurrent(v => !v)}
              hitSlop={8}
              style={styles.eyeBtn}>
              <Icon
                name={showCurrent ? 'eyeOff' : 'eye'}
                size={18}
                color={colors.muted}
              />
            </Pressable>
          </View>

          <AppText variant="caption" color={colors.ink} style={styles.fieldLabel}>
            New Password
          </AppText>
          <View style={styles.passwordWrap}>
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Min 12 characters"
              placeholderTextColor={colors.muted}
              secureTextEntry={!showNew}
              style={styles.passwordInput}
            />
            <Pressable
              onPress={() => setShowNew(v => !v)}
              hitSlop={8}
              style={styles.eyeBtn}>
              <Icon
                name={showNew ? 'eyeOff' : 'eye'}
                size={18}
                color={colors.muted}
              />
            </Pressable>
          </View>

          <AppText variant="caption" color={colors.ink} style={styles.fieldLabel}>
            Confirm New Password
          </AppText>
          <View style={styles.passwordWrap}>
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter new password"
              placeholderTextColor={colors.muted}
              secureTextEntry={!showConfirm}
              style={styles.passwordInput}
            />
            <Pressable
              onPress={() => setShowConfirm(v => !v)}
              hitSlop={8}
              style={styles.eyeBtn}>
              <Icon
                name={showConfirm ? 'eyeOff' : 'eye'}
                size={18}
                color={colors.muted}
              />
            </Pressable>
          </View>

          {/* Requirements Checklist */}
          <View style={styles.checklistBox}>
            <AppText
              variant="caption"
              color={colors.ink}
              style={{ fontWeight: '700', marginBottom: 6 }}>
              Password Requirements
            </AppText>
            {passwordChecks.map(item => (
              <View key={item.label} style={styles.checkRow}>
                <View
                  style={[
                    styles.checkDot,
                    { backgroundColor: item.ok ? EMERALD : '#CBD5E1' },
                  ]}
                />
                <AppText
                  variant="caption"
                  color={item.ok ? '#065F46' : colors.muted}>
                  {item.label}
                </AppText>
              </View>
            ))}
          </View>

          <Pressable
            onPress={() => void handleUpdatePassword()}
            disabled={savingPassword || !allPasswordChecksOk}
            style={({ pressed }) => [
              styles.primaryBtn,
              { marginTop: 14 },
              (savingPassword || !allPasswordChecksOk) && styles.btnDisabled,
              pressed && { opacity: 0.85 },
            ]}>
            {savingPassword ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <AppText variant="caption" color="#FFFFFF" style={styles.primaryBtnText}>
                Update Password
              </AppText>
            )}
          </Pressable>
        </View>

        {/* Security Best Practices Card */}
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Icon name="shield" size={18} color={MAROON} />
            <AppText variant="h3" color={colors.ink}>
              Security Best Practices
            </AppText>
          </View>
          <AppText variant="caption" color={colors.muted} style={styles.tipText}>
            • Never share your administrator credentials with anyone.
          </AppText>
          <AppText variant="caption" color={colors.muted} style={styles.tipText}>
            • Rotate your password regularly using a mix of letters, numbers, and
            symbols.
          </AppText>
          <AppText variant="caption" color={colors.muted} style={styles.tipText}>
            • Sign out after completing sensitive actions on shared devices.
          </AppText>
        </View>

        {/* Sign Out */}
        <Pressable
          onPress={handleSignOut}
          style={({ pressed }) => [
            styles.signOutBtn,
            pressed && { opacity: 0.85 },
          ]}>
          <AppText variant="body" color="#B91C1C" style={{ fontWeight: '700' }}>
            Sign Out
          </AppText>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FAFAFA',
  },
  content: {
    padding: spacing.md,
    gap: 14,
  },
  heroBanner: {
    backgroundColor: MAROON_DARK,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: MAROON,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  heroPill: {
    backgroundColor: 'rgba(122, 27, 46, 0.9)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  heroPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  heroTitle: {
    fontWeight: '800',
    fontSize: 22,
  },
  heroSubtitle: {
    marginTop: 4,
    lineHeight: 18,
  },
  heroUserChip: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  heroChipAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: MAROON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarWrap: {
    position: 'relative',
  },
  summaryAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: MAROON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: EMERALD,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  activePill: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  activePillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  roleBadge: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#FDF2F4',
    borderWidth: 1,
    borderColor: '#F3D0D8',
  },
  roleBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  metaGrid: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 12,
  },
  metaItem: {
    flex: 1,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  metaValue: {
    marginTop: 2,
    fontWeight: '600',
    fontSize: 13.5,
  },
  noticeBox: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 12,
    borderWidth: 1,
  },
  noticeSuccess: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  noticeError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  fieldLabel: {
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: '#FFFFFF',
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 14,
    color: colors.ink,
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  checklistBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  outlineBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  outlineBtnText: {
    fontWeight: '700',
    fontSize: 13.5,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: MAROON,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontWeight: '700',
    fontSize: 13.5,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  tipText: {
    marginTop: 4,
    lineHeight: 18,
  },
  signOutBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radius.lg,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

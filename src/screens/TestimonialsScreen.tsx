import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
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
import { launchImageLibrary } from 'react-native-image-picker';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, Card, Icon } from '../components';
import {
  getPublishedTestimonials,
  submitTestimonial,
  uploadTestimonialMedia,
  type TestimonialCategory,
  type TestimonialItem,
} from '../api/testimonials';

const ROLE_OPTIONS = ['Customer', 'Tenant', 'Buyer', 'Owner'] as const;
const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Excellent',
};

const FILTER_TABS: Array<{ key: 'ALL' | TestimonialCategory; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'PRE_ACQUISITION', label: 'Pre-Acquisition' },
  { key: 'POST_ACQUISITION', label: 'Post-Acquisition' },
];

export function TestimonialsScreen() {
  const nav = useNavigation();
  const insets = useSafeAreaInsets();

  const [items, setItems] = useState<TestimonialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<'ALL' | TestimonialCategory>('ALL');

  const [lightboxUri, setLightboxUri] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerRole, setCustomerRole] = useState<string>('Customer');
  const [reviewCategory, setReviewCategory] = useState<TestimonialCategory>('POST_ACQUISITION');
  const [location, setLocation] = useState('');
  const [projectName, setProjectName] = useState('');
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState<{
    uri: string;
    name: string;
    type: string;
    size?: number;
  } | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  const loadTestimonials = useCallback(
    async (category: 'ALL' | TestimonialCategory, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const data = await getPublishedTestimonials(category === 'ALL' ? undefined : category);
        setItems(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load testimonials.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadTestimonials(activeCategory);
  }, [activeCategory, loadTestimonials]);

  const resetForm = () => {
    setCustomerName('');
    setCustomerRole('Customer');
    setReviewCategory('POST_ACQUISITION');
    setLocation('');
    setProjectName('');
    setRating(5);
    setMessage('');
    setSelectedPhoto(null);
    setFormError(null);
  };

  const handlePickPhoto = async () => {
    try {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        quality: 0.8,
      });
      if (result.didCancel || !result.assets?.length) return;
      const asset = result.assets[0];
      if (!asset.uri) return;
      if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
        setFormError('Image must be 10MB or smaller.');
        return;
      }
      setFormError(null);
      setSelectedPhoto({
        uri: asset.uri,
        name: asset.fileName || `review-${Date.now()}.jpg`,
        type: asset.type || 'image/jpeg',
        size: asset.fileSize,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to pick image.');
    }
  };

  const handleSubmit = async () => {
    setFormError(null);
    if (!customerName.trim()) {
      setFormError('Please enter your name.');
      return;
    }
    if (!message.trim()) {
      setFormError('Please write a short review.');
      return;
    }
    if (message.trim().length > 200) {
      setFormError('Review message must be 200 characters or less.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await submitTestimonial({
        customerName: customerName.trim(),
        customerRole: customerRole.trim() || undefined,
        reviewCategory,
        location: location.trim() || undefined,
        projectName: projectName.trim() || undefined,
        rating,
        message: message.trim(),
        contentType: selectedPhoto ? 'IMAGE' : 'TEXT',
      });
      if (selectedPhoto && created?.id !== undefined && created?.id !== null) {
        await uploadTestimonialMedia(created.id, selectedPhoto);
      }
      setModalOpen(false);
      resetForm();
      Alert.alert(
        'Review Submitted',
        'Thank you! Your review is pending admin approval.',
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderCard = ({ item }: { item: TestimonialItem }) => {
    const initial = (item.customerName || 'C').trim().charAt(0).toUpperCase();
    const isPost = item.reviewCategory === 'POST_ACQUISITION';
    const isPre = item.reviewCategory === 'PRE_ACQUISITION';
    return (
      <Card style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.avatar}>
            <AppText variant="label" color="#17365D" style={styles.avatarText}>
              {initial}
            </AppText>
          </View>
          <View style={styles.headerMeta}>
            <View style={styles.nameRow}>
              <AppText variant="label" color="#0F172A" style={styles.customerName} numberOfLines={1}>
                {item.customerName}
              </AppText>
              {item.featured ? (
                <View style={styles.featuredBadge}>
                  <AppText variant="caption" color="#B45309" style={styles.featuredText}>
                    ★ Featured
                  </AppText>
                </View>
              ) : null}
            </View>
            <AppText variant="caption" color="#64748B" numberOfLines={1}>
              {[item.customerRole, item.location].filter(Boolean).join(' · ') || 'Verified Customer'}
            </AppText>
          </View>
        </View>

        <View style={styles.ratingRow}>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map(idx => (
              <AppText
                key={idx}
                style={{ fontSize: 16, color: idx <= (item.rating || 5) ? '#EAB308' : '#CBD5E1' }}>
                ★
              </AppText>
            ))}
          </View>
          {(isPre || isPost) ? (
            <View style={[styles.catBadge, isPost ? styles.catBadgePost : styles.catBadgePre]}>
              <AppText
                variant="caption"
                color={isPost ? '#15803D' : '#1D4ED8'}
                style={styles.catBadgeText}>
                {isPost ? 'Post-Acquisition' : 'Pre-Acquisition'}
              </AppText>
            </View>
          ) : null}
        </View>

        <AppText variant="body" color="#334155" style={styles.messageText}>
          “{item.message}”
        </AppText>

        {item.projectName ? (
          <AppText variant="caption" color="#64748B" style={styles.projectText}>
            Project: <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }}>{item.projectName}</AppText>
          </AppText>
        ) : null}

        {item.imageUrl ? (
          <Pressable
            onPress={() => setLightboxUri(item.imageUrl || null)}
            style={styles.mediaWrap}
            accessibilityRole="button"
            accessibilityLabel="View review image">
            <Image source={{ uri: item.imageUrl }} style={styles.mediaImage} resizeMode="cover" />
          </Pressable>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={styles.screen}>
      {/* Navy Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
        <View style={styles.headerTopRow}>
          <Pressable
            onPress={() => nav.goBack()}
            style={styles.backBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Icon name="chevronLeft" size={16} color="#FFFFFF" />
            <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700', fontSize: 13 }}>
              Back
            </AppText>
          </Pressable>
          <Pressable
            onPress={() => {
              resetForm();
              setModalOpen(true);
            }}
            style={styles.writeBtn}
            accessibilityRole="button"
            accessibilityLabel="Write a Review">
            <AppText variant="caption" color="#17365D" style={styles.writeBtnText}>
              + Write
            </AppText>
          </Pressable>
        </View>
        <View style={{ marginTop: 10 }}>
          <AppText
            variant="h2"
            color="#FFFFFF"
            style={styles.headerTitle}
            numberOfLines={1}
            adjustsFontSizeToFit>
            Reviews &amp; Testimonials
          </AppText>
          <AppText variant="caption" color="#CBD5E1" numberOfLines={1}>
            Real feedback from our customers
          </AppText>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}>
          {FILTER_TABS.map(tab => {
            const active = activeCategory === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setActiveCategory(tab.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}
                accessibilityRole="button">
                <AppText
                  variant="caption"
                  color={active ? '#17365D' : '#E2E8F0'}
                  style={styles.filterChipText}>
                  {tab.label}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#17365D" />
          <AppText variant="caption" color="#64748B" style={{ marginTop: 10 }}>
            Loading reviews...
          </AppText>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <AppText variant="body" color="#DC2626" style={{ textAlign: 'center', marginBottom: 12 }}>
            {error}
          </AppText>
          <Button label="Retry" fullWidth={false} onPress={() => loadTestimonials(activeCategory)} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => String(item.id)}
          renderItem={renderCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadTestimonials(activeCategory, true)}
              tintColor="#17365D"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Icon name="star" size={32} color="#CBD5E1" />
              <AppText variant="label" color="#334155" style={{ marginTop: 10 }}>
                No reviews yet
              </AppText>
              <AppText variant="caption" color="#64748B" style={{ marginTop: 4, textAlign: 'center' }}>
                Be the first to share your experience with InfoNest.
              </AppText>
              <Button
                label="Write a Review"
                fullWidth={false}
                style={{ marginTop: 14 }}
                onPress={() => {
                  resetForm();
                  setModalOpen(true);
                }}
              />
            </View>
          }
        />
      )}

      {/* Full-screen image lightbox */}
      <Modal
        visible={Boolean(lightboxUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxUri(null)}>
        <Pressable style={styles.lightboxBackdrop} onPress={() => setLightboxUri(null)}>
          {lightboxUri ? (
            <Image source={{ uri: lightboxUri }} style={styles.lightboxImage} resizeMode="contain" />
          ) : null}
        </Pressable>
      </Modal>

      {/* Write a Review modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.modalCard, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHeader}>
              <AppText variant="h3" color="#0F172A">
                Write a Review
              </AppText>
              <Pressable onPress={() => setModalOpen(false)} hitSlop={8}>
                <Icon name="x" size={20} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.modalBody,
                { paddingBottom: keyboardHeight > 0 ? keyboardHeight + 32 : 24 },
              ]}>
              {formError ? (
                <AppText variant="caption" color="#DC2626" style={{ fontWeight: '600' }}>
                  {formError}
                </AppText>
              ) : null}

              <View style={styles.fieldGroup}>
                <AppText variant="caption" color="#334155" style={styles.label}>
                  Your Name *
                </AppText>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your name"
                  placeholderTextColor="#94A3B8"
                  value={customerName}
                  onChangeText={setCustomerName}
                  maxLength={120}
                />
              </View>

              <View style={styles.fieldGroup}>
                <AppText variant="caption" color="#334155" style={styles.label}>
                  Role
                </AppText>
                <View style={styles.chipWrap}>
                  {ROLE_OPTIONS.map(r => {
                    const selected = customerRole === r;
                    return (
                      <Pressable
                        key={r}
                        onPress={() => setCustomerRole(r)}
                        style={[styles.choiceChip, selected && styles.choiceChipSelected]}>
                        <AppText
                          variant="caption"
                          color={selected ? '#FFFFFF' : '#334155'}
                          style={{ fontWeight: '700' }}>
                          {r}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <AppText variant="caption" color="#334155" style={styles.label}>
                  Category
                </AppText>
                <View style={styles.chipWrap}>
                  {([
                    { key: 'PRE_ACQUISITION', label: 'Pre-Acquisition' },
                    { key: 'POST_ACQUISITION', label: 'Post-Acquisition' },
                  ] as const).map(opt => {
                    const selected = reviewCategory === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => setReviewCategory(opt.key)}
                        style={[styles.choiceChip, selected && styles.choiceChipSelected]}>
                        <AppText
                          variant="caption"
                          color={selected ? '#FFFFFF' : '#334155'}
                          style={{ fontWeight: '700' }}>
                          {opt.label}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <AppText variant="caption" color="#334155" style={styles.label}>
                    Location
                  </AppText>
                  <TextInput
                    style={styles.input}
                    placeholder="City"
                    placeholderTextColor="#94A3B8"
                    value={location}
                    onChangeText={setLocation}
                    maxLength={120}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="caption" color="#334155" style={styles.label}>
                    Project Name
                  </AppText>
                  <TextInput
                    style={styles.input}
                    placeholder="Optional"
                    placeholderTextColor="#94A3B8"
                    value={projectName}
                    onChangeText={setProjectName}
                    maxLength={150}
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <AppText variant="caption" color="#334155" style={styles.label}>
                  Rating ({RATING_LABELS[rating]})
                </AppText>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[1, 2, 3, 4, 5].map(s => (
                    <Pressable key={s} onPress={() => setRating(s)} hitSlop={6}>
                      <AppText style={{ fontSize: 30, color: s <= rating ? '#EAB308' : '#CBD5E1' }}>
                        ★
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <AppText variant="caption" color="#334155" style={styles.label}>
                    Review Message *
                  </AppText>
                  <AppText variant="caption" color={message.length > 180 ? '#DC2626' : '#64748B'}>
                    {message.length} / 200
                  </AppText>
                </View>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Share your experience..."
                  placeholderTextColor="#94A3B8"
                  value={message}
                  onChangeText={setMessage}
                  maxLength={200}
                  multiline
                  textAlignVertical="top"
                />
              </View>

              {/* Photo (Optional) */}
              <View style={styles.fieldGroup}>
                <AppText variant="caption" color="#334155" style={styles.label}>
                  Photo (Optional)
                </AppText>
                {selectedPhoto ? (
                  <View style={styles.photoPreviewBox}>
                    <Image
                      source={{ uri: selectedPhoto.uri }}
                      style={styles.photoPreviewImg}
                      resizeMode="cover"
                    />
                    <View style={styles.photoPreviewFooter}>
                      <AppText variant="caption" color="#334155" numberOfLines={1} style={{ flex: 1 }}>
                        {selectedPhoto.name}
                      </AppText>
                      <Pressable onPress={() => setSelectedPhoto(null)} hitSlop={8}>
                        <AppText variant="caption" color="#DC2626" style={{ fontWeight: '700' }}>
                          Remove
                        </AppText>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable
                    onPress={handlePickPhoto}
                    style={styles.photoUploadBox}
                    accessibilityRole="button"
                    accessibilityLabel="Upload an Image">
                    <Icon name="image" size={22} color="#64748B" />
                    <AppText variant="caption" color="#17365D" style={{ fontWeight: '700' }}>
                      Upload an Image
                    </AppText>
                    <AppText variant="caption" color="#94A3B8" style={{ fontSize: 11 }}>
                      JPG, PNG — max 10MB
                    </AppText>
                  </Pressable>
                )}
              </View>

              <View style={styles.modalActions}>
                <Button
                  label="Cancel"
                  variant="outline"
                  fullWidth={false}
                  style={{ flex: 1 }}
                  onPress={() => setModalOpen(false)}
                />
                <Button
                  label={submitting ? 'Submitting...' : 'Submit Review'}
                  fullWidth={false}
                  style={{ flex: 1 }}
                  disabled={submitting}
                  onPress={handleSubmit}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    backgroundColor: '#17365D',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  writeBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  writeBtnText: { fontWeight: '800', fontSize: 12 },
  filterRow: { flexDirection: 'row', gap: 8, paddingTop: 14, paddingRight: 8 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  filterChipActive: { backgroundColor: '#FFFFFF' },
  filterChipText: { fontWeight: '700', fontSize: 12 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  listContent: { padding: 16, gap: 12 },
  card: { padding: 16, borderRadius: 16, gap: 10 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EEF4FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '800', fontSize: 16 },
  headerMeta: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customerName: { fontSize: 15, fontWeight: '800', flexShrink: 1 },
  featuredBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  featuredText: { fontSize: 10, fontWeight: '800' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  starsRow: { flexDirection: 'row', gap: 2 },
  catBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  catBadgePost: { backgroundColor: '#DCFCE7' },
  catBadgePre: { backgroundColor: '#DBEAFE' },
  catBadgeText: { fontSize: 10.5, fontWeight: '700' },
  messageText: { fontSize: 14, lineHeight: 20 },
  projectText: { fontSize: 12 },
  mediaWrap: { borderRadius: 10, overflow: 'hidden', marginTop: 4 },
  mediaImage: { width: '100%', height: 180, backgroundColor: '#E2E8F0' },
  emptyBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  lightboxImage: { width: '100%', height: '80%' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalBody: { padding: 18, gap: 12 },
  fieldGroup: { gap: 6 },
  label: { fontWeight: '700' },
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
  textArea: { minHeight: 90 },
  twoCol: { flexDirection: 'row', gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  choiceChipSelected: { backgroundColor: '#17365D', borderColor: '#17365D' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  photoUploadBox: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 4,
  },
  photoPreviewBox: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F8FAFC',
  },
  photoPreviewImg: {
    width: '100%',
    height: 150,
    backgroundColor: '#E2E8F0',
  },
  photoPreviewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});

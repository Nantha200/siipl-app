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

  const reviewStats = React.useMemo(() => {
    const count = items.length;
    if (count === 0) {
      return { average: '0.0', count: 0, featuredCount: 0, fiveStarCount: 0 };
    }
    const total = items.reduce((sum, item) => sum + (Number(item.rating) || 5), 0);
    const featuredCount = items.filter(item => item.featured).length;
    const fiveStarCount = items.filter(item => (Number(item.rating) || 5) >= 5).length;
    return {
      average: (total / count).toFixed(1),
      count,
      featuredCount,
      fiveStarCount,
    };
  }, [items]);

  const renderCard = ({ item }: { item: TestimonialItem }) => {
    const initial = (item.customerName || 'C').trim().charAt(0).toUpperCase();
    const isPost = item.reviewCategory === 'POST_ACQUISITION';
    const isPre = item.reviewCategory === 'PRE_ACQUISITION';
    const ratingVal = item.rating || 5;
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
            <View style={styles.subMetaRow}>
              <AppText variant="caption" color="#64748B" numberOfLines={1}>
                {item.customerRole || 'Verified Customer'}
              </AppText>
              {item.location ? (
                <View style={styles.locationMeta}>
                  <AppText variant="caption" color="#CBD5E1">•</AppText>
                  <Icon name="mapPin" size={11} color="#64748B" />
                  <AppText variant="caption" color="#64748B" numberOfLines={1}>
                    {item.location}
                  </AppText>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.cardDivider} />

        <View style={styles.ratingRow}>
          <View style={styles.starsPill}>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map(idx => (
                <AppText
                  key={idx}
                  style={{ fontSize: 14, color: idx <= ratingVal ? '#F59E0B' : '#CBD5E1' }}>
                  ★
                </AppText>
              ))}
            </View>
            <AppText variant="caption" color="#92400E" style={styles.ratingScoreSmall}>
              {ratingVal}.0
            </AppText>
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

        <View style={styles.quoteBox}>
          <AppText variant="body" color="#334155" style={styles.messageText}>
            “{item.message}”
          </AppText>
        </View>

        {item.projectName ? (
          <View style={styles.projectRow}>
            <View style={styles.projectIconWrap}>
              <Icon name="building" size={13} color="#17365D" />
            </View>
            <AppText variant="caption" color="#64748B" style={styles.projectText} numberOfLines={1}>
              Project:{' '}
              <AppText variant="caption" color="#0F172A" style={{ fontWeight: '700' }}>
                {item.projectName}
              </AppText>
            </AppText>
          </View>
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
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 4, 16) }]}>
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
            <Icon name="plus" size={13} color="#17365D" />
            <AppText variant="caption" color="#17365D" style={styles.writeBtnText}>
              Write Review
            </AppText>
          </Pressable>
        </View>
        <View style={{ marginTop: 12 }}>
          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowDot} />
            <AppText variant="caption" color="#F5C2C4" style={styles.eyebrowText}>
              VERIFIED CLIENT STORIES
            </AppText>
          </View>
          <AppText
            variant="h2"
            color="#FFFFFF"
            style={styles.headerTitle}
            numberOfLines={1}
            adjustsFontSizeToFit>
            Reviews &amp; Testimonials
          </AppText>
          <AppText variant="caption" color="#CBD5E1" numberOfLines={1}>
            Real feedback from our homeowners, tenants &amp; buyers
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
          ListHeaderComponent={
            items.length > 0 ? (
              <View style={styles.listHeaderWrap}>


                <View style={styles.sectionHeaderRow}>
                  <View style={styles.sectionTitleGroup}>
                    <View style={styles.sectionAccentBar} />
                    <AppText variant="subheading" color="#0F172A" style={styles.sectionTitleText}>
                      Customer Reviews
                    </AppText>
                  </View>
                  <View style={styles.sectionCountPill}>
                    <AppText variant="caption" color="#17365D" style={{ fontWeight: '800', fontSize: 11 }}>
                      {reviewStats.count}
                    </AppText>
                  </View>
                </View>
              </View>
            ) : undefined
          }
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
          <View style={styles.modalCard}>
            <View style={styles.sheetHandleWrap}>
              <View style={styles.sheetHandle} />
            </View>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <View style={styles.modalTitleBadge}>
                  <Icon name="star" size={16} color="#17365D" />
                </View>
                <View>
                  <AppText variant="h3" color="#0F172A">
                    Write a Review
                  </AppText>
                  <AppText variant="caption" color="#64748B" style={{ fontSize: 11.5 }}>
                    Share your experience with InfoNest
                  </AppText>
                </View>
              </View>
              <Pressable
                onPress={() => setModalOpen(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close review modal">
                <Icon name="x" size={18} color="#475569" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.modalBody,
                { paddingBottom: keyboardHeight > 0 ? keyboardHeight + 24 : 20 },
              ]}>
              {formError ? (
                <View style={styles.formErrorBanner}>
                  <Icon name="alert" size={16} color="#DC2626" />
                  <AppText variant="caption" color="#DC2626" style={{ fontWeight: '600', flex: 1 }}>
                    {formError}
                  </AppText>
                </View>
              ) : null}

              <View style={styles.ratingCard}>
                <View style={styles.ratingHeaderRow}>
                  <AppText variant="caption" color="#334155" style={styles.label}>
                    Overall Rating
                  </AppText>
                  <View style={styles.ratingLabelPill}>
                    <AppText variant="caption" color="#B45309" style={{ fontWeight: '700', fontSize: 11 }}>
                      {RATING_LABELS[rating]} ({rating}/5)
                    </AppText>
                  </View>
                </View>
                <View style={styles.ratingStarsRow}>
                  {[1, 2, 3, 4, 5].map(s => (
                    <Pressable
                      key={s}
                      onPress={() => setRating(s)}
                      hitSlop={6}
                      style={[styles.starBtn, s <= rating && styles.starBtnActive]}>
                      <AppText style={{ fontSize: 28, color: s <= rating ? '#F59E0B' : '#CBD5E1' }}>
                        ★
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <AppText variant="caption" color="#334155" style={styles.label}>
                  Your Name *
                </AppText>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your full name"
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
                <View style={styles.segmentedControl}>
                  {([
                    { key: 'PRE_ACQUISITION', label: 'Pre-Acquisition' },
                    { key: 'POST_ACQUISITION', label: 'Post-Acquisition' },
                  ] as const).map(opt => {
                    const selected = reviewCategory === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => setReviewCategory(opt.key)}
                        style={[styles.segmentBtn, selected && styles.segmentBtnSelected]}>
                        <AppText
                          variant="caption"
                          color={selected ? '#FFFFFF' : '#475569'}
                          style={{ fontWeight: '700' }}>
                          {opt.label}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={{ flex: 1, gap: 6 }}>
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
                <View style={{ flex: 1, gap: 6 }}>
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
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText variant="caption" color="#334155" style={styles.label}>
                    Review Message *
                  </AppText>
                  <AppText variant="caption" color={message.length > 180 ? '#DC2626' : '#64748B'}>
                    {message.length} / 200
                  </AppText>
                </View>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Share your experience with our team or property..."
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
                    <View style={styles.photoUploadIconCircle}>
                      <Icon name="image" size={20} color="#17365D" />
                    </View>
                    <AppText variant="caption" color="#17365D" style={{ fontWeight: '700' }}>
                      Tap to Upload an Image
                    </AppText>
                    <AppText variant="caption" color="#94A3B8" style={{ fontSize: 11 }}>
                      JPG or PNG • max 10MB
                    </AppText>
                  </Pressable>
                )}
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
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
                style={{ flex: 1.4 }}
                disabled={submitting}
                onPress={handleSubmit}
              />
            </View>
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
    paddingBottom: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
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
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  eyebrowDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: '#940106',
  },
  eyebrowText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  headerTitle: { fontWeight: '900', marginBottom: 2 },
  writeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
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
  listContent: { padding: 16, gap: 14 },
  listHeaderWrap: { gap: 16, marginBottom: 2 },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    gap: 16,
  },
  summaryLeft: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 100,
    gap: 3,
  },
  summaryScore: {
    fontSize: 30,
    fontWeight: '800',
    color: '#17365D',
    lineHeight: 34,
  },
  summaryStars: {
    flexDirection: 'row',
    gap: 2,
  },
  summaryDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: '#E2E8F0',
  },
  summaryRight: {
    flex: 1,
    gap: 6,
  },
  summaryStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summaryStatDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  summaryStatText: {
    fontWeight: '700',
    fontSize: 12.5,
  },
  summaryCtaPill: {
    alignSelf: 'flex-start',
    marginTop: 2,
    backgroundColor: '#EEF4FA',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionAccentBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#940106',
  },
  sectionTitleText: {
    fontWeight: '800',
    fontSize: 16,
  },
  sectionCountPill: {
    backgroundColor: '#EEF4FA',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    gap: 12,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EEF4FA',
    borderWidth: 1,
    borderColor: '#DCE5F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '800', fontSize: 17 },
  headerMeta: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customerName: { fontSize: 15, fontWeight: '800', flexShrink: 1 },
  subMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  locationMeta: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 },
  featuredBadge: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  featuredText: { fontSize: 10, fontWeight: '800' },
  cardDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  ratingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  starsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  starsRow: { flexDirection: 'row', gap: 2 },
  ratingScoreSmall: { fontSize: 11, fontWeight: '800' },
  catBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  catBadgePost: { backgroundColor: '#DCFCE7' },
  catBadgePre: { backgroundColor: '#EFF6FF' },
  catBadgeText: { fontSize: 11, fontWeight: '700' },
  quoteBox: {
    backgroundColor: '#F8FAFC',
    borderLeftWidth: 3,
    borderLeftColor: '#17365D',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  messageText: { fontSize: 14, lineHeight: 20 },
  projectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  projectIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#EEF4FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectText: { fontSize: 12, flex: 1 },
  mediaWrap: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mediaImage: { width: '100%', height: 180, backgroundColor: '#F1F5F9' },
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
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    overflow: 'hidden',
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 2,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalTitleBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#EEF4FA',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBody: { padding: 18, gap: 14 },
  formErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  ratingCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  ratingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ratingLabelPill: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  ratingStarsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  starBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  starBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  fieldGroup: { gap: 6 },
  label: { fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: '#0F172A',
    fontSize: 14,
    backgroundColor: '#F8FAFC',
  },
  textArea: { minHeight: 88 },
  twoCol: { flexDirection: 'row', gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  choiceChipSelected: { backgroundColor: '#17365D', borderColor: '#17365D' },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnSelected: {
    backgroundColor: '#17365D',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  photoUploadBox: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 6,
  },
  photoUploadIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EEF4FA',
    justifyContent: 'center',
    alignItems: 'center',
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

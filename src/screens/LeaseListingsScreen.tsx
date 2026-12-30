import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAllRentalListings, getLeaseProperties, rentMediaUrl } from '../api/rent';
import { isPropertyAvailableForCustomer } from '../utils/propertyOccupancyStore';
import { sessionStore } from '../api/auth';
import {
  AppText,
  EmptyView,
  ErrorView,
  Icon,
  NetworkBanner,
  OwnerContactCard,
  RemoteImage,
  Screen,
  WatchlistHeartButton,
} from '../components';
import { useAsync } from '../hooks/useAsync';
import { useCustomerSearchTracking } from '../hooks/useCustomerActivity';

import { colors, radius, spacing } from '../theme';
import type { RentProperty } from '../types/api';
import type { RootStackParamList } from '../types/navigation';
import { formatCurrency, formatSqft } from '../utils/format';
import { getCoverImageMedia } from '../utils/media';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ListingMode = 'ALL' | 'RENT' | 'LEASE';
type SortMode = 'FEATURED' | 'LOW_TO_HIGH' | 'HIGH_TO_LOW';

const SORT_OPTIONS: Array<{ key: SortMode; label: string }> = [
  { key: 'FEATURED', label: 'Featured' },
  { key: 'LOW_TO_HIGH', label: 'Price: Low → High' },
  { key: 'HIGH_TO_LOW', label: 'Price: High → Low' },
];

const FILTER_PROPERTY_TYPES = [
  'Apartment',
  'Independent House',
  'Villa',
  'Standalone Lease Property',
] as const;

const FILTER_BEDROOMS = ['1 RK', '1 BHK', '2 BHK', '3 BHK', '4 BHK'] as const;

const FILTER_DEPOSIT_RANGES = [
  { key: 'UNDER_1L', label: 'Under ₹1,00,000', min: 0, max: 100000 },
  { key: '5L_10L', label: '₹5,00,000 – ₹10,00,000', min: 500000, max: 1000000 },
  { key: '10L_15L', label: '₹10,00,000 – ₹15,00,000', min: 1000000, max: 1500000 },
  { key: 'ABOVE_15L', label: 'Above ₹15,00,000', min: 1500000, max: Number.POSITIVE_INFINITY },
] as const;

const FILTER_AREA_RANGES = [
  { key: 'UNDER_500', label: 'Under 500 sq.ft', min: 0, max: 500 },
  { key: '500_1000', label: '500 – 1,000 sq.ft', min: 500, max: 1000 },
  { key: '1000_1500', label: '1,000 – 1,500 sq.ft', min: 1000, max: 1500 },
  { key: '1500_2500', label: '1,500 – 2,500 sq.ft', min: 1500, max: 2500 },
  { key: 'ABOVE_2500', label: 'Above 2,500 sq.ft', min: 2500, max: Number.POSITIVE_INFINITY },
] as const;

const FILTER_PREFERRED_FOR = ['Boys', 'Girls', 'Families'] as const;
const FILTER_FURNISHING = ['Unfurnished', 'Semi-furnished', 'Fully furnished'] as const;
const FILTER_AMENITIES = [
  'Lift / Elevator',
  'Car Parking',
  'Bike Parking',
  '24×7 Water Supply',
  'Power Backup',
  'Security',
  'CCTV',
  'Gated Community',
  'Gym',
  'Swimming Pool',
  "Children's Play Area",
  'Garden',
  'Clubhouse',
  'Wi-Fi',
  'Air Conditioning',
  'Modular Kitchen',
  'Wardrobe',
  'Balcony',
  'Attached Bathroom',
  'Washing Machine',
  'Refrigerator',
  'Water Heater',
  'RO Water Purifier',
  'Intercom',
  'Fire Safety',
  'Visitor Parking',
  'Housekeeping',
  'Rainwater Harvesting',
  'Solar Water Heater',
  'Pet Friendly',
] as const;

const FILTER_NEARBY = ['Tech Parks', 'Schools', 'Hospitals'] as const;

export function LeaseListingsScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<Nav>();
  const route = useRoute();
  const shimmerAnim = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, { toValue: 0.9, duration: 850, useNativeDriver: true }),
        Animated.timing(shimmerAnim, { toValue: 0.45, duration: 850, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shimmerAnim]);
  const hasStackHeader = route.name === 'LeaseListings';
  const [session, setSession] = useState(sessionStore.getSession());
  useEffect(() => sessionStore.subscribe(setSession), []);
  const isOwner = session?.user?.role === 'OWNER' || session?.user?.role === 'ADMIN';

  const [listingMode, setListingMode] = useState<ListingMode>('LEASE');
  const [selectedType, setSelectedType] = useState('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('FEATURED');
  const [searchQuery, setSearchQuery] = useState(
    ((route.params as { searchQuery?: string } | undefined)?.searchQuery ?? ''),
  );
  useEffect(() => {
    const incoming = (route.params as { searchQuery?: string } | undefined)?.searchQuery;
    if (typeof incoming === 'string') {
      setSearchQuery(incoming);
    }
  }, [route.params]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedBedrooms, setSelectedBedrooms] = useState<string[]>([]);
  const [selectedDepositKey, setSelectedDepositKey] = useState<string | null>(null);
  const [selectedAreaKey, setSelectedAreaKey] = useState<string | null>(null);
  const [selectedPreferredFor, setSelectedPreferredFor] = useState<string[]>([]);
  const [selectedFurnishing, setSelectedFurnishing] = useState<string[]>([]);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [selectedNearby, setSelectedNearby] = useState<string[]>([]);
  const hasMountedSearchRef = useRef(false);
  const { updateCriteria, submitCriteria } = useCustomerSearchTracking({
    listingType: 'LEASE',
    initialCriteria: {
      propertyType: 'ALL',
      listingMode: 'LEASE',
      sortMode: 'FEATURED',
      keyword: '',
    },
  });

  const currentSearchCriteria = useMemo(
    () => ({
      propertyType: selectedType,
      listingMode,
      sortMode,
      keyword: searchQuery.trim(),
      location: searchQuery.trim(),
      bedrooms: selectedBedrooms,
      depositRange: selectedDepositKey,
      areaRange: selectedAreaKey,
      preferredFor: selectedPreferredFor,
      furnishing: selectedFurnishing,
      amenities: selectedAmenities,
      nearby: selectedNearby,
    }),
    [
      selectedType,
      listingMode,
      sortMode,
      searchQuery,
      selectedBedrooms,
      selectedDepositKey,
      selectedAreaKey,
      selectedPreferredFor,
      selectedFurnishing,
      selectedAmenities,
      selectedNearby,
    ],
  );

  useEffect(() => {
    if (!hasMountedSearchRef.current) {
      hasMountedSearchRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      void updateCriteria(currentSearchCriteria);
    }, 500);
    return () => clearTimeout(timer);
  }, [currentSearchCriteria, updateCriteria]);

  const toggleMulti = (setter: React.Dispatch<React.SetStateAction<string[]>>, value: string) => {
    setter(prev => (prev.includes(value) ? prev.filter(v => v !== value) : [...prev, value]));
  };

  const clearAllFilters = () => {
    setSelectedType('ALL');
    setSortMode('FEATURED');
    setSelectedBedrooms([]);
    setSelectedDepositKey(null);
    setSelectedAreaKey(null);
    setSelectedPreferredFor([]);
    setSelectedFurnishing([]);
    setSelectedAmenities([]);
    setSelectedNearby([]);
  };

  const activeFilterCount =
    (selectedType !== 'ALL' ? 1 : 0) +
    (sortMode !== 'FEATURED' ? 1 : 0) +
    selectedBedrooms.length +
    (selectedDepositKey ? 1 : 0) +
    (selectedAreaKey ? 1 : 0) +
    selectedPreferredFor.length +
    selectedFurnishing.length +
    selectedAmenities.length +
    selectedNearby.length;

  const { data: properties, loading, error, reload } = useAsync<RentProperty[]>(
    () => getLeaseProperties(),
    [hasStackHeader],
    { cacheKey: 'lease_properties_0_100' },
  );

  const availableProperties = useMemo(
    () =>
      (properties ?? []).filter(
        p =>
          isPropertyAvailableForCustomer(p) &&
          String(p.listingType || p.rentLeaseType || '').toUpperCase() === 'LEASE',
      ),
    [properties],
  );

  const modeScopedProperties = useMemo(() => {
    if (listingMode === 'ALL') return availableProperties;
    return availableProperties.filter(p => {
      const lt = String(p.listingType || '').toUpperCase();
      return listingMode === 'LEASE' ? lt === 'LEASE' : lt !== 'LEASE';
    });
  }, [availableProperties, listingMode]);

  const rentCount = useMemo(
    () => availableProperties.filter(p => String(p.listingType || '').toUpperCase() !== 'LEASE').length,
    [availableProperties],
  );
  const leaseCount = useMemo(
    () => availableProperties.filter(p => String(p.listingType || '').toUpperCase() === 'LEASE').length,
    [availableProperties],
  );

  const propertyTypes = useMemo(() => {
    const uniqueTypes = new Map<string, string>();
    modeScopedProperties.forEach(property => {
      const propertyType = property.propertyType?.trim();
      if (propertyType) uniqueTypes.set(propertyType.toLowerCase(), propertyType);
    });
    return ['ALL', ...uniqueTypes.values()];
  }, [modeScopedProperties]);

  const filtered = useMemo(() => {
    let list = modeScopedProperties;

    if (selectedType !== 'ALL') {
      list = list.filter(
        p => p.propertyType?.trim().toLowerCase() === selectedType.toLowerCase(),
      );
    }

    if (selectedBedrooms.length > 0) {
      list = list.filter(p => {
        const b = String(p.bedroomType || '').toLowerCase().replace(/\s+/g, '');
        return selectedBedrooms.some(sel => b.includes(sel.toLowerCase().replace(/\s+/g, '')));
      });
    }

    if (selectedDepositKey) {
      const range = FILTER_DEPOSIT_RANGES.find(r => r.key === selectedDepositKey);
      if (range) {
        list = list.filter(p => {
          const amt = Number(p.depositAmount ?? p.leaseAmount ?? p.monthlyRent ?? 0);
          return amt >= range.min && amt <= range.max;
        });
      }
    }

    if (selectedAreaKey) {
      const range = FILTER_AREA_RANGES.find(r => r.key === selectedAreaKey);
      if (range) {
        list = list.filter(p => {
          const sqft = Number(p.builtUpAreaSqft ?? p.areaSqft ?? 0);
          return sqft >= range.min && sqft <= range.max;
        });
      }
    }

    if (selectedPreferredFor.length > 0) {
      list = list.filter(p => {
        const pref = String(p.preferredFor ?? '').toLowerCase();
        return selectedPreferredFor.some(sel => pref.includes(sel.toLowerCase().replace(/s$/, '')));
      });
    }

    if (selectedFurnishing.length > 0) {
      list = list.filter(p => {
        const furn = String(p.furnishing ?? '').toLowerCase();
        return selectedFurnishing.some(sel => furn.includes(sel.toLowerCase().replace('-', ' ')) || furn.includes(sel.toLowerCase()));
      });
    }

    if (selectedAmenities.length > 0) {
      list = list.filter(p => {
        const haystack = [
          Array.isArray(p.amenities) ? p.amenities.join(' ') : String(p.amenities ?? ''),
          p.description ?? '',
        ].join(' ').toLowerCase();
        return selectedAmenities.every(sel => haystack.includes(sel.toLowerCase().split('/')[0].trim()));
      });
    }

    if (selectedNearby.length > 0) {
      list = list.filter(p => {
        const haystack = [
          Array.isArray(p.nearbyFacilities) ? p.nearbyFacilities.join(' ') : String(p.nearbyFacilities ?? ''),
          p.description ?? '',
        ].join(' ').toLowerCase();
        return selectedNearby.every(sel => haystack.includes(sel.toLowerCase().replace(/s$/, '')));
      });
    }

    if (searchQuery.trim().length > 0) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(p => {
        const title = (p.aboutProperty || p.propertyTitle || p.bedroomType || p.propertyType || '').toLowerCase();
        const area = (p.area || '').toLowerCase();
        const city = (p.city || '').toLowerCase();
        const desc = (p.description || '').toLowerCase();
        return title.includes(q) || area.includes(q) || city.includes(q) || desc.includes(q);
      });
    }

    if (sortMode !== 'FEATURED') {
      list = [...list].sort((a, b) => {
        const isLeaseA = String(a.listingType || '').toUpperCase() === 'LEASE';
        const isLeaseB = String(b.listingType || '').toUpperCase() === 'LEASE';
        const priceA = (isLeaseA ? a.leaseAmount || a.monthlyRent : a.monthlyRent || a.leaseAmount) || 0;
        const priceB = (isLeaseB ? b.leaseAmount || b.monthlyRent : b.monthlyRent || b.leaseAmount) || 0;
        return sortMode === 'LOW_TO_HIGH' ? priceA - priceB : priceB - priceA;
      });
    }

    return list;
  }, [
    modeScopedProperties,
    selectedType,
    selectedBedrooms,
    selectedDepositKey,
    selectedAreaKey,
    selectedPreferredFor,
    selectedFurnishing,
    selectedAmenities,
    selectedNearby,
    searchQuery,
    sortMode,
  ]);

  const cycleSortMode = () => {
    setSortMode(prev =>
      prev === 'FEATURED' ? 'LOW_TO_HIGH' : prev === 'LOW_TO_HIGH' ? 'HIGH_TO_LOW' : 'FEATURED',
    );
  };

  return (
    <View style={styles.screenBg}>
      <Screen scroll={false} padded={false}>
        {/* InfoNest Navy App Header */}
        <View
          style={[
            styles.header,
            { paddingTop: hasStackHeader ? spacing.sm : Math.max(insets.top + spacing.xs, 20) },
          ]}>
          <Image
            source={require('../assets/onboard_villa.jpg')}
            style={styles.headerBgImage}
            resizeMode="cover"
          />
          <View style={styles.topRow}>
            <View style={styles.flex}>
              <View style={styles.brandRow}>
                <View style={styles.brandDot} />
                <AppText variant="caption" color="#F5C2C4" style={styles.brandSubtitle}>
                  {hasStackHeader ? 'RESIDENTIAL LEASE' : 'DISCOVER PROPERTIES'}
                </AppText>
              </View>
              <AppText variant="h2" color="#FFFFFF" style={styles.headerTitle}>
                Explore Homes
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Pressable
                style={[styles.sortPill, { backgroundColor: '#940106', borderColor: '#940106' }]}
                onPress={() => nav.navigate('Enquiry', { listingType: listingMode === 'RENT' ? 'RENT' : 'LEASE' })}
                accessibilityRole="button"
                accessibilityLabel="Enquire Now">
                <Icon name="mail" size={13} color="#FFFFFF" />
                <AppText variant="caption" color="#FFFFFF" style={styles.sortPillText}>
                  Enquire
                </AppText>
              </Pressable>
              {isOwner ? (
                <Pressable
                  style={styles.postBtn}
                  onPress={() => nav.navigate('RentalSubmit', { initialLookingFor: 'LEASE' })}
                  accessibilityRole="button"
                  accessibilityLabel="List Your Property">
                  <Icon name="plusCircle" size={14} color="#17365D" />
                  <AppText variant="caption" color="#17365D" style={styles.postBtnText}>
                    List Home
                  </AppText>
                </Pressable>
              ) : (
                <Pressable
                  style={[styles.sortPill, activeFilterCount > 0 && { backgroundColor: '#940106', borderColor: '#940106' }]}
                  onPress={() => setFiltersOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Open filters and sort">
                  <Icon name="sliders" size={13} color="#FFFFFF" />
                  <AppText variant="caption" color="#FFFFFF" style={styles.sortPillText}>
                    {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}
                  </AppText>
                </Pressable>
              )}
            </View>
          </View>

          {/* Search Input Bar */}
          <View style={styles.searchBar}>
            <Icon name="search" size={17} color="#64748B" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search area, city, BHK, or villa..."
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
              clearButtonMode="while-editing"
              returnKeyType="search"
              onSubmitEditing={() => {
                void updateCriteria(currentSearchCriteria).then(() =>
                  submitCriteria(currentSearchCriteria),
                );
              }}
            />
            {searchQuery.length > 0 ? (
              <Pressable
                onPress={() => setSearchQuery('')}
                accessibilityRole="button"
                accessibilityLabel="Clear search text">
                <Icon name="x" size={16} color="#64748B" />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Filter Chips Strip + Results Bar */}
        <View style={styles.filterBarWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabScrollContent}>
            {propertyTypes.map(type => {
              const active = selectedType === type;
              const count =
                type === 'ALL'
                  ? modeScopedProperties.length
                  : modeScopedProperties.filter(
                    p => p.propertyType?.trim().toLowerCase() === type.toLowerCase(),
                  ).length;

              return (
                <Pressable
                  key={type}
                  onPress={() => {
                    setSelectedType(type);
                    const nextCriteria = { ...currentSearchCriteria, propertyType: type };
                    void updateCriteria(nextCriteria).then(() => submitCriteria(nextCriteria));
                  }}
                  style={[styles.tab, active && styles.tabActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}>
                  <AppText
                    variant="caption"
                    color={active ? '#FFFFFF' : '#17365D'}
                    style={styles.tabText}>
                    {type === 'ALL' ? 'All Types' : type}
                  </AppText>
                  <View style={[styles.badgeCount, active && styles.badgeCountActive]}>
                    <AppText
                      variant="caption"
                      color={active ? '#17365D' : '#64748B'}
                      style={styles.badgeCountText}>
                      {count}
                    </AppText>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Network / Offline / Stale Status Banner */}
        <NetworkBanner />

        {/* Main Content States */}
        {loading && !properties ? (
          <ScrollView
            contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom, 12) + 92 }]}
            showsVerticalScrollIndicator={false}>
            {[0, 1, 2].map(idx => (
              <Animated.View key={`explore-skel-${idx}`} style={[styles.skeletonCard, { opacity: shimmerAnim }]}>
                <View style={styles.skeletonMedia} />
                <View style={styles.skeletonBody}>
                  <View style={[styles.skeletonLine, { width: '48%', height: 20 }]} />
                  <View style={[styles.skeletonLine, { width: '78%', height: 15 }]} />
                  <View style={[styles.skeletonLine, { width: '58%', height: 12 }]} />
                  <View style={styles.skeletonGrid} />
                </View>
              </Animated.View>
            ))}
          </ScrollView>
        ) : error && (!properties || properties.length === 0) ? (
          <ErrorView error={error} onRetry={reload} />
        ) : filtered.length === 0 ? (
          <EmptyView
            icon="inbox"
            title="No Matching Properties"
            message={
              searchQuery
                ? `No properties match "${searchQuery}". Try clearing filters or searching another locality.`
                : `No properties found under ${selectedType === 'ALL' ? listingMode : selectedType}.`
            }
          />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={item => `${item.listingType || 'PROP'}-${item.id}`}
            initialNumToRender={6}
            maxToRenderPerBatch={6}
            windowSize={5}
            updateCellsBatchingPeriod={50}
            removeClippedSubviews
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 12) + 92 },
            ]}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <View style={styles.resultsBar}>
                <View style={styles.resultsCountRow}>
                  <View style={styles.resultsGreenDot} />
                  <AppText variant="caption" color="#334155" style={styles.resultsCountText}>
                    {filtered.length} Verified {filtered.length === 1 ? 'Property' : 'Properties'}
                  </AppText>
                </View>
                <Pressable
                  onPress={cycleSortMode}
                  style={styles.resultsSortChip}
                  accessibilityRole="button">
                  <Icon name="sliders" size={12} color="#17365D" />
                  <AppText variant="caption" color="#17365D" style={styles.resultsSortText}>
                    {sortMode === 'FEATURED' ? 'Featured' : sortMode === 'LOW_TO_HIGH' ? 'Price: Low → High' : 'Price: High → Low'}
                  </AppText>
                </Pressable>
              </View>
            }
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={reload}
                colors={['#17365D']}
                tintColor="#17365D"
              />
            }
            renderItem={({ item }) => {
              const isLease = String(item.listingType || '').toUpperCase() === 'LEASE';
              const listingType = isLease ? 'LEASE' : 'RENT';
              const directImage =
                (typeof item.primaryImageUrl === 'string' && item.primaryImageUrl) ||
                (typeof item.imageUrl === 'string' && item.imageUrl) ||
                (typeof (item as any).coverImageUrl === 'string' && (item as any).coverImageUrl);

              const rawMedia = Array.isArray(item.media) && item.media.length > 0
                ? item.media
                : Array.isArray((item as any).mediaFiles) && (item as any).mediaFiles.length > 0
                  ? (item as any).mediaFiles
                  : [];

              const coverMedia = getCoverImageMedia(rawMedia);
              const resolvedFromMedia = rentMediaUrl(
                coverMedia?.fileUrl ||
                coverMedia?.mediaUrl ||
                coverMedia?.url ||
                coverMedia?.path ||
                coverMedia?.filePath,
              );

              const imgUrl = (directImage ? rentMediaUrl(directImage) : resolvedFromMedia) || '';
              const primaryPrice = isLease
                ? item.leaseAmount || item.depositAmount || (item as any).securityDeposit || item.monthlyRent
                : item.monthlyRent || item.depositAmount || (item as any).securityDeposit || item.leaseAmount;
              const priceStr = primaryPrice ? formatCurrency(primaryPrice) : '';
              const locationStr = [item.area, item.city].filter(Boolean).join(', ') || 'Bengaluru';
              const titleStr =
                item.aboutProperty ||
                item.propertyTitle ||
                `${item.bedroomType || ''} ${item.propertyType || 'Property'}`.trim() ||
                'Verified Residence';
              const bhkLabel = item.bedroomType || (item.noOfBedrooms ? `${item.noOfBedrooms} BHK` : null);
              const durationStr = isLease ? (item.leaseDuration || item.depositDuration || 'Fixed Lease') : 'Lease';

              return (
                <Pressable
                  style={({ pressed }) => [styles.card, pressed && { opacity: 0.96 }]}
                  onPress={() =>
                    nav.navigate('RentDetail', { id: item.id, listingType, initialImageUrl: imgUrl || undefined })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${titleStr}, ${priceStr} in ${locationStr}`}>
                  {/* Spacious 16:9 Media Cover */}
                  <View style={styles.imageContainer}>
                    <RemoteImage
                      uri={imgUrl}
                      fallbackText="No photo uploaded"
                      showLoadingText={false}
                      style={styles.image}
                      aspectRatio={16 / 9}
                      rounded={false}
                    />
                    <View style={styles.badgeRow}>
                      <View style={styles.leftImageBadges}>
                        <View style={[styles.leaseTag, isLease ? styles.tagTeal : styles.tagNavy]}>
                          <AppText variant="caption" color="#FFFFFF" style={styles.badgeText}>
                            {isLease ? 'FOR LEASE' : 'FOR RENT'}
                          </AppText>
                        </View>
                        <View style={styles.verifiedGlassTag}>
                          <Icon name="shield" size={10} color="#FFFFFF" />
                          <AppText variant="caption" color="#FFFFFF" style={styles.verifiedGlassText}>
                            Verified
                          </AppText>
                        </View>
                      </View>
                      <WatchlistHeartButton
                        item={{
                          id: item.id,
                          listingType,
                          title: titleStr,
                          price: primaryPrice || 0,
                          location: locationStr,
                          propertyType: item.propertyType,
                          bedroomType: item.bedroomType,
                          areaSqft: item.areaSqft,
                          noOfBedrooms: item.noOfBedrooms,
                          noOfBathrooms: item.noOfBathrooms,
                          furnishingType: item.furnishingType,
                          city: item.city,
                          mediaCount: rawMedia.length,
                          amenities: item.amenities,
                          isPremium: isLease,
                          imageUrl: imgUrl,
                          addedAt: new Date().toISOString(),
                        }}
                        size={34}
                        iconSize={16}
                      />
                    </View>
                    <View style={styles.bottomImageBadges}>
                      <View style={styles.imageDarkPill}>
                        <Icon name="mapPin" size={11} color="#FFFFFF" />
                        <AppText variant="caption" color="#FFFFFF" style={styles.imageDarkPillText} numberOfLines={1}>
                          {item.city || locationStr}
                        </AppText>
                      </View>
                      {rawMedia.length > 0 ? (
                        <View style={styles.imageDarkPill}>
                          <Icon name="image" size={11} color="#FFFFFF" />
                          <AppText variant="caption" color="#FFFFFF" style={styles.imageDarkPillText}>
                            {rawMedia.length}
                          </AppText>
                        </View>
                      ) : null}
                    </View>
                  </View>

                  {/* Content Body */}
                  <View style={styles.cardBody}>
                    <View style={styles.priceRow}>
                      <View style={styles.priceWrap}>
                        <AppText variant="h3" color="#17365D" style={styles.priceText} numberOfLines={1}>
                          {priceStr}
                        </AppText>
                      </View>
                    </View>

                    {/* <AppText variant="description" color="#334155" style={styles.title}>
                    {titleStr}
                  </AppText> */}

                    <View style={styles.locationRow}>
                      <Icon name="mapPin" size={13} color="#940106" />
                      <AppText variant="caption" color="#64748B" numberOfLines={1} style={styles.locationText}>
                        {locationStr}
                      </AppText>
                    </View>

                    {/* Feature & Specification Strip (NoBroker-style 3-Col) */}
                    <View style={styles.nbSpecStrip}>
                      <View style={styles.nbSpecCol}>
                        <View style={styles.nbSpecIconRow}>
                          <Icon name="bed" size={12} color="#17365D" />
                          <AppText variant="label" color="#17365D" numberOfLines={1}>
                            {bhkLabel || item.propertyType || 'Home'}
                          </AppText>
                        </View>
                        <AppText variant="caption" color="#64748B" numberOfLines={1}>
                          Config
                        </AppText>
                      </View>
                      <View style={styles.nbSpecDivider} />
                      <View style={styles.nbSpecCol}>
                        <View style={styles.nbSpecIconRow}>
                          <Icon name="maximize" size={11} color="#0F172A" />
                          <AppText variant="label" color="#0F172A" numberOfLines={1}>
                            {item.areaSqft ? formatSqft(item.areaSqft) : 'Standard'}
                          </AppText>
                        </View>
                        <AppText variant="caption" color="#64748B" numberOfLines={1}>
                          Built-up Area
                        </AppText>
                      </View>
                      <View style={styles.nbSpecDivider} />
                      <View style={styles.nbSpecCol}>
                        <View style={styles.nbSpecIconRow}>
                          <Icon name="home" size={11} color="#0F172A" />
                          <AppText variant="label" color="#0F172A" numberOfLines={1}>
                            {item.furnishingType || 'Standard'}
                          </AppText>
                        </View>
                        <AppText variant="caption" color="#64748B" numberOfLines={1}>
                          Furnishing
                        </AppText>
                      </View>
                    </View>

                    {Array.isArray(item.amenities) && item.amenities.length > 0 ? (
                      <View style={styles.amenityPreviewRow}>
                        {item.amenities.slice(0, 3).map((amenity, aIdx) => (
                          <View key={`am-${aIdx}`} style={styles.amenityMiniChip}>
                            <AppText variant="caption" color="#475569" style={styles.amenityMiniText} numberOfLines={1}>
                              {String(amenity)}
                            </AppText>
                          </View>
                        ))}
                        {item.amenities.length > 3 ? (
                          <AppText variant="caption" color="#17365D" style={styles.amenityMoreText}>
                            +{item.amenities.length - 3} more
                          </AppText>
                        ) : null}
                      </View>
                    ) : null}

                    {/* Footer CTA + Owner Contact */}
                    <View style={styles.cardFooterRow}>
                      <View style={{ flex: 1 }}>
                        <OwnerContactCard
                          propertyId={item.id}
                          propertyType={listingType}
                          propertyTitle={titleStr}
                          propertyLocation={locationStr}
                          propertyPrice={primaryPrice ?? undefined}
                          propertyCategory={item.propertyType}
                          compact
                        />
                      </View>
                      <Pressable
                        onPress={() =>
                          nav.navigate('RentDetail', { id: item.id, listingType, initialImageUrl: imgUrl || undefined })
                        }
                        style={styles.detailsPillBtn}
                        accessibilityRole="button">
                        <AppText variant="caption" color="#FFFFFF" style={styles.detailsPillText}>
                          Details
                        </AppText>
                        <Icon name="arrowRight" size={12} color="#FFFFFF" />
                      </Pressable>
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </Screen>

      {/* NoBroker-Style Filters & Sort Bottom Sheet Modal */}
      <Modal
        visible={filtersOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFiltersOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '88%', paddingTop: 14, paddingBottom: Math.max(insets.bottom, 14) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
              <View>
                <AppText variant="h3" color="#0F172A" style={{ fontWeight: '800' }}>Filters &amp; Sort</AppText>
                <AppText variant="caption" color="#64748B">{filtered.length} properties matching</AppText>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {activeFilterCount > 0 ? (
                  <Pressable onPress={clearAllFilters} hitSlop={8}>
                    <AppText variant="caption" color="#940106" style={{ fontWeight: '700' }}>Reset all</AppText>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setFiltersOpen(false)} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="x" size={18} color="#475569" />
                </Pressable>
              </View>
            </View>

            <ScrollView contentContainerStyle={{ padding: 18, gap: 18 }} showsVerticalScrollIndicator={false}>
              {/* Sort */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Sort by</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {SORT_OPTIONS.map(opt => {
                    const active = sortMode === opt.key;
                    return (
                      <Pressable key={opt.key} onPress={() => setSortMode(opt.key)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: active ? '#17365D' : '#CBD5E1', backgroundColor: active ? '#17365D' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : '#334155'} style={{ fontWeight: '600' }}>{opt.label}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Property Type */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Property type</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FILTER_PROPERTY_TYPES.map(pt => {
                    const active = selectedType.toLowerCase() === pt.toLowerCase();
                    return (
                      <Pressable key={pt} onPress={() => setSelectedType(active ? 'ALL' : pt)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: active ? '#940106' : '#CBD5E1', backgroundColor: active ? '#940106' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : '#334155'} style={{ fontWeight: '600' }}>{pt}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Bedrooms */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Bedrooms</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FILTER_BEDROOMS.map(b => {
                    const active = selectedBedrooms.includes(b);
                    return (
                      <Pressable key={b} onPress={() => toggleMulti(setSelectedBedrooms, b)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: active ? '#17365D' : '#CBD5E1', backgroundColor: active ? '#17365D' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : '#334155'} style={{ fontWeight: '600' }}>{b}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Deposit */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Deposit</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FILTER_DEPOSIT_RANGES.map(r => {
                    const active = selectedDepositKey === r.key;
                    return (
                      <Pressable key={r.key} onPress={() => setSelectedDepositKey(active ? null : r.key)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: active ? '#17365D' : '#CBD5E1', backgroundColor: active ? '#17365D' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : '#334155'} style={{ fontWeight: '600' }}>{r.label}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Area */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Area</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FILTER_AREA_RANGES.map(r => {
                    const active = selectedAreaKey === r.key;
                    return (
                      <Pressable key={r.key} onPress={() => setSelectedAreaKey(active ? null : r.key)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: active ? '#17365D' : '#CBD5E1', backgroundColor: active ? '#17365D' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : '#334155'} style={{ fontWeight: '600' }}>{r.label}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Preferred for */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Preferred for</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FILTER_PREFERRED_FOR.map(pf => {
                    const active = selectedPreferredFor.includes(pf);
                    return (
                      <Pressable key={pf} onPress={() => toggleMulti(setSelectedPreferredFor, pf)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: active ? '#17365D' : '#CBD5E1', backgroundColor: active ? '#17365D' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : '#334155'} style={{ fontWeight: '600' }}>{pf}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Furnishing */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Furnishing</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FILTER_FURNISHING.map(f => {
                    const active = selectedFurnishing.includes(f);
                    return (
                      <Pressable key={f} onPress={() => toggleMulti(setSelectedFurnishing, f)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: active ? '#17365D' : '#CBD5E1', backgroundColor: active ? '#17365D' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : '#334155'} style={{ fontWeight: '600' }}>{f}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Property Amenities */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Property Amenities</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FILTER_AMENITIES.map(a => {
                    const active = selectedAmenities.includes(a);
                    return (
                      <Pressable key={a} onPress={() => toggleMulti(setSelectedAmenities, a)} style={{ paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: active ? '#940106' : '#CBD5E1', backgroundColor: active ? '#FEF2F2' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#940106' : '#334155'} style={{ fontWeight: active ? '700' : '500', fontSize: 12 }}>{a}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Nearby Facilities */}
              <View style={{ gap: 8 }}>
                <AppText variant="label" color="#0F172A" style={{ fontWeight: '700' }}>Nearby Facilities</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FILTER_NEARBY.map(n => {
                    const active = selectedNearby.includes(n);
                    return (
                      <Pressable key={n} onPress={() => toggleMulti(setSelectedNearby, n)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: active ? '#17365D' : '#CBD5E1', backgroundColor: active ? '#17365D' : '#FFFFFF' }}>
                        <AppText variant="caption" color={active ? '#FFFFFF' : '#334155'} style={{ fontWeight: '600' }}>{n}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
              <Pressable onPress={clearAllFilters} style={{ height: 44, paddingHorizontal: 18, borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' }}>
                <AppText variant="label" color="#334155" style={{ fontWeight: '700' }}>Clear</AppText>
              </Pressable>
              <Pressable
                onPress={() => {
                  setFiltersOpen(false);
                  void updateCriteria(currentSearchCriteria).then(() =>
                    submitCriteria(currentSearchCriteria),
                  );
                }}
                style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: '#17365D', alignItems: 'center', justifyContent: 'center' }}>
                <AppText variant="label" color="#FFFFFF" style={{ fontWeight: '700' }}>
                  Show {filtered.length} Properties
                </AppText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screenBg: { flex: 1, backgroundColor: '#F4F7FB' },
  flex: { flex: 1 },
  header: {
    backgroundColor: '#17365D',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0F2440',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 6,
  },
  headerBgImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.22,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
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
    letterSpacing: 0.9,
    fontSize: 10,
  },
  headerTitle: {
    fontWeight: '900',
  },
  postBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    gap: 5,
  },
  postBtnText: {
    fontWeight: '800',
    fontSize: 12,
  },
  sortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    gap: 5,
  },
  sortPillText: {
    fontWeight: '700',
    fontSize: 11.5,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.ink,
    padding: 0,
  },
  modeSegmentRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    padding: 4,
    borderRadius: radius.pill,
  },
  modeSegmentPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSegmentPillActive: {
    backgroundColor: '#FFFFFF',
  },
  modeSegmentText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  modeSegmentTextActive: {
    fontWeight: '800',
  },
  filterBarWrap: {
    paddingTop: 10,
    paddingBottom: 4,
  },
  tabScrollContent: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: '#DCE5F0',
    backgroundColor: colors.white,
    gap: 6,
  },
  tabActive: {
    backgroundColor: '#17365D',
    borderColor: '#17365D',
  },
  tabText: {
    fontWeight: '700',
    fontSize: 12,
  },
  badgeCount: {
    backgroundColor: '#EEF4FA',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
  },
  badgeCountActive: {
    backgroundColor: '#FFFFFF',
  },
  badgeCountText: {
    fontSize: 10,
    fontWeight: '800',
  },
  listContent: {
    padding: spacing.md,
    gap: 14,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#DCE5F0',
    shadowColor: '#17365D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  imageContainer: {
    width: '100%',
    backgroundColor: '#E2E8F0',
    position: 'relative',
  },
  image: {
    width: '100%',
  },
  badgeRow: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  leaseTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  tagNavy: {
    backgroundColor: 'rgba(23, 54, 93, 0.92)',
  },
  tagTeal: {
    backgroundColor: 'rgba(148, 1, 6, 0.94)',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  cardBody: {
    padding: 14,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  priceWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceText: {
    fontWeight: '900',
    fontSize: 19,
  },
  priceDurationText: {
    fontWeight: '600',
    fontSize: 12,
    marginLeft: 2,
  },
  durationPill: {
    backgroundColor: '#FDF2F2',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBEAE3',
  },
  durationLabel: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  title: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '400',
    marginBottom: 6,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 10,
  },
  locationText: {
    flex: 1,
    fontSize: 12.5,
  },
  specRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  specChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F4F7FB',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  specChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EDF2F7',
  },
  detailsPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#17365D',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  detailsPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  nbSpecStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 9,
    paddingHorizontal: 6,
    marginBottom: 10,
  },
  nbSpecCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  nbSpecDivider: {
    width: 1,
    height: 26,
    backgroundColor: '#E2E8F0',
  },
  nbSpecIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  resultsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  resultsCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resultsGreenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#940106',
  },
  resultsCountText: {
    fontWeight: '700',
    fontSize: 12.5,
  },
  resultsSortChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  resultsSortText: {
    fontWeight: '700',
    fontSize: 11,
  },
  leftImageBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  verifiedGlassTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  verifiedGlassText: {
    fontSize: 10,
    fontWeight: '700',
  },
  bottomImageBadges: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  imageDarkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    maxWidth: '72%',
  },
  imageDarkPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  amenityPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  amenityMiniChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  amenityMiniText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  amenityMoreText: {
    fontSize: 11,
    fontWeight: '700',
  },
  skeletonCard: {
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    marginBottom: 14,
  },
  skeletonMedia: {
    width: '100%',
    height: 190,
    backgroundColor: '#E2E8F0',
  },
  skeletonBody: {
    padding: 14,
    gap: 10,
  },
  skeletonLine: {
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
  },
  skeletonGrid: {
    height: 48,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    marginTop: 4,
  },
});

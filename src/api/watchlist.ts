import { useEffect, useState } from 'react';
import ReactNativeBlobUtil from 'react-native-blob-util';
import type { Id, RentListingType, RentProperty } from '../types/api';
import { getCoverImageMedia, resolveMediaUrl } from '../utils/media';
import { getMyPropertyInterests, togglePropertyInterest } from './propertyInterests';
import { getAllRentalListings, getRentalDetails } from './rent';
import { sessionStore } from './auth';

export interface WatchlistItem {
  id: Id;
  listingType: RentListingType;
  title: string;
  price: number;
  location: string;
  propertyType?: string;
  bedroomType?: string;
  areaSqft?: number | null;
  noOfBedrooms?: number | null;
  noOfBathrooms?: number | null;
  furnishingType?: string;
  city?: string;
  mediaCount?: number;
  amenities?: unknown;
  isPremium?: boolean;
  imageUrl?: string;
  addedAt: string;
  status?: string;
  assignedStaffId?: number | null;
  followupNote?: string;
  nextFollowupAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

type StoreListener = (items: WatchlistItem[], ready: boolean, error: string | null) => void;
type ToastListener = (data: { item: WatchlistItem; action: 'added' }) => void;
type DataRecord = Record<string, unknown>;

let watchlistItems: WatchlistItem[] = [];
let currentUserKey: string | null = null;
let ready = false;
let watchlistError: string | null = null;
let loadGeneration = 0;
const itemMetadata = new Map<string, WatchlistItem>();
const removedPropertyIds = new Set<string>();
const listeners: Set<StoreListener> = new Set();
const toastListeners: Set<ToastListener> = new Set();

let _blobFs: any = null;
let _watchlistFilePath: string | null = null;
let _legacyMetadataPath: string | null = null;

function getWatchlistFs(): { fs: any; path: string; legacyPath: string } | null {
  try {
    if (!_blobFs) {
       
      const rn = require('react-native-blob-util');
      _blobFs = (rn.default ?? rn)?.fs ?? null;
    }
    if (!_blobFs || typeof _blobFs.dirs?.DocumentDir !== 'string') return null;
    if (!_watchlistFilePath) {
      _watchlistFilePath = `${_blobFs.dirs.DocumentDir}/watchlist_items_v3.json`;
      _legacyMetadataPath = `${_blobFs.dirs.DocumentDir}/watchlist_metadata_v2.json`;
    }
    return { fs: _blobFs, path: _watchlistFilePath, legacyPath: _legacyMetadataPath! };
  } catch {
    return null;
  }
}

async function loadPersistedData(): Promise<boolean> {
  const ctx = getWatchlistFs();
  if (!ctx || !ctx.fs || typeof ctx.fs.exists !== 'function') return false;

  try {
    // 1. Try modern v3 format first
    const existsV3 = await ctx.fs.exists(ctx.path);
    if (existsV3) {
      const content = await ctx.fs.readFile(ctx.path, 'utf8');
      const parsed = JSON.parse(content);
      if (parsed && typeof parsed === 'object') {
        const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
        const rawMeta = parsed.metadata && typeof parsed.metadata === 'object' ? parsed.metadata : {};
        const rawRemoved = Array.isArray(parsed.removedIds) ? parsed.removedIds : [];

        rawRemoved.forEach((id: any) => {
          if (id !== undefined && id !== null) {
            removedPropertyIds.add(String(id));
          }
        });

        Object.entries(rawMeta).forEach(([k, v]) => {
          if (v && typeof v === 'object' && !removedPropertyIds.has(String(k))) {
            const rawV = v as WatchlistItem;
            const normMeta = {
              ...rawV,
              imageUrl: (typeof rawV.imageUrl === 'string' && rawV.imageUrl.trim())
                ? resolveMediaUrl(rawV.imageUrl)
                : '',
            };
            itemMetadata.set(String(k), normMeta as WatchlistItem);
          }
        });

        if (rawItems.length > 0) {
          const map = new Map<string, WatchlistItem>();
          rawItems.forEach((it: any) => {
            if (it && it.id !== undefined && it.id !== null) {
              const idStr = String(it.id);
              if (!removedPropertyIds.has(idStr)) {
                const normItem = {
                  ...it,
                  imageUrl: (typeof it.imageUrl === 'string' && it.imageUrl.trim())
                    ? resolveMediaUrl(it.imageUrl)
                    : '',
                };
                map.set(idStr, normItem as WatchlistItem);
                itemMetadata.set(idStr, normItem as WatchlistItem);
              }
            }
          });
          watchlistItems = [...map.values()];
          return true;
        }
      }
    }

    // 2. Fallback to legacy v2 metadata file if v3 doesn't exist yet
    const existsV2 = await ctx.fs.exists(ctx.legacyPath);
    if (existsV2) {
      const content = await ctx.fs.readFile(ctx.legacyPath, 'utf8');
      const parsed = JSON.parse(content);
      if (parsed && typeof parsed === 'object') {
        const legacyItems: WatchlistItem[] = [];
        Object.entries(parsed).forEach(([k, v]) => {
          if (v && typeof v === 'object') {
            const idStr = String(k);
            if (!removedPropertyIds.has(idStr)) {
              const rawItem = v as WatchlistItem;
              const normItem = {
                ...rawItem,
                imageUrl: (typeof rawItem.imageUrl === 'string' && rawItem.imageUrl.trim())
                  ? resolveMediaUrl(rawItem.imageUrl)
                  : '',
              };
              itemMetadata.set(idStr, normItem as WatchlistItem);
              legacyItems.push(normItem as WatchlistItem);
            }
          }
        });
        if (legacyItems.length > 0) {
          watchlistItems = legacyItems;
          return true;
        }
      }
    }
  } catch {
    // Disk read fallback
  }
  return false;
}

async function savePersistedData(): Promise<void> {
  const ctx = getWatchlistFs();
  if (!ctx || !ctx.fs || typeof ctx.fs.writeFile !== 'function') return;

  try {
    const metaObj: Record<string, WatchlistItem> = {};
    itemMetadata.forEach((v, k) => {
      if (!removedPropertyIds.has(k)) {
        metaObj[k] = v;
      }
    });

    const payload = {
      version: 3,
      updatedAt: new Date().toISOString(),
      items: watchlistItems.filter(it => !removedPropertyIds.has(String(it.id))),
      metadata: metaObj,
      removedIds: Array.from(removedPropertyIds),
    };

    await ctx.fs.writeFile(ctx.path, JSON.stringify(payload), 'utf8');
    // Also save legacy map for backward compatibility
    await ctx.fs.writeFile(ctx.legacyPath, JSON.stringify(metaObj), 'utf8');
  } catch {
    // Disk write fallback
  }
}

function getUserKey(): string | null {
  const session = sessionStore.getSession();
  if (!session || !session.user) return null;
  const identity = session.user.email?.trim().toLowerCase()
    || String(session.user.phone || '').trim()
    || String(session.user.id ?? '').trim();
  return identity ? `${session.user.role || 'USER'}:${identity}` : 'authenticated_user';
}

function isRecord(value: unknown): value is DataRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getFirst(record: DataRecord, keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key];
  }
  return undefined;
}

function getString(record: DataRecord, keys: string[], fallback: string): string {
  const value = getFirst(record, keys);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
}

function getNumber(record: DataRecord, keys: string[]): number {
  const value = getFirst(record, keys);
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseLocation(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const parts = [obj.area, obj.city, obj.state].filter(p => typeof p === 'string' && (p as string).trim());
    if (parts.length > 0) return parts.join(', ');
  }
  return '';
}

function resolveItemImage(property: DataRecord, matchedListing?: RentProperty, metadata?: WatchlistItem): string {
  // 1. Direct explicit image fields on property
  const directPropertyImage = getFirst(property, [
    'imageUrl',
    'primaryImageUrl',
    'coverImageUrl',
    'thumbnailUrl',
    'mediaUrl',
    'url',
  ]);
  if (
    typeof directPropertyImage === 'string' &&
    directPropertyImage.trim() &&
    directPropertyImage !== 'null' &&
    directPropertyImage !== 'undefined'
  ) {
    return resolveMediaUrl(directPropertyImage);
  }

  // 2. Media arrays on property
  const rawPropertyMedia = Array.isArray(property.media) && property.media.length > 0
    ? property.media
    : Array.isArray(property.mediaFiles) && property.mediaFiles.length > 0
      ? property.mediaFiles
      : [];
  if (rawPropertyMedia.length > 0) {
    const cover = getCoverImageMedia(rawPropertyMedia as any);
    const mediaVal = cover?.fileUrl || cover?.mediaUrl || cover?.url || cover?.path || cover?.filePath;
    if (typeof mediaVal === 'string' && mediaVal.trim()) {
      return resolveMediaUrl(mediaVal);
    }
  }

  // 3. Matched listing from rental/lease catalog
  if (matchedListing) {
    const listingDirect =
      (typeof matchedListing.primaryImageUrl === 'string' && matchedListing.primaryImageUrl) ||
      (typeof matchedListing.imageUrl === 'string' && matchedListing.imageUrl) ||
      (typeof (matchedListing as any).coverImageUrl === 'string' && (matchedListing as any).coverImageUrl);
    if (listingDirect && listingDirect.trim() && listingDirect !== 'null' && listingDirect !== 'undefined') {
      return resolveMediaUrl(listingDirect);
    }

    const rawListingMedia = Array.isArray(matchedListing.media) && matchedListing.media.length > 0
      ? matchedListing.media
      : Array.isArray((matchedListing as any).mediaFiles) && (matchedListing as any).mediaFiles.length > 0
        ? (matchedListing as any).mediaFiles
        : [];
    if (rawListingMedia.length > 0) {
      const cover = getCoverImageMedia(rawListingMedia as any);
      const mediaVal = cover?.fileUrl || cover?.mediaUrl || cover?.url || cover?.path || cover?.filePath;
      if (typeof mediaVal === 'string' && mediaVal.trim()) {
        return resolveMediaUrl(mediaVal);
      }
    }
  }

  // 4. Previously saved metadata image
  if (metadata?.imageUrl && typeof metadata.imageUrl === 'string' && metadata.imageUrl.trim()) {
    return resolveMediaUrl(metadata.imageUrl);
  }

  // 5. No uploaded photo -> return empty string so RemoteImage shows "No photo uploaded"
  return '';
}

function parseListingType(val: unknown): RentListingType {
  const str = String(val ?? '').toUpperCase();
  return str === 'LEASE' ? 'LEASE' : 'RENT';
}

function extractInterestRecords(response: unknown): DataRecord[] {
  let value = response;
  for (let depth = 0; depth < 4; depth += 1) {
    if (Array.isArray(value)) return value.filter(isRecord);
    if (!isRecord(value)) break;
    const records = getFirst(value, ['interests', 'propertyInterests', 'items', 'content', 'properties', 'data']);
    if (Array.isArray(records)) return records.filter(isRecord);
    if ('data' in value && value.data !== value) {
      value = value.data;
      continue;
    }
    break;
  }
  if (value === null || value === undefined) {
    return [];
  }
  if (Array.isArray(value)) return value.filter(isRecord);
  return [];
}

function toWatchlistItem(record: DataRecord, listingMap?: Map<string, RentProperty>): WatchlistItem {
  const property = isRecord(record.property)
    ? record.property
    : isRecord(record.propertyDetails)
      ? record.propertyDetails
      : record;
  const propertyId = getFirst(record, ['propertyId', 'property_id'])
    ?? getFirst(property, ['propertyId', 'id']);
  if ((typeof propertyId !== 'number' && typeof propertyId !== 'string') || !String(propertyId).trim()) {
    throw new Error('A property-interest record is missing its property ID.');
  }

  const idStr = String(propertyId);
  const metadata = itemMetadata.get(idStr);
  const matchedListing = listingMap?.get(idStr);

  const typeValue = getString(record, ['listingType', 'rentLeaseType', 'propertyType'], '')
    .toUpperCase();
  const propertyTypeValue = getString(property, ['listingType', 'rentLeaseType', 'propertyType'], '')
    .toUpperCase();
  const listingType: RentListingType = typeValue === 'LEASE' || propertyTypeValue === 'LEASE'
    ? 'LEASE'
    : typeValue === 'RENT' || propertyTypeValue === 'RENT'
      ? 'RENT'
      : (matchedListing?.listingType ? parseListingType(matchedListing.listingType) : (metadata?.listingType ?? 'RENT'));

  const resolvedImage = resolveItemImage(property, matchedListing, metadata);

  const title = getString(property, ['aboutProperty', 'propertyTitle', 'title', 'name', 'bedroomType'], '')
    || (typeof matchedListing?.aboutProperty === 'string' ? matchedListing.aboutProperty : '')
    || (typeof (matchedListing as unknown as Record<string, unknown>)?.propertyTitle === 'string' ? (matchedListing as unknown as Record<string, unknown>).propertyTitle as string : '')
    || (typeof matchedListing?.bedroomType === 'string' ? matchedListing.bedroomType : '')
    || (metadata?.title && metadata.title !== 'Property' ? metadata.title : '')
    || `Property #${idStr}`;

  const matchedRecord = (matchedListing as unknown as Record<string, unknown> | undefined) ?? {};
  const price = getNumber(property, [
    ...(listingType === 'LEASE'
      ? ['leaseAmount', 'depositAmount', 'securityDeposit', 'monthlyRent', 'rentAmount', 'price']
      : ['monthlyRent', 'depositAmount', 'securityDeposit', 'leaseAmount', 'rentAmount', 'price']),
  ])
    || (listingType === 'LEASE'
      ? getNumber(matchedRecord, ['leaseAmount', 'depositAmount', 'securityDeposit', 'monthlyRent'])
      : getNumber(matchedRecord, ['monthlyRent', 'depositAmount', 'securityDeposit', 'leaseAmount']))
    || metadata?.price
    || 0;

  const propertyAreaCity = [
    getString(property, ['area'], ''),
    getString(property, ['city'], ''),
  ].filter(Boolean).join(', ');
  const matchedAreaCity = [
    typeof matchedListing?.area === 'string' ? matchedListing.area : '',
    typeof matchedListing?.city === 'string' ? matchedListing.city : '',
  ].filter(Boolean).join(', ');

  const location = getString(property, ['location', 'address'], '')
    || propertyAreaCity
    || parseLocation(matchedListing?.location)
    || matchedAreaCity
    || (typeof matchedListing?.city === 'string' ? matchedListing.city : '')
    || metadata?.location
    || '';

  const city = getString(property, ['city'], '')
    || (typeof matchedListing?.city === 'string' ? matchedListing.city : '')
    || metadata?.city
    || '';

  const furnishingType = getString(property, ['furnishingType', 'furnishing'], '')
    || (typeof matchedListing?.furnishingType === 'string' ? matchedListing.furnishingType : '')
    || metadata?.furnishingType
    || '';

  const rawMediaList = Array.isArray(property.media) && property.media.length > 0
    ? property.media
    : Array.isArray(matchedListing?.media) && matchedListing.media.length > 0
      ? matchedListing.media
      : [];
  const mediaCount = rawMediaList.length || metadata?.mediaCount || 0;

  const propertyType = getString(property, ['propertyCategory', 'category'], '')
    || (typeof matchedListing?.propertyType === 'string' ? matchedListing.propertyType : '')
    || metadata?.propertyType
    || '';

  const bedroomType = getString(property, ['bedroomType'], '')
    || (typeof matchedListing?.bedroomType === 'string' ? matchedListing.bedroomType : '')
    || metadata?.bedroomType
    || '';

  const areaSqft = getNumber(property, ['areaSqft', 'carpetAreaSqft'])
    || (typeof matchedListing?.areaSqft === 'number' ? matchedListing.areaSqft : null)
    || metadata?.areaSqft
    || null;

  const noOfBedrooms = getNumber(property, ['noOfBedrooms', 'bedrooms'])
    || (typeof matchedListing?.noOfBedrooms === 'number' ? matchedListing.noOfBedrooms : null)
    || metadata?.noOfBedrooms
    || null;

  const noOfBathrooms = getNumber(property, ['noOfBathrooms', 'bathrooms'])
    || (typeof matchedListing?.noOfBathrooms === 'number' ? matchedListing.noOfBathrooms : null)
    || metadata?.noOfBathrooms
    || null;

  const amenities = getFirst(property, ['amenities'])
    ?? matchedListing?.amenities
    ?? metadata?.amenities;

  const isPremium = typeof property.isPremium === 'boolean'
    ? property.isPremium
    : typeof matchedListing?.isPremium === 'boolean'
      ? matchedListing.isPremium
      : metadata?.isPremium;

  return {
    ...metadata,
    id: propertyId,
    listingType,
    title,
    price,
    location,
    propertyType,
    bedroomType,
    areaSqft,
    noOfBedrooms,
    noOfBathrooms,
    furnishingType: furnishingType || undefined,
    city: city || undefined,
    mediaCount: mediaCount || undefined,
    amenities,
    isPremium,
    imageUrl: resolvedImage || '',
    addedAt: getString(record, ['createdAt', 'addedAt'], metadata?.addedAt ?? new Date().toISOString()),
    status: getString(record, ['status', 'interestStatus'], metadata?.status ?? ''),
    assignedStaffId:
      typeof record.assignedStaffId === 'number' ? record.assignedStaffId : metadata?.assignedStaffId ?? null,
    followupNote: getString(record, ['note', 'followupNote', 'lastNote'], metadata?.followupNote ?? ''),
    nextFollowupAt: getString(record, ['nextFollowupAt', 'followupAt'], metadata?.nextFollowupAt ?? ''),
    createdAt: getString(record, ['createdAt'], metadata?.createdAt ?? ''),
    updatedAt: getString(record, ['updatedAt'], metadata?.updatedAt ?? ''),
  };
}

function notify(): void {
  const items = [...watchlistItems];
  listeners.forEach(listener => listener(items, ready, watchlistError));
}

async function loadCurrentUser(force = false): Promise<void> {
  const userKey = getUserKey();
  if (!force && currentUserKey === userKey && ready && watchlistItems.length > 0) return;

  currentUserKey = userKey;
  const generation = ++loadGeneration;

  // 1. Immediately restore persisted data from disk if memory is empty
  if (watchlistItems.length === 0) {
    await loadPersistedData();
    if (generation !== loadGeneration) return;
    if (watchlistItems.length > 0) {
      ready = true;
      watchlistError = null;
      notify();
    }
  }

  // If user is guest/unauthenticated, we are ready with the locally saved items!
  if (!userKey) {
    ready = true;
    watchlistError = null;
    notify();
    return;
  }

  // 2. Fetch interest records and listings to sync with server in background
  try {
    const [listingsResult, interestResult] = await Promise.allSettled([
      getAllRentalListings(),
      getMyPropertyInterests(),
    ]);

    if (generation !== loadGeneration) return;

    const listings = listingsResult.status === 'fulfilled' ? listingsResult.value : [];
    const listingMap = new Map<string, RentProperty>();
    listings.forEach(l => {
      listingMap.set(String(l.id), l);
    });

    // Start with all existing locally saved items that have not been removed
    const unique = new Map<string, WatchlistItem>();
    watchlistItems.forEach(item => {
      const key = String(item.id);
      if (!removedPropertyIds.has(key)) {
        unique.set(key, item);
      }
    });
    itemMetadata.forEach((metaItem, key) => {
      if (!removedPropertyIds.has(key) && !unique.has(key)) {
        unique.set(key, metaItem);
      }
    });

    // Merge server records if available
    if (interestResult.status === 'fulfilled') {
      try {
        const records = extractInterestRecords(interestResult.value);
        records.forEach(record => {
          const item = toWatchlistItem(record, listingMap);
          const key = String(item.id);
          // CRITICAL: If the user explicitly removed this property, never re-add it from server records!
          if (removedPropertyIds.has(key)) {
            return;
          }
          const existing = unique.get(key) || itemMetadata.get(key);
          const finalImage = (item.imageUrl && item.imageUrl.trim() && !item.imageUrl.includes('undefined'))
            ? item.imageUrl
            : (existing?.imageUrl && existing.imageUrl.trim() && !existing.imageUrl.includes('undefined') && !existing.imageUrl.includes('images.unsplash.com'))
              ? existing.imageUrl
              : '';
          const merged: WatchlistItem = {
            ...existing,
            ...item,
            imageUrl: finalImage,
            title: item.title && item.title !== 'Residential Property' ? item.title : (existing?.title || item.title),
            price: item.price || existing?.price || 0,
            location: item.location || existing?.location || '',
          };
          unique.set(key, merged);
          itemMetadata.set(key, merged);
        });
      } catch {
        // Server parse error; local items remain safe
      }
    }

    // Hydrate any items still missing image or title using listings or per-property detail lookup
    const missingDetailKeys: string[] = [];
    unique.forEach((item, key) => {
      if (!listingMap.has(key) && (!item.title || item.title.startsWith('Property #'))) {
        missingDetailKeys.push(key);
      }
    });
    if (missingDetailKeys.length > 0) {
      await Promise.allSettled(
        missingDetailKeys.map(async key => {
          const existing = unique.get(key);
          if (!existing) return;
          try {
            const detail = await getRentalDetails(existing.id, existing.listingType);
            if (detail) {
              listingMap.set(key, detail);
            }
          } catch {
            // Graceful fallback to Property #<propertyId>
          }
        }),
      );
    }

    unique.forEach((item, key) => {
      const match = listingMap.get(key);
      if (match) {
        item.imageUrl = resolveItemImage({}, match);
        if (!item.title || item.title === 'Residential Property' || item.title.startsWith('Property #')) {
          item.title = (typeof match.aboutProperty === 'string' ? match.aboutProperty : '')
            || (typeof (match as any).propertyTitle === 'string' ? (match as any).propertyTitle : '')
            || (typeof match.bedroomType === 'string' ? match.bedroomType : '')
            || item.title;
        }
        if (!item.price) {
          const m = match as unknown as Record<string, unknown>;
          item.price = (match.listingType === 'LEASE'
            ? getNumber(m, ['leaseAmount', 'depositAmount', 'securityDeposit', 'monthlyRent'])
            : getNumber(m, ['monthlyRent', 'depositAmount', 'securityDeposit', 'leaseAmount'])) || 0;
        }
        const matchAreaCity = [match.area, match.city].filter(Boolean).join(', ');
        if (!item.location || (matchAreaCity && !item.location.includes(',') && matchAreaCity.includes(','))) {
          item.location = parseLocation(match.location) || matchAreaCity || match.city || item.location || '';
        }
        if (!item.city && match.city) {
          item.city = match.city;
        }
        if (!item.furnishingType && match.furnishingType) {
          item.furnishingType = match.furnishingType;
        }
        if (!item.areaSqft && match.areaSqft) {
          item.areaSqft = match.areaSqft;
        }
        if (!item.bedroomType && match.bedroomType) {
          item.bedroomType = match.bedroomType;
        }
        if (!item.propertyType && match.propertyType) {
          item.propertyType = match.propertyType;
        }
        if (!item.mediaCount && Array.isArray(match.media) && match.media.length > 0) {
          item.mediaCount = match.media.length;
        }
      } else if (!item.imageUrl || (!item.imageUrl.startsWith('http') && !item.imageUrl.startsWith('https'))) {
        item.imageUrl = resolveMediaUrl(item.imageUrl) || '';
      }
    });

    watchlistItems = [...unique.values()].filter(it => !removedPropertyIds.has(String(it.id)));
    watchlistError = null;
    await savePersistedData();
  } catch (error) {
    if (generation !== loadGeneration) return;
    // Log error, but NEVER clear watchlistItems!
    if (watchlistItems.length === 0) {
      watchlistError = error instanceof Error ? error.message : 'Could not load interested properties.';
    }
  } finally {
    if (generation === loadGeneration) {
      ready = true;
      notify();
    }
  }
}

function loadUser(): void {
  loadCurrentUser().catch(error => {
    if (watchlistItems.length === 0) {
      watchlistError = error instanceof Error ? error.message : 'Could not load interested properties.';
    }
    ready = true;
    notify();
  });
}

// Eagerly restore previously saved properties from disk on module evaluation
loadPersistedData().then(hasData => {
  if (hasData && watchlistItems.length > 0) {
    ready = true;
    notify();
  }
}).catch(() => {});

loadUser();
sessionStore.subscribe(loadUser);

async function addInterest(item: WatchlistItem): Promise<boolean> {
  const idStr = String(item.id);
  // Un-tombstone so property can be re-saved if user explicitly chooses to
  removedPropertyIds.delete(idStr);

  const alreadySaved = watchlistItems.some(existing => String(existing.id) === idStr);
  if (alreadySaved) return false;

  const resolvedImg = (item.imageUrl && typeof item.imageUrl === 'string' && item.imageUrl.trim())
    ? resolveMediaUrl(item.imageUrl)
    : '';

  const addedItem: WatchlistItem = {
    ...item,
    imageUrl: resolvedImg,
    addedAt: item.addedAt || new Date().toISOString(),
  };

  // 1. Immediately save locally so property is NEVER lost
  itemMetadata.set(idStr, addedItem);
  watchlistItems = [addedItem, ...watchlistItems.filter(existing => String(existing.id) !== idStr)];
  watchlistError = null;
  ready = true;
  notify();
  savePersistedData().catch(() => {});
  toastListeners.forEach(listener => listener({ item: addedItem, action: 'added' }));

  // 2. Sync toggle with server if user is logged in
  const session = sessionStore.getSession();
  if (session && session.user) {
    try {
      const result = await togglePropertyInterest(item.id);
      if (result.isInterested && result.interest) {
        const enrichedItem: WatchlistItem = {
          ...addedItem,
          status: result.interest.status ?? addedItem.status ?? 'OPEN',
          assignedStaffId: result.interest.assignedStaffId ?? addedItem.assignedStaffId,
          nextFollowupAt: result.interest.nextFollowupAt ?? addedItem.nextFollowupAt,
          createdAt: result.interest.createdAt ?? addedItem.createdAt,
          updatedAt: result.interest.updatedAt ?? addedItem.updatedAt,
        };
        itemMetadata.set(idStr, enrichedItem);
        watchlistItems = [enrichedItem, ...watchlistItems.filter(existing => String(existing.id) !== idStr)];
        notify();
        savePersistedData().catch(() => {});
      } else if (!result.isInterested) {
        removedPropertyIds.add(idStr);
        itemMetadata.delete(idStr);
        watchlistItems = watchlistItems.filter(existing => String(existing.id) !== idStr);
        notify();
        savePersistedData().catch(() => {});
        return false;
      }
    } catch {
      // Local interest is preserved even if server request fails
    }
  }

  return true;
}

async function removeInterest(propertyId: Id): Promise<boolean> {
  const idStr = String(propertyId);
  // Mark tombstone so server sync never resurrects this removed property
  removedPropertyIds.add(idStr);
  itemMetadata.delete(idStr);
  watchlistItems = watchlistItems.filter(existing => String(existing.id) !== idStr);
  watchlistError = null;
  notify();
  savePersistedData().catch(() => {});

  // Best-effort server toggle-off if logged in
  const session = sessionStore.getSession();
  if (session && session.user) {
    try {
      await togglePropertyInterest(propertyId);
    } catch {
      // Local removal is preserved
    }
  }
  return true;
}

export const watchlistStore = {
  getItems(): WatchlistItem[] {
    return watchlistItems.filter(item => !removedPropertyIds.has(String(item.id)));
  },

  getState(): { ready: boolean; error: string | null } {
    return { ready, error: watchlistError };
  },

  isWatchlisted(id: Id, _listingType?: RentListingType): boolean {
    const idStr = String(id);
    if (removedPropertyIds.has(idStr)) return false;
    return watchlistItems.some(item => String(item.id) === idStr);
  },

  addItem(item: WatchlistItem): Promise<boolean> {
    return addInterest(item);
  },

  removeItem(id: Id, _listingType?: RentListingType): Promise<boolean> {
    return removeInterest(id);
  },

  toggle(item: WatchlistItem): Promise<boolean> {
    if (this.isWatchlisted(item.id)) {
      return removeInterest(item.id);
    }
    return addInterest(item);
  },

  clear(): Promise<boolean> {
    watchlistItems.forEach(it => removedPropertyIds.add(String(it.id)));
    watchlistItems = [];
    itemMetadata.clear();
    watchlistError = null;
    notify();
    savePersistedData().catch(() => {});
    return Promise.resolve(true);
  },

  reload(): Promise<void> {
    return loadCurrentUser(true);
  },

  subscribe(fn: StoreListener): () => void {
    listeners.add(fn);
    fn([...watchlistItems], ready, watchlistError);
    return () => listeners.delete(fn);
  },

  subscribeToast(fn: ToastListener): () => void {
    toastListeners.add(fn);
    return () => toastListeners.delete(fn);
  },
};

export function useWatchlist() {
  const [items, setItems] = useState<WatchlistItem[]>(watchlistStore.getItems());
  const [state, setState] = useState(watchlistStore.getState());

  useEffect(() => {
    return watchlistStore.subscribe((nextItems, isReady, error) => {
      setItems(nextItems);
      setState({ ready: isReady, error });
    });
  }, []);

  const isWatchlisted = (id: Id, listingType?: RentListingType) =>
    watchlistStore.isWatchlisted(id, listingType);
  const toggleWatchlist = (item: WatchlistItem) => watchlistStore.toggle(item);
  const removeFromWatchlist = (id: Id, listingType?: RentListingType) =>
    watchlistStore.removeItem(id, listingType);

  return {
    items,
    count: items.length,
    ready: state.ready,
    error: state.error,
    reload: watchlistStore.reload,
    isWatchlisted,
    toggleWatchlist,
    removeFromWatchlist,
  };
}

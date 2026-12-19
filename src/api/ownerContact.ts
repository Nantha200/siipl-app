import { http } from './client';
import { sessionStore } from './auth';
import { ApiError, toApiError } from './errors';
import type { Id, OwnerContactResponse } from '../types/api';

/** Default free unlocks given to every customer upon initial 24-hour window. */
export const DEFAULT_FREE_UNLOCKS = 5;

type StoreListener = () => void;

interface PersistedOwnerContactData {
  userId?: string | number | null;
  unlockedContacts: Record<string, OwnerContactResponse>;
  unlockedCount: number;
  remainingCount: number;
  accessExpired?: boolean;
  hasSeenInitialUnlockPopup?: boolean;
  windowExpiresAt?: string;
  updatedAt: string;
}

let _blobFs: any = null;
let _storageFilePath: string | null = null;

function getBlobFs(): { fs: any; path: string } | null {
  try {
    if (!_blobFs) {
      const rn = require('react-native-blob-util');
      _blobFs = (rn.default ?? rn)?.fs ?? null;
    }
    if (!_blobFs || typeof _blobFs.dirs?.DocumentDir !== 'string') return null;
    if (!_storageFilePath) {
      _storageFilePath = `${_blobFs.dirs.DocumentDir}/owner_contacts_v1.json`;
    }
    return { fs: _blobFs, path: _storageFilePath };
  } catch {
    return null;
  }
}

export function isContactAccessActive(entry: OwnerContactResponse | null | undefined): boolean {
  if (!entry) return false;
  if (entry.accessActive === false) return false;
  if (entry.expiresAt) {
    const exp = Date.parse(entry.expiresAt);
    if (!Number.isNaN(exp) && exp <= Date.now()) {
      return false;
    }
  }
  return true;
}

class OwnerContactStore {
  private unlockedMap = new Map<string, OwnerContactResponse>();
  private unlockedCount = 0;
  private remainingCount = DEFAULT_FREE_UNLOCKS;
  private accessExpired = false;
  private initialUnlockPopupSeen = false;
  private windowExpiresAt: string | undefined = undefined;
  private listeners = new Set<StoreListener>();
  private isLoaded = false;
  private currentUserId: string | number | null = null;

  constructor() {
    this.init();
  }

  private getKey(propertyType: string, propertyId: Id, userId?: string | number | null): string {
    const normType = normalizePropertyType(propertyType);
    const uid = userId ?? sessionStore.getUser()?.id ?? 'guest';
    return `${String(uid)}::${normType}:${String(propertyId)}`;
  }

  private async init() {
    this.currentUserId = sessionStore.getUser()?.id ?? null;
    await this.loadFromDisk();
    sessionStore.subscribe(session => {
      const newUserId = session?.user?.id ?? null;
      if (newUserId !== this.currentUserId) {
        this.currentUserId = newUserId;
        this.unlockedMap.clear();
        this.unlockedCount = 0;
        this.remainingCount = DEFAULT_FREE_UNLOCKS;
        this.accessExpired = false;
        this.initialUnlockPopupSeen = false;
        this.windowExpiresAt = undefined;
        void this.loadFromDisk();
      }
    });
  }

  private pruneExpired(): boolean {
    let pruned = false;
    this.unlockedMap.forEach((entry, key) => {
      if (!isContactAccessActive(entry)) {
        this.unlockedMap.delete(key);
        pruned = true;
      }
    });
    if (this.windowExpiresAt) {
      const exp = Date.parse(this.windowExpiresAt);
      if (!Number.isNaN(exp) && exp <= Date.now()) {
        this.accessExpired = true;
      }
    }
    return pruned;
  }

  private async loadFromDisk() {
    const ctx = getBlobFs();
    if (!ctx) {
      this.isLoaded = true;
      this.notify();
      return;
    }

    try {
      const currentUserId = sessionStore.getUser()?.id ?? null;
      if (currentUserId === null || currentUserId === undefined) {
        this.unlockedMap.clear();
        this.unlockedCount = 0;
        this.remainingCount = DEFAULT_FREE_UNLOCKS;
        this.accessExpired = false;
        this.initialUnlockPopupSeen = false;
        this.windowExpiresAt = undefined;
        return;
      }

      const exists = await ctx.fs.exists(ctx.path);
      if (exists) {
        const raw = await ctx.fs.readFile(ctx.path, 'utf8');
        const data: PersistedOwnerContactData = JSON.parse(raw);

        if (
          data.userId !== undefined &&
          data.userId !== null &&
          String(data.userId) === String(currentUserId)
        ) {
          this.unlockedMap.clear();
          Object.entries(data.unlockedContacts || {}).forEach(([key, value]) => {
            if (isContactAccessActive(value)) {
              this.unlockedMap.set(key, value);
            }
          });
          this.unlockedCount =
            typeof data.unlockedCount === 'number' ? data.unlockedCount : this.unlockedMap.size;
          this.remainingCount =
            typeof data.remainingCount === 'number'
              ? Math.max(0, data.remainingCount)
              : Math.max(0, DEFAULT_FREE_UNLOCKS - this.unlockedCount);
          this.accessExpired = Boolean(data.accessExpired);
          this.initialUnlockPopupSeen = Boolean(data.hasSeenInitialUnlockPopup);
          this.windowExpiresAt = data.windowExpiresAt;
          this.pruneExpired();
        }
      }
    } catch {
      // Ignore disk errors; memory state is kept
    } finally {
      this.isLoaded = true;
      this.notify();
    }
  }

  private saveToDisk() {
    Promise.resolve().then(async () => {
      const ctx = getBlobFs();
      if (!ctx) return;
      try {
        const currentUser = sessionStore.getUser();
        if (!currentUser?.id) return;
        const payload: PersistedOwnerContactData = {
          userId: currentUser.id,
          unlockedContacts: Object.fromEntries(this.unlockedMap.entries()),
          unlockedCount: this.unlockedCount,
          remainingCount: this.remainingCount,
          accessExpired: this.accessExpired,
          hasSeenInitialUnlockPopup: this.initialUnlockPopupSeen,
          windowExpiresAt: this.windowExpiresAt,
          updatedAt: new Date().toISOString(),
        };
        await ctx.fs.writeFile(ctx.path, JSON.stringify(payload), 'utf8');
      } catch {
        // Silently ignore disk write errors
      }
    });
  }

  public subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => {
      try {
        l();
      } catch {
        // Ignore listener error
      }
    });
  }

  public isUnlocked(propertyType: string, propertyId: Id): boolean {
    return Boolean(this.getUnlockedContact(propertyType, propertyId));
  }

  public getUnlockedContact(propertyType: string, propertyId: Id): OwnerContactResponse | null {
    const key = this.getKey(propertyType, propertyId);
    const entry = this.unlockedMap.get(key);
    if (!entry) return null;
    if (!isContactAccessActive(entry)) {
      this.unlockedMap.delete(key);
      if (entry.expiresAt) {
        const exp = Date.parse(entry.expiresAt);
        if (!Number.isNaN(exp) && exp <= Date.now()) {
          this.accessExpired = true;
        }
      }
      this.saveToDisk();
      return null;
    }
    return entry;
  }

  public getQuota(): { unlockedCount: number; remainingCount: number } {
    const unlockedCount = this.unlockedCount > 0 ? this.unlockedCount : this.unlockedMap.size;
    const remainingCount =
      typeof this.remainingCount === 'number'
        ? Math.max(0, Math.min(DEFAULT_FREE_UNLOCKS, this.remainingCount))
        : Math.max(0, DEFAULT_FREE_UNLOCKS - unlockedCount);
    return {
      unlockedCount,
      remainingCount,
    };
  }

  public isAccessExpired(): boolean {
    this.pruneExpired();
    return this.accessExpired;
  }

  public markAccessExpired() {
    this.accessExpired = true;
    this.unlockedMap.clear();
    this.saveToDisk();
    this.notify();
  }

  public hasSeenInitialUnlockPopup(): boolean {
    return this.initialUnlockPopupSeen;
  }

  public markInitialUnlockPopupSeen() {
    this.initialUnlockPopupSeen = true;
    this.saveToDisk();
  }

  public canUnlock(propertyType: string, propertyId: Id): boolean {
    if (this.isUnlocked(propertyType, propertyId)) return true;
    if (this.isAccessExpired()) return false;
    return this.getQuota().remainingCount > 0;
  }

  public registerUnlockedContact(response: OwnerContactResponse) {
    const key = this.getKey(response.propertyType, response.propertyId);
    if (isContactAccessActive(response)) {
      this.unlockedMap.set(key, response);
      this.accessExpired = false;
    } else {
      this.unlockedMap.delete(key);
      this.accessExpired = true;
    }

    if (response.expiresAt) {
      this.windowExpiresAt = response.expiresAt;
    }

    if (typeof response.unlockedCount === 'number') {
      this.unlockedCount = response.unlockedCount;
    } else {
      this.unlockedCount = this.unlockedMap.size;
    }

    if (typeof response.remainingCount === 'number') {
      this.remainingCount = Math.max(0, response.remainingCount);
    } else {
      this.remainingCount = Math.max(0, DEFAULT_FREE_UNLOCKS - this.unlockedCount);
    }

    this.saveToDisk();
    this.notify();
  }

  public clear() {
    this.unlockedMap.clear();
    this.unlockedCount = 0;
    this.remainingCount = DEFAULT_FREE_UNLOCKS;
    this.accessExpired = false;
    this.initialUnlockPopupSeen = false;
    this.windowExpiresAt = undefined;
    this.saveToDisk();
    this.notify();
  }
}

export const ownerContactStore = new OwnerContactStore();

/**
 * Normalizes propertyType to the backend OwnerContactAccessController enum:
 * strictly 'RENT' or 'LEASE' (uppercase).
 */
export function normalizePropertyType(rawType?: string | null): 'RENT' | 'LEASE' {
  const upper = String(rawType || 'RENT').trim().toUpperCase();
  if (upper.includes('LEASE')) return 'LEASE';
  return 'RENT';
}

/**
 * Unlocks the property owner contact by calling:
 * POST /api/owner-contact/unlock/{propertyType}/{propertyId}
 */
export async function unlockPropertyOwnerContact(
  rawPropertyType: string,
  propertyId: Id,
): Promise<OwnerContactResponse> {
  if (!sessionStore.isAuthenticated()) {
    throw new ApiError(
      'client',
      'Please sign in to unlock owner contact details.',
      401,
    );
  }

  const propertyType = normalizePropertyType(rawPropertyType);
  const cleanId =
    typeof propertyId === 'number' ? propertyId : parseInt(String(propertyId), 10);

  if (!Number.isFinite(cleanId) || cleanId <= 0) {
    throw new ApiError('client', `Invalid property ID: ${String(propertyId)}`, 400);
  }

  try {
    const response = await http.post<OwnerContactResponse>(
      `/owner-contact/unlock/${encodeURIComponent(propertyType)}/${encodeURIComponent(cleanId)}`,
    );

    const data = response.data;
    ownerContactStore.registerUnlockedContact(data);
    return data;
  } catch (error) {
    throw toApiError(error);
  }
}

import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import {
  type ActivityPayload,
  type ActivitySessionId,
  endCustomerSearch,
  endPropertyViewActivity,
  heartbeatCustomerSearch,
  heartbeatPropertyViewActivity,
  startCustomerSearch,
  startPropertyViewActivity,
  submitCustomerSearch,
  updateCustomerSearch,
} from '../api/customerActivity';

const HEARTBEAT_INTERVAL_MS = 30_000;

interface PropertyViewTrackingOptions {
  propertyId: string | number | null | undefined;
  propertyType: string;
  source?: string;
}

/**
 * Manages the full lifecycle of property-view tracking:
 * start on mount/foreground, 30s heartbeats while active, end on background/unmount.
 */
export function usePropertyViewTracking({
  propertyId,
  propertyType,
  source = 'PROPERTY_DETAILS',
}: PropertyViewTrackingOptions) {
  const sessionRef = useRef<ActivitySessionId | null>(null);

  useEffect(() => {
    if (propertyId == null) return;

    let active = true;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const startTracking = async () => {
      try {
        const sessionId = await startPropertyViewActivity({
          propertyId,
          propertyType,
          source,
        });
        if (!active) {
          if (sessionId != null) {
            await endPropertyViewActivity(sessionId);
          }
          return;
        }
        sessionRef.current = sessionId;
      } catch {
        // Activity tracking must not block property details.
      }
    };

    void startTracking();
    heartbeat = setInterval(() => {
      const sessionId = sessionRef.current;
      if (AppState.currentState === 'active' && sessionId != null) {
        void heartbeatPropertyViewActivity(sessionId).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL_MS);

    const subscription = AppState.addEventListener('change', state => {
      const sessionId = sessionRef.current;
      if (state !== 'active' && sessionId != null) {
        void endPropertyViewActivity(sessionId).catch(() => {});
        sessionRef.current = null;
      } else if (state === 'active' && sessionRef.current == null) {
        void startTracking();
      }
    });

    return () => {
      active = false;
      subscription.remove();
      if (heartbeat) clearInterval(heartbeat);
      const sessionId = sessionRef.current;
      if (sessionId != null) {
        void endPropertyViewActivity(sessionId).catch(() => {});
        sessionRef.current = null;
      }
    };
  }, [propertyId, propertyType, source]);
}

interface CustomerSearchTrackingOptions {
  searchType?: string;
  listingType: string;
  initialCriteria?: Record<string, unknown>;
}

/**
 * Manages customer property search tracking:
 * start on mount/foreground, 30s heartbeats, end on background/unmount,
 * and exposes updateCriteria / submitCriteria helpers.
 */
export function useCustomerSearchTracking({
  searchType = 'PROPERTY_LISTINGS',
  listingType,
  initialCriteria,
}: CustomerSearchTrackingOptions) {
  const sessionRef = useRef<ActivitySessionId | null>(null);
  const initialCriteriaRef = useRef(initialCriteria);
  initialCriteriaRef.current = initialCriteria;

  useEffect(() => {
    let active = true;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const startSearch = async () => {
      try {
        const sessionId = await startCustomerSearch({
          searchType,
          listingType,
          criteria: initialCriteriaRef.current ?? {},
        });
        if (!active) {
          if (sessionId != null) {
            await endCustomerSearch(sessionId);
          }
          return;
        }
        sessionRef.current = sessionId;
      } catch {
        // Search tracking must not block browsing.
      }
    };

    void startSearch();
    heartbeat = setInterval(() => {
      const sessionId = sessionRef.current;
      if (AppState.currentState === 'active' && sessionId != null) {
        void heartbeatCustomerSearch(sessionId).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL_MS);

    const subscription = AppState.addEventListener('change', state => {
      const sessionId = sessionRef.current;
      if (state !== 'active' && sessionId != null) {
        void endCustomerSearch(sessionId).catch(() => {});
        sessionRef.current = null;
      } else if (state === 'active' && sessionRef.current == null) {
        void startSearch();
      }
    });

    return () => {
      active = false;
      subscription.remove();
      if (heartbeat) clearInterval(heartbeat);
      const sessionId = sessionRef.current;
      if (sessionId != null) {
        void endCustomerSearch(sessionId).catch(() => {});
        sessionRef.current = null;
      }
    };
  }, [searchType, listingType]);

  const updateCriteria = useCallback((criteria: ActivityPayload) => {
    const sessionId = sessionRef.current;
    if (sessionId == null) return Promise.resolve(null);
    return updateCustomerSearch(sessionId, criteria);
  }, []);

  const submitCriteria = useCallback((criteria: ActivityPayload) => {
    const sessionId = sessionRef.current;
    if (sessionId == null) return Promise.resolve(null);
    return submitCustomerSearch(sessionId, { criteria });
  }, []);

  return {
    updateCriteria,
    submitCriteria,
  };
}

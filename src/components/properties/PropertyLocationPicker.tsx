import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import { colors, radius } from '../../theme';
import { pmsAdminColors } from '../../theme/pmsAdminColors';
import { AppText } from '../AppText';
import { Icon } from '../Icon';

export interface ReverseGeocodedAddress {
  fullAddress?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

interface PropertyLocationPickerProps {
  latitude: string;
  longitude: string;
  onChangeCoords: (lat: string, lng: string, mapUrl?: string) => void;
  onReverseGeocode?: (address: ReverseGeocodedAddress) => void;
}

interface NativeLocationResult {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

const DEFAULT_LAT = 11.0168;
const DEFAULT_LNG = 76.9558;

async function reverseGeocodeCoords(
  lat: number,
  lng: number,
): Promise<ReverseGeocodedAddress | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat),
      )}&lon=${encodeURIComponent(String(lng))}&addressdetails=1`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'InfoNestApp/1.0',
        },
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };
    const addr = data.address ?? {};
    const area =
      addr.suburb ??
      addr.neighbourhood ??
      addr.quarter ??
      addr.residential ??
      addr.road ??
      addr.village ??
      '';
    const city =
      addr.city ??
      addr.town ??
      addr.municipality ??
      addr.state_district ??
      addr.county ??
      '';
    const state = addr.state ?? '';
    const pincode = addr.postcode ? addr.postcode.replace(/\D/g, '').slice(0, 6) : '';
    return {
      fullAddress: data.display_name ?? '',
      area,
      city,
      state,
      pincode,
    };
  } catch {
    return null;
  }
}

export function PropertyLocationPicker({
  latitude,
  longitude,
  onChangeCoords,
  onReverseGeocode,
}: PropertyLocationPickerProps) {
  const webViewRef = useRef<any>(null);
  const [capturing, setCapturing] = useState(false);
  const [mapLoading, setMapLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const parsedLat = Number(latitude);
  const parsedLng = Number(longitude);
  const hasCoords =
    latitude.trim() !== '' &&
    longitude.trim() !== '' &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const initialLatRef = useRef(hasCoords ? parsedLat : DEFAULT_LAT);
  const initialLngRef = useRef(hasCoords ? parsedLng : DEFAULT_LNG);
  const initialHasCoordsRef = useRef(hasCoords);

  const mapHtml = useMemo(() => {
    const lat = initialLatRef.current;
    const lng = initialLngRef.current;
    const zoom = initialHasCoordsRef.current ? 16 : 12;
    return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #f1f5f9; }
</style>
</head>
<body>
<div id="map"></div>
<script>
  var map = L.map('map').setView([${lat}, ${lng}], ${zoom});
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);
  var marker = ${initialHasCoordsRef.current ? `L.marker([${lat}, ${lng}]).addTo(map)` : 'null'};

  window.setPin = function(newLat, newLng) {
    if (!Number.isFinite(newLat) || !Number.isFinite(newLng)) return;
    if (marker) {
      marker.setLatLng([newLat, newLng]);
    } else {
      marker = L.marker([newLat, newLng]).addTo(map);
    }
    map.setView([newLat, newLng], Math.max(map.getZoom(), 16));
  };

  map.on('click', function(e) {
    var lat = Number(e.latlng.lat.toFixed(7));
    var lng = Number(e.latlng.lng.toFixed(7));
    window.setPin(lat, lng);
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pin', latitude: lat, longitude: lng }));
    }
  });
</script>
</body>
</html>`;
  }, []);

  useEffect(() => {
    if (!hasCoords) return;
    webViewRef.current?.injectJavaScript(
      `if (window.setPin) { window.setPin(${parsedLat}, ${parsedLng}); } true;`,
    );
  }, [hasCoords, parsedLat, parsedLng]);

  const applyCoordinates = async (latNum: number, lngNum: number, fetchAddress = true) => {
    const latStr = String(Number(latNum.toFixed(7)));
    const lngStr = String(Number(lngNum.toFixed(7)));
    const generatedMapUrl = `https://www.google.com/maps?q=${latStr},${lngStr}`;
    onChangeCoords(latStr, lngStr, generatedMapUrl);
    webViewRef.current?.injectJavaScript(
      `if (window.setPin) { window.setPin(${latStr}, ${lngStr}); } true;`,
    );

    if (fetchAddress && onReverseGeocode) {
      const geo = await reverseGeocodeCoords(latNum, lngNum);
      if (geo) {
        onReverseGeocode(geo);
      }
    }
  };

  const handleCaptureLiveLocation = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setCapturing(true);
    try {
      if (Platform.OS === 'android') {
        const fineResult = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: 'Location Permission',
            message: 'InfoNest needs access to your device location to pin the property coordinates.',
            buttonPositive: 'Allow',
            buttonNegative: 'Cancel',
          },
        );
        if (fineResult !== PermissionsAndroid.RESULTS.GRANTED) {
          const coarseResult = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
          );
          if (coarseResult !== PermissionsAndroid.RESULTS.GRANTED) {
            setErrorMessage('Location permission denied. Allow location access in Settings or tap the map to pin.');
            return;
          }
        }
      }

      const locationModule = NativeModules.LocationModule as
        | { getCurrentPosition: () => Promise<NativeLocationResult> }
        | undefined;

      const geoFallback = (
        globalThis as unknown as {
          navigator?: {
            geolocation?: {
              getCurrentPosition: (
                success: (pos: { coords: { latitude: number; longitude: number; accuracy?: number } }) => void,
                error?: (err: { message?: string }) => void,
                options?: Record<string, unknown>,
              ) => void;
            };
          };
        }
      ).navigator?.geolocation;

      let coords: NativeLocationResult | null = null;
      if (locationModule && typeof locationModule.getCurrentPosition === 'function') {
        coords = await locationModule.getCurrentPosition();
      } else if (geoFallback && typeof geoFallback.getCurrentPosition === 'function') {
        coords = await new Promise<NativeLocationResult>((resolve, reject) => {
          geoFallback.getCurrentPosition(
            pos =>
              resolve({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
              }),
            err => reject(new Error(err?.message || 'Unable to get current location.')),
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 },
          );
        });
      } else {
        setErrorMessage(
          'Live GPS requires the updated app build. You can tap anywhere on the map below or paste a Google Maps link.',
        );
        return;
      }

      if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
        setErrorMessage('Unable to retrieve valid GPS coordinates.');
        return;
      }

      setStatusMessage('Fetching address details…');
      await applyCoordinates(coords.latitude, coords.longitude, true);
      setStatusMessage(
        `Live location captured (${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)})`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to capture current location.',
      );
      setStatusMessage(null);
    } finally {
      setCapturing(false);
    }
  };

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        latitude?: number;
        longitude?: number;
      };
      if (
        msg.type === 'pin' &&
        typeof msg.latitude === 'number' &&
        typeof msg.longitude === 'number'
      ) {
        setErrorMessage(null);
        setStatusMessage(
          `Pinned on map (${msg.latitude.toFixed(6)}, ${msg.longitude.toFixed(6)})`,
        );
        void applyCoordinates(msg.latitude, msg.longitude, true);
      }
    } catch {
      // ignore non-JSON messages
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <AppText variant="label" color={colors.ink} style={styles.title}>
            Live Location &amp; Map Pin
          </AppText>
          <AppText variant="caption" color={colors.muted}>
            Capture GPS or tap the map to pin exact property coordinates.
          </AppText>
        </View>
        <Pressable
          onPress={() => void handleCaptureLiveLocation()}
          disabled={capturing}
          style={({ pressed }) => [
            styles.captureBtn,
            capturing && styles.captureBtnDisabled,
            pressed && { opacity: 0.85 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Capture Live Location"
        >
          {capturing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Icon name="compass" size={14} color="#FFFFFF" />
          )}
          <AppText variant="caption" color="#FFFFFF" style={styles.captureBtnText}>
            {capturing ? 'Locating…' : 'Live Location'}
          </AppText>
        </Pressable>
      </View>

      <View style={styles.mapFrame}>
        <WebView
          ref={webViewRef}
          source={{ html: mapHtml }}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          nestedScrollEnabled
          onLoadEnd={() => setMapLoading(false)}
          onMessage={handleWebViewMessage}
        />
        {mapLoading ? (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="small" color={pmsAdminColors.primary} />
          </View>
        ) : null}
      </View>

      {statusMessage ? (
        <View style={styles.successPill}>
          <Icon name="checkCircle" size={13} color="#15803D" />
          <AppText variant="caption" color="#15803D" style={{ flex: 1, fontWeight: '600' }}>
            {statusMessage}
          </AppText>
        </View>
      ) : null}

      {errorMessage ? (
        <View style={styles.errorPill}>
          <Icon name="alert" size={13} color="#DC2626" />
          <AppText variant="caption" color="#DC2626" style={{ flex: 1 }}>
            {errorMessage}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 8,
    marginBottom: 10,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  captureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: pmsAdminColors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  captureBtnDisabled: {
    opacity: 0.65,
  },
  captureBtnText: {
    fontWeight: '700',
    fontSize: 12,
  },
  mapFrame: {
    height: 210,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#E2E8F0',
    position: 'relative',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248, 250, 252, 0.7)',
  },
  successPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  errorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});

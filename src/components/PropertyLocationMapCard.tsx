import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import WebView from 'react-native-webview';
import { colors, radius, spacing } from '../theme';
import { mapsUrl } from '../utils/links';
import { AppText } from './AppText';
import { Card } from './Card';
import { Icon } from './Icon';

interface PropertyLocationMapCardProps {
  address?: string | null;
  latitude?: unknown;
  longitude?: unknown;
  mapUrl?: string | null;
  style?: StyleProp<ViewStyle>;
}

export function PropertyLocationMapCard({
  address,
  latitude,
  longitude,
  mapUrl,
  style,
}: PropertyLocationMapCardProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const trimmedAddress = (address ?? '').trim();
  const parsedLat =
    typeof latitude === 'number'
      ? latitude
      : typeof latitude === 'string' && latitude.trim()
      ? Number(latitude)
      : NaN;
  const parsedLng =
    typeof longitude === 'number'
      ? longitude
      : typeof longitude === 'string' && longitude.trim()
      ? Number(longitude)
      : NaN;
  const hasCoords =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    (parsedLat !== 0 || parsedLng !== 0);

  const query = hasCoords ? `${parsedLat},${parsedLng}` : trimmedAddress;
  const directMapUrl = typeof mapUrl === 'string' && mapUrl.trim() ? mapUrl.trim() : '';

  const embedHtml = useMemo(() => {
    if (!query) return '';
    const src = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed`;
    return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #e8f0fe; }
  iframe { border: 0; width: 100%; height: 100%; display: block; }
</style>
</head>
<body>
  <iframe src="${src}" loading="lazy" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe>
</body>
</html>`;
  }, [query]);

  if (!query && !directMapUrl) {
    return null;
  }

  const openGoogleMapsUrl =
    directMapUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  const getDirectionsUrl = query ? mapsUrl(query) : openGoogleMapsUrl;

  return (
    <Card style={[styles.card, style]}>
      <View style={styles.headerRow}>
        <Icon name="mapPin" size={18} color={colors.primary} />
        <AppText variant="h3" color={colors.ink} style={styles.headerTitle}>
          Location
        </AppText>
      </View>

      {trimmedAddress ? (
        <View style={styles.addressRow}>
          <Icon name="mapPin" size={14} color={colors.muted} />
          <AppText variant="body" color={colors.body} style={styles.addressText}>
            {trimmedAddress}
          </AppText>
        </View>
      ) : null}

      {embedHtml ? (
        <View style={styles.mapFrame}>
          {!loadError ? (
            <WebView
              source={{ html: embedHtml }}
              style={styles.webview}
              javaScriptEnabled
              domStorageEnabled
              nestedScrollEnabled
              scrollEnabled={false}
              onLoadEnd={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setLoadError(true);
              }}
            />
          ) : (
            <View style={styles.fallbackBox}>
              <Icon name="mapPin" size={24} color={colors.primary} />
              <AppText variant="caption" color={colors.muted} style={styles.fallbackText}>
                Map preview unavailable. Use the buttons below to open Google Maps.
              </AppText>
            </View>
          )}
          {loading && !loadError ? (
            <View style={styles.loadingOverlay} pointerEvents="none">
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        <Pressable
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.btnPressed]}
          onPress={() => void Linking.openURL(openGoogleMapsUrl).catch(() => {})}
          accessibilityRole="button"
          accessibilityLabel="Open in Google Maps"
        >
          <Icon name="mapPin" size={15} color={colors.ink} />
          <AppText variant="caption" color={colors.ink} style={styles.secondaryBtnText} numberOfLines={1}>
            Open in Google Maps
          </AppText>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.btnPressed]}
          onPress={() => void Linking.openURL(getDirectionsUrl).catch(() => {})}
          accessibilityRole="button"
          accessibilityLabel="Get directions"
        >
          <Icon name="compass" size={15} color="#FFFFFF" />
          <AppText variant="caption" color="#FFFFFF" style={styles.primaryBtnText} numberOfLines={1}>
            Get directions
          </AppText>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  headerTitle: {
    fontWeight: '700',
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginBottom: 12,
  },
  addressText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  mapFrame: {
    height: 210,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#E8F0FE',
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
    backgroundColor: 'rgba(248, 250, 252, 0.65)',
  },
  fallbackBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 8,
  },
  fallbackText: {
    textAlign: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  secondaryBtnText: {
    fontWeight: '700',
    fontSize: 12,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    backgroundColor: '#111827',
  },
  primaryBtnText: {
    fontWeight: '700',
    fontSize: 12,
    color: '#FFFFFF',
  },
  btnPressed: {
    opacity: 0.85,
  },
});

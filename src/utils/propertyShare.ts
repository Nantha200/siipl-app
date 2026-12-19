import appConfig from '../../app.json';

const DEFAULT_ANDROID_PACKAGE_ID = 'com.santhoshinfinityinfra.app';
const DEFAULT_DESCRIPTION = 'Verified property listing on Infonest.';
const MAX_DESCRIPTION_LENGTH = 140;

export type ShareListingType = 'RENT' | 'LEASE' | 'BUY / SALE';

export interface PropertyShareInput {
  listingType: ShareListingType;
  title?: string | null;
  city?: string | null;
  price?: number | string | null;
  description?: string | null;
  shareUrl: string;
}

export interface PropertySharePayload {
  title: string;
  message: string;
  url: string;
}

interface AppConfigShape {
  android?: {
    package?: string;
  };
  expo?: {
    android?: {
      package?: string;
    };
  };
}

/**
 * Resolves the Android package ID from app config, falling back to the
 * production package identifier when omitted.
 */
export function getAndroidPackageId(): string {
  const cfg = appConfig as AppConfigShape;
  const configured =
    cfg?.android?.package?.trim() || cfg?.expo?.android?.package?.trim();
  return configured || DEFAULT_ANDROID_PACKAGE_ID;
}

function formatShortDescription(description?: string | null): string {
  const normalized = String(description ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) {
    return DEFAULT_DESCRIPTION;
  }
  if (normalized.length <= MAX_DESCRIPTION_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_DESCRIPTION_LENGTH - 3).trimEnd()}...`;
}

/**
 * Builds the Infonest-branded Share.share payload for a property listing.
 */
export function buildPropertyShareMessage(
  input: PropertyShareInput,
): PropertySharePayload {
  const title = String(input.title ?? '').trim() || 'Property';
  const city = String(input.city ?? '').trim();
  const isRent = input.listingType === 'RENT';
  const numericPrice = Number(input.price);
  const hasPrice =
    input.price !== undefined &&
    input.price !== null &&
    String(input.price).trim() !== '' &&
    Number.isFinite(numericPrice) &&
    numericPrice > 0;

  const priceLine = hasPrice
    ? `💰 ₹${numericPrice.toLocaleString('en-IN')}${isRent ? ' / month' : ''}`
    : '';

  const headerLines = [`🏠 [${input.listingType}] ${title}`];
  if (city) {
    headerLines.push(`📍 ${city}`);
  }
  if (priceLine) {
    headerLines.push(priceLine);
  }

  const shortDescription = formatShortDescription(input.description);
  const androidPackageId = getAndroidPackageId();

  const message = [
    headerLines.join('\n'),
    '',
    shortDescription,
    '',
    'Published on Infonest — Verified Property & Management Portal.',
    '',
    '📲 Download the Infonest App:',
    `https://play.google.com/store/apps/details?id=${androidPackageId}`,
    '',
    '🌐 View Property Details:',
    input.shareUrl,
  ].join('\n');

  return {
    title,
    message,
    url: input.shareUrl,
  };
}

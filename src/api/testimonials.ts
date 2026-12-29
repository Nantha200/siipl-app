import { http } from './client';

export type TestimonialCategory = 'PRE_ACQUISITION' | 'POST_ACQUISITION';
export type TestimonialStatus = 'PENDING' | 'PUBLISHED' | 'REJECTED';

export interface TestimonialItem {
  id: number | string;
  customerName: string;
  customerRole?: string;
  location?: string;
  projectName?: string;
  rating: number;
  message: string;
  reviewCategory?: TestimonialCategory;
  contentType?: string;
  status?: TestimonialStatus;
  featured?: boolean;
  displayOrder?: number;
  imageUrl?: string;
  videoUrl?: string;
  rejectionReason?: string;
  createdAt?: string;
}

export interface SubmitTestimonialPayload {
  customerName: string;
  customerRole?: string;
  location?: string;
  projectName?: string;
  rating: number;
  message: string;
  reviewCategory?: TestimonialCategory;
  contentType?: string;
}

const API_ORIGIN = 'https://pmsapi.santhoshinfinityinfra.com';

export function resolveTestimonialMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = String(url).trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${API_ORIGIN}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

export async function getPublishedTestimonials(
  category?: TestimonialCategory,
): Promise<TestimonialItem[]> {
  const params = category ? { category } : undefined;
  const res = await http.get<any>('/testimonials', { params });
  const data = res?.data;
  const list: any[] = Array.isArray(data)
    ? data
    : Array.isArray(data?.content)
      ? data.content
      : Array.isArray(data?.data)
        ? data.data
        : [];
  return list.map(item => ({
    ...item,
    imageUrl: resolveTestimonialMediaUrl(item?.imageUrl),
    videoUrl: resolveTestimonialMediaUrl(item?.videoUrl),
  }));
}

export async function submitTestimonial(
  payload: SubmitTestimonialPayload,
): Promise<TestimonialItem> {
  const cleanMessage = payload.message.trim();
  if (!payload.customerName.trim()) {
    throw new Error('Customer name is required.');
  }
  if (!cleanMessage || cleanMessage.length > 200) {
    throw new Error('Review message is required (max 200 characters).');
  }
  const rating = Math.max(1, Math.min(5, Math.round(payload.rating)));
  const res = await http.post<any>('/testimonials', {
    ...payload,
    customerName: payload.customerName.trim(),
    message: cleanMessage,
    rating,
    contentType: payload.contentType || 'TEXT',
  });
  return res?.data?.data ?? res?.data;
}

export async function uploadTestimonialMedia(
  id: number | string,
  file: { uri: string; name: string; type: string; size?: number },
): Promise<unknown> {
  if (!file.type?.startsWith('image/')) {
    throw new Error('Only image files are allowed.');
  }
  if (file.size && file.size > 10 * 1024 * 1024) {
    throw new Error('Image must be 10MB or smaller.');
  }
  const formData = new FormData();
  formData.append('file', {
    uri: file.uri,
    name: file.name || 'review.jpg',
    type: file.type,
  } as any);
  const res = await http.post(`/testimonials/${encodeURIComponent(String(id))}/media`, formData);
  return res?.data;
}

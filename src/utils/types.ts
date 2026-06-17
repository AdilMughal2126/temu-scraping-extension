export interface ProductVariant {
  label: string;
  value: string;
  price: number | null;
}

export interface Review {
  reviewer: string | null;
  rating: number | null;
  date: string | null;
  body: string | null;
}

export interface Product {
  productId: string | null;
  title: string | null;
  subtitle: string | null;
  price: number | null;
  originalPrice: number | null;
  discountPercent: number | null;
  currency: string | null;
  images: string[];
  category: string | null;
  rating: number | null;
  reviewCount: number | null;
  soldCount: string | null;
  sellerName: string | null;
  shippingInfo: string | null;
  variants: ProductVariant[];
  reviews: Review[];
  description: string | null;
  url: string;
  scrapedAt: string;
}

export interface ProductCard {
  productId: string | null;
  title: string | null;
  price: number | null;
  originalPrice: number | null;
  discountPercent: number | null;
  thumbnail: string | null;
  rating: number | null;
  reviewCount: number | null;
  isSponsored: boolean;
  url: string;
  scrapedAt: string;
}

export interface ScrapeSession {
  sessionId: string;
  name: string;
  type: "product" | "search" | "bulk";
  startedAt: string;
  endedAt: string | null;
  productCount: number;
}

export type ScrapeMessageAction =
  | "SCRAPE_PRODUCT"
  | "SCRAPE_SEARCH"
  | "START_SCRAPE"
  | "SCRAPE_BATCH"
  | "STOP_SCRAPE"
  | "GET_SCRAPE_STATE"
  | "EXPORT"
  | "PROGRESS"
  | "SCRAPE_COMPLETE"
  | "SCRAPE_ERROR"
  | "GET_SESSIONS"
  | "GET_PRODUCTS"
  | "DELETE_SESSION"
  | "CLEAR_ALL_DATA"
  | "BULK_SCRAPE"
  | "STOP_BULK_SCRAPE"
  | "BULK_PROGRESS"
  | "BULK_COMPLETE"
  | "SELECTOR_WARNING"
  | "KEEPALIVE";

export interface BulkProgress {
  current: number;
  total: number;
  succeeded: number;
  failed: number;
  currentUrl: string;
}

export interface BulkResult {
  total: number;
  succeeded: number;
  failed: number;
  failedUrls: string[];
}

export interface ScrapeMessage {
  action: ScrapeMessageAction;
  payload?: unknown;
}

export interface ProgressUpdate {
  page: number;
  totalPages: number;
  count: number;
  newCards?: ProductCard[];
}

export interface ScrapeState {
  active: boolean;
  page: number;
  totalPages: number;
  count: number;
  cards: ProductCard[];
}

export interface ExportMessage {
  action: "EXPORT";
  payload: {
    format: "csv" | "json";
    products: Product[];
    filename: string;
  };
}

export interface ScrapeResultMessage {
  action: "SCRAPE_COMPLETE";
  payload: Product;
}

export interface ScrapeErrorMessage {
  action: "SCRAPE_ERROR";
  payload: { error: string };
}

export interface AppSettings {
  delayMs: number;
  jitterEnabled: boolean;
  maxPages: number;
  autoDeduplication: boolean;
}

export interface StoredProduct extends ProductCard {
  storeKey: string;
  sessionId: string;
  scrapeType: "card" | "full";
  // Full product fields — populated only when scrapeType === 'full'
  subtitle?: string | null;
  currency?: string | null;
  images?: string[];
  category?: string | null;
  soldCount?: string | null;
  sellerName?: string | null;
  shippingInfo?: string | null;
  variants?: ProductVariant[];
  reviews?: Review[];
  description?: string | null;
}

export interface StoredSession {
  sessionId: string;
  name: string;
  type: "product" | "search" | "bulk";
  startedAt: string;
  endedAt: string | null;
  pageCount: number;
  productCount: number;
}

export interface ProductFilters {
  keyword?: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  minRating?: number | null;
  sessionId?: string | null;
}

export const DEFAULT_SETTINGS: AppSettings = {
  delayMs: 2000,
  jitterEnabled: true,
  maxPages: 10,
  autoDeduplication: true,
};

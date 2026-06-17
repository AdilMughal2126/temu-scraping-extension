import { openDB } from "idb";
import type { DBSchema } from "idb";
import type { Product, ProductCard, StoredProduct, StoredSession, ProductFilters } from "./types";

interface TemuDB extends DBSchema {
  products: {
    key: string;
    value: StoredProduct;
    indexes: { sessionId: string; price: number; rating: number };
  };
  sessions: {
    key: string;
    value: StoredSession;
  };
}

function getDb() {
  return openDB<TemuDB>("temu-scraper", 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("products")) {
        const store = db.createObjectStore("products", { keyPath: "storeKey" });
        store.createIndex("sessionId", "sessionId");
        store.createIndex("price", "price");
        store.createIndex("rating", "rating");
      }
      if (!db.objectStoreNames.contains("sessions")) {
        db.createObjectStore("sessions", { keyPath: "sessionId" });
      }
    },
  });
}

export async function saveSession(session: StoredSession): Promise<void> {
  const db = await getDb();
  await db.put("sessions", session);
}

export async function updateSession(
  sessionId: string,
  updates: Partial<Omit<StoredSession, "sessionId">>
): Promise<void> {
  const db = await getDb();
  const existing = await db.get("sessions", sessionId);
  if (existing) {
    await db.put("sessions", { ...existing, ...updates });
  }
}

export async function saveProducts(
  sessionId: string,
  cards: ProductCard[]
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction("products", "readwrite");
  for (const card of cards) {
    const storeKey = `${sessionId}::${card.url}`;
    await tx.store.put({ ...card, sessionId, storeKey, scrapeType: "card" } as StoredProduct);
  }
  await tx.done;
}

export async function saveFullProduct(sessionId: string, product: Product): Promise<void> {
  const db = await getDb();
  const storeKey = `${sessionId}::${product.url}`;
  const stored: StoredProduct = {
    productId: product.productId,
    title: product.title,
    price: product.price,
    originalPrice: product.originalPrice,
    discountPercent: product.discountPercent,
    thumbnail: product.images[0] ?? null,
    rating: product.rating,
    reviewCount: product.reviewCount,
    isSponsored: false,
    url: product.url,
    scrapedAt: product.scrapedAt,
    storeKey,
    sessionId,
    scrapeType: "full",
    subtitle: product.subtitle,
    currency: product.currency,
    images: product.images,
    category: product.category,
    soldCount: product.soldCount,
    sellerName: product.sellerName,
    shippingInfo: product.shippingInfo,
    variants: product.variants,
    reviews: product.reviews,
    description: product.description,
  };
  await db.put("products", stored);
}

export async function getProducts(filters?: ProductFilters): Promise<StoredProduct[]> {
  const db = await getDb();
  let all: StoredProduct[];

  if (filters?.sessionId) {
    all = await db.getAllFromIndex("products", "sessionId", filters.sessionId);
  } else {
    all = await db.getAll("products");
  }

  if (filters?.keyword) {
    const kw = filters.keyword.toLowerCase();
    all = all.filter((p) => p.title?.toLowerCase().includes(kw));
  }
  if (filters?.minPrice != null) {
    all = all.filter((p) => p.price != null && p.price >= filters.minPrice!);
  }
  if (filters?.maxPrice != null) {
    all = all.filter((p) => p.price != null && p.price <= filters.maxPrice!);
  }
  if (filters?.minRating != null) {
    all = all.filter((p) => p.rating != null && p.rating >= filters.minRating!);
  }

  return all;
}

export async function countProducts(sessionId?: string): Promise<number> {
  const db = await getDb();
  if (sessionId) {
    const items = await db.getAllFromIndex("products", "sessionId", sessionId);
    return items.length;
  }
  return db.count("products");
}

export async function getSessions(): Promise<StoredSession[]> {
  const db = await getDb();
  const sessions = await db.getAll("sessions");
  return sessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function deleteSession(sessionId: string): Promise<void> {
  const db = await getDb();
  const products = await db.getAllFromIndex("products", "sessionId", sessionId);
  const tx = db.transaction(["products", "sessions"], "readwrite");
  for (const p of products) {
    await tx.objectStore("products").delete(p.storeKey);
  }
  await tx.objectStore("sessions").delete(sessionId);
  await tx.done;
}

export async function getProductsByKeys(keys: string[]): Promise<StoredProduct[]> {
  const db = await getDb();
  const results: StoredProduct[] = [];
  for (const key of keys) {
    const item = await db.get("products", key);
    if (item) results.push(item);
  }
  return results;
}

export async function clearAll(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(["products", "sessions"], "readwrite");
  await tx.objectStore("products").clear();
  await tx.objectStore("sessions").clear();
  await tx.done;
}

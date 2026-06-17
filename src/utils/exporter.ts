import Papa from "papaparse";
import type { Product, ProductCard } from "./types";

export function toCSV(products: Product[]): string {
  const rows = products.flatMap((p) => {
    if (p.variants.length === 0) {
      return [flattenProduct(p, null)];
    }
    return p.variants.map((v) => flattenProduct(p, v));
  });
  return Papa.unparse(rows);
}

function flattenProduct(p: Product, variant: Product["variants"][0] | null) {
  return {
    productId: p.productId,
    title: p.title,
    price: variant?.price ?? p.price,
    originalPrice: p.originalPrice,
    discountPercent: p.discountPercent,
    currency: p.currency,
    variantLabel: variant?.label ?? null,
    variantValue: variant?.value ?? null,
    category: p.category,
    rating: p.rating,
    reviewCount: p.reviewCount,
    soldCount: p.soldCount,
    sellerName: p.sellerName,
    shippingInfo: p.shippingInfo,
    description: p.description,
    images: p.images.join("|"),
    reviews: p.reviews
      .map((r) => `[${r.rating}★] ${r.reviewer} (${r.date}): ${r.body}`)
      .join(" || "),
    url: p.url,
    scrapedAt: p.scrapedAt,
  };
}

export function toJSON(products: Product[]): string {
  return JSON.stringify(products, null, 2);
}

export function downloadFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function toCSVCards(cards: ProductCard[]): string {
  return Papa.unparse(cards);
}

export function toJSONCards(cards: ProductCard[]): string {
  return JSON.stringify(cards, null, 2);
}

export function getFilename(format: "csv" | "json", prefix = "temu-products"): string {
  const date = new Date().toISOString().slice(0, 10);
  return `${prefix}-${date}.${format}`;
}

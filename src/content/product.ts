import { getAll, parsePrice, parseRating, parseCount } from "./shared";
import type { Product, ProductVariant, Review } from "../utils/types";

function scrapeProduct(): Product {
  // --- Title ---
  const title =
    document.querySelector<HTMLElement>("h1.HZ_BBbqn")?.textContent?.trim() ??
    document.querySelector<HTMLElement>("span._25g_jM0z")?.textContent?.trim() ??
    null;

  // --- Product ID (from URL) ---
  const urlParams = new URLSearchParams(window.location.search);
  const productId =
    urlParams.get("goods_id") ??
    window.location.pathname.match(/[-\w]+-g-?(\d+)\.html/)?.[1] ??
    null;

  // --- Price ---
  const priceEl = document.querySelector<HTMLElement>("#goods_price span._14At0Pe5");
  const rawPriceText = priceEl?.textContent?.trim() ?? null;
  const currency = rawPriceText?.match(/[^\d.,\s]+/)?.[0] ?? null;
  const price = parsePrice(rawPriceText);

  // --- Original / market price (shown as strikethrough on some products) ---
  const originalPriceEl = document.querySelector<HTMLElement>(
    "#goods_price [data-type='marketPrice'], #goods_price .n22m2FMz"
  );
  const rawOriginalText = originalPriceEl?.textContent?.trim() ?? null;
  const originalPrice = parsePrice(rawOriginalText);

  let discountPercent: number | null = null;
  if (price !== null && originalPrice !== null && originalPrice > price) {
    discountPercent = Math.round(((originalPrice - price) / originalPrice) * 100);
  }

  // --- Images ---
  // Temu lazy-loads off-screen thumbnails: loaded imgs have a real kwcdn URL in
  // `src`, but unloaded ones set src to a 1px base64 GIF and put the real URL in
  // `data-src`. We must read both. Scoped to #leftContent to avoid other images.
  const leftContent = document.querySelector("#leftContent");
  const container = leftContent ?? document;

  // Helper: resolve the real URL from an img element (loaded or lazy-not-yet-loaded)
  function resolveImgUrl(el: HTMLImageElement): string | null {
    // data-src is set on lazy images before they load; prefer it when present
    const candidate = el.dataset.src ?? (el.src?.startsWith("http") ? el.src : null);
    if (!candidate?.includes("kwcdn.com")) return null;
    return candidate.split("?")[0];
  }

  // 1st pass: semantic [role="option"] items inside the product listbox — each
  // option is one thumbnail and always contains exactly one product img.
  const listbox = container.querySelector('[role="listbox"]');
  let rawUrls: Array<string | null> = listbox
    ? Array.from(listbox.querySelectorAll<HTMLImageElement>('[role="option"] img')).map(resolveImgUrl)
    : [];

  // 2nd pass: fall back to all imgs in the listbox (handles markup variations)
  if (rawUrls.filter(Boolean).length === 0 && listbox) {
    rawUrls = Array.from(listbox.querySelectorAll<HTMLImageElement>("img")).map(resolveImgUrl);
  }

  // 3rd pass: scan entire #leftContent for any kwcdn image (broadest fallback)
  if (rawUrls.filter(Boolean).length === 0) {
    rawUrls = Array.from(container.querySelectorAll<HTMLImageElement>("img")).map(resolveImgUrl);
  }

  const images = [...new Set(rawUrls.filter((s): s is string => s !== null))];

  // --- Category (breadcrumb) ---
  const breadcrumbLinks = getAll("nav ol a._2Tl9qLr1");
  const category =
    breadcrumbLinks.length > 0
      ? breadcrumbLinks.map((el) => el.textContent?.trim()).filter(Boolean).join(" > ")
      : null;

  // --- Rating & review count ---
  const reviewSection = document.querySelector("#reviewContent");
  const rawRating = reviewSection
    ?.querySelector<HTMLElement>("span._377jlZDR")
    ?.textContent?.trim() ?? null;
  const rating = parseRating(rawRating);

  const rawReviewCount = reviewSection
    ?.querySelector<HTMLElement>("div.pkFBdEpJ")
    ?.textContent?.trim() ?? null;
  const reviewCount = parseCount(rawReviewCount);

  // --- Sold count ---
  const soldCount =
    document.querySelector<HTMLElement>("span._3MX1FGET")?.textContent?.trim() ?? null;

  // --- Seller name ---
  const sellerLink = document.querySelector<HTMLAnchorElement>("a._2Tl9qLr1[alt]");
  const sellerName = sellerLink?.getAttribute("alt") ?? null;

  // --- Shipping / delivery info ---
  const deliveryEl = document.querySelector<HTMLElement>("div._1yxZhUCz");
  const shippingInfo = deliveryEl?.textContent?.replace(/\s+/g, " ").trim() ?? null;

  // --- Variants (color / size / etc.) ---
  const variantGroups = getAll("div._3csHYvw1");
  const variants: ProductVariant[] = variantGroups.flatMap((group) => {
    const label =
      group.querySelector<HTMLElement>("span._3xAeViXW")?.textContent?.trim() ?? "";
    return getAll("div._2bzGqXzH[aria-label]", group).map((el) => ({
      label,
      value: el.getAttribute("aria-label") ?? "",
      price: null,
    }));
  });

  // --- Reviews ---
  const reviewCards = getAll("div._46rO8bke > div._244ldJXl", reviewSection ?? document);
  const reviews: Review[] = reviewCards.map((card) => {
    const reviewer =
      card.querySelector<HTMLElement>("div.XTEkYdlM")?.textContent?.trim() ?? null;

    const ratingEl = card.querySelector<HTMLElement>("div._7JDNQb0g[aria-label]");
    const ratingText = ratingEl?.getAttribute("aria-label") ?? null;
    const reviewRating = ratingText ? parseRating(ratingText.match(/[\d.]+/)?.[0] ?? null) : null;

    const dateEl = card.querySelector<HTMLElement>("div._1tSRIohB[aria-label]");
    const date = dateEl?.getAttribute("aria-label")?.replace(/^in\s+\w+\s+on\s+/i, "").trim() ?? null;

    const body =
      card.querySelector<HTMLElement>("section.YxrbHrgw div._2EO0yd2j")?.textContent?.trim() ?? null;

    return { reviewer, rating: reviewRating, date, body };
  });

  // --- Description (not visibly in static HTML for this product; placeholder) ---
  const description = null;

  return {
    productId,
    title,
    subtitle: null,
    price,
    originalPrice,
    discountPercent,
    currency,
    images,
    category,
    rating,
    reviewCount,
    soldCount,
    sellerName,
    shippingInfo,
    variants,
    reviews,
    description,
    url: window.location.href,
    scrapedAt: new Date().toISOString(),
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === "SCRAPE_PRODUCT") {
    try {
      const product = scrapeProduct();
      // Warn if selectors likely outdated (no title and no images)
      if (!product.title && product.images.length === 0) {
        chrome.runtime
          .sendMessage({ action: "SELECTOR_WARNING", payload: { type: "product" } })
          .catch(() => {});
      }
      sendResponse({ success: true, payload: product });
    } catch (err) {
      sendResponse({ success: false, error: String(err) });
    }
  }
  return true;
});

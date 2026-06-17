export function getText(selector: string, root: Document | Element = document): string | null {
  const el = root.querySelector(selector);
  return el ? el.textContent?.trim() || null : null;
}

export function getAttr(selector: string, attr: string, root: Document | Element = document): string | null {
  const el = root.querySelector(selector);
  return el ? (el as HTMLElement).getAttribute(attr) || null : null;
}

export function getAll(selector: string, root: Document | Element = document): Element[] {
  return Array.from(root.querySelectorAll(selector));
}

export function parsePrice(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

export function parseRating(raw: string | null): number | null {
  if (!raw) return null;
  const num = parseFloat(raw);
  return isNaN(num) ? null : num;
}

export function parseCount(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9]/g, "");
  const num = parseInt(cleaned, 10);
  return isNaN(num) ? null : num;
}

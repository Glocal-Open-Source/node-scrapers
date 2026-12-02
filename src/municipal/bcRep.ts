import type { OfficeRecord, QuickLink, Rep } from "../interfaces";
import { normalizeRepBoundary } from "../util/boundary";

export type BcMunicipalRepInput = Omit<Rep, "quick_links" | "offices"> & {
  quick_links?: unknown;
  offices?: unknown;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function quickLinks(value: unknown): QuickLink[] {
  // Some legacy rows wrap each link in an array; one BC row stores a single object.
  const links: unknown[] = Array.isArray(value) ? value.flat(Infinity) : [value];
  const normalized: QuickLink[] = [];
  for (const link of links) {
    if (!isObject(link)) continue;
    const title = text(link.title) ?? text(link.type);
    const url = text(link.url);
    if (title && url) normalized.push({ title, url });
  }
  return normalized;
}

function offices(value: unknown): OfficeRecord[] {
  if (!Array.isArray(value)) return [];
  const normalized: OfficeRecord[] = [];
  for (const office of value) {
    if (!isObject(office)) continue;
    const type = text(office.type);
    if (!type) continue;
    const result: OfficeRecord = { type };
    for (const key of ["tel", "fax", "email", "addr"] as const) {
      if (typeof office[key] === "string") result[key] = office[key];
    }
    const postal = text(office.postal) ?? text(office.post);
    if (postal !== undefined) result.postal = postal;
    normalized.push(result);
  }
  return normalized;
}

/** Preserve seat IDs and source metadata while using the public municipal Rep format. */
export function normalizeBcMunicipalRep(row: BcMunicipalRepInput): Rep {
  return normalizeRepBoundary({
    ...row,
    quick_links: quickLinks(row.quick_links),
    offices: offices(row.offices),
  });
}

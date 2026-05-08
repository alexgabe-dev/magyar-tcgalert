import { URL } from "node:url";

export function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

export function absoluteUrl(value: string | undefined, baseUrl: string): string | null {
  if (!value) return null;
  try {
    return new URL(value, baseUrl).toString();
  } catch {
    return null;
  }
}

export function parseHungarianForint(input: string): number | null {
  const matches = [...input.matchAll(/(\d[\d\s.]*)(?:,00)?\s*(?:Ft|HUF)/gi)];
  const last = matches.at(-1)?.[1];
  if (!last) return null;
  const normalized = last.replace(/[.\s]/g, "");
  const parsed = Number.parseInt(normalized, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function stableExternalIdFromUrl(url: string): string {
  const parsed = new URL(url);
  const parts = parsed.pathname.split("/").filter(Boolean);
  return parts.at(-1) ?? parsed.pathname;
}

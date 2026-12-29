import { readFileSync } from "node:fs";
import { join } from "node:path";
import { UPLOADS_ROOT } from "./uploadsPath.js";

const PALETTE = [
  "#4F46E5", "#0EA5E9", "#059669", "#D97706",
  "#DC2626", "#7C3AED", "#DB2777", "#0891B2",
];

function initialsFor(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

function colorFor(fullName: string): string {
  let hash = 0;
  for (let i = 0; i < fullName.length; i++) {
    hash = (hash * 31 + fullName.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length] as string;
}

/**
 * Generates a deterministic initials-based avatar as an inline SVG data URI.
 * Used whenever an employee has no photo, so the template engine never has
 * to null-check {{PhotoPlaceholder}}.
 */
export function generateFallbackAvatar(fullName: string): string {
  const initials = initialsFor(fullName);
  const bg = colorFor(fullName);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">` +
    `<rect width="256" height="256" fill="${bg}"/>` +
    `<text x="50%" y="50%" dy=".35em" text-anchor="middle" ` +
    `font-family="Arial, sans-serif" font-size="96" fill="#FFFFFF">${escapeXml(initials)}</text>` +
    `</svg>`;
  const base64 = Buffer.from(svg, "utf-8").toString("base64");
  return `data:image/svg+xml;base64,${base64}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const UPLOADS_URL_PREFIX = "/uploads/";

/**
 * Playwright's `page.setContent()` isn't a real navigation, so relative URLs
 * (the `/uploads/employee-photos/...` paths the admin upload API hands back)
 * never resolve — the image just fails to load. Since those uploads live on
 * this same machine's disk, inlining the file as a data URI sidesteps that
 * entirely instead of requiring the render pipeline to run against a live
 * HTTP server.
 */
function inlineLocalUpload(photoUrl: string): string | null {
  if (!photoUrl.startsWith(UPLOADS_URL_PREFIX)) return null;
  const relative = photoUrl.slice(UPLOADS_URL_PREFIX.length);
  if (!relative || relative.includes("..")) return null;
  try {
    const buffer = readFileSync(join(UPLOADS_ROOT, relative));
    const mime = relative.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    return `data:${mime};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Resolves the photo to use for an employee: their own photo, or a generated fallback. */
export function resolvePhoto(fullName: string, photoUrl: string | null | undefined): string {
  if (!photoUrl || !photoUrl.trim()) return generateFallbackAvatar(fullName);
  if (photoUrl.startsWith(UPLOADS_URL_PREFIX)) {
    // A bare "/uploads/..." path never resolves under Playwright's setContent
    // regardless of what caused the read to fail, so there's no scenario
    // where returning it as-is beats a visible fallback avatar.
    return inlineLocalUpload(photoUrl) ?? generateFallbackAvatar(fullName);
  }
  return photoUrl;
}

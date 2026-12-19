const PUBLIC_MEDIA_PREFIXES = ["portfolio/", "testimonials/", "site/"] as const;
const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;

/**
 * Valida a chave pública de mídia editorial antes de assinar uma URL do
 * bucket privado. Bloqueia path traversal e prefixos de galerias privadas
 * (OWASP API1 — IDOR; menor privilégio — Saltzer & Schroeder).
 */
export function resolvePublicMediaKey(
  segments: readonly string[] | undefined | null,
): string | null {
  if (!segments || segments.length === 0) return null;
  for (const segment of segments) {
    if (
      !segment ||
      segment === "." ||
      segment === ".." ||
      segment.includes("..") ||
      segment.includes("\\") ||
      !SAFE_SEGMENT.test(segment)
    ) {
      return null;
    }
  }
  const key = segments.join("/");
  if (
    !PUBLIC_MEDIA_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
    key.includes("//")
  ) {
    return null;
  }
  return key;
}

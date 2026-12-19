const MEDIA_PATH = /^\/api\/media\/[A-Za-z0-9._/-]+$/;

export function isDisplayableImageUrl(
  value: string | null | undefined,
): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith("/api/media/")) {
    return (
      MEDIA_PATH.test(trimmed) &&
      !trimmed.includes("..") &&
      !trimmed.includes("//")
    );
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.hostname === "example.com") return false;
    return true;
  } catch {
    return false;
  }
}

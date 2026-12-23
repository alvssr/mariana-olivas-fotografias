import { connection } from "next/server";
import type { AppContainer } from "@/infrastructure/composition/container";
import { getContainer } from "@/infrastructure/composition/container";
import { adminCredential } from "@/presentation/http/http-utils";
import { resolvePublicMediaKey } from "@/presentation/http/media-key";

const MEDIA_URL_TTL_SECONDS = 300;
const PUBLIC_KEY_CACHE_TTL_MS = 30_000;
const publicKeyCache = new Map<string, number>();

function isCachedPublicKey(key: string): boolean {
  const expiresAt = publicKeyCache.get(key);
  if (expiresAt === undefined) return false;
  if (expiresAt > Date.now()) return true;
  publicKeyCache.delete(key);
  return false;
}

function cachePublicKey(key: string): void {
  // shortcut: per-process unbounded map; move to shared cache/eviction if key volume grows.
  if (publicKeyCache.size >= 500) publicKeyCache.clear();
  publicKeyCache.set(key, Date.now() + PUBLIC_KEY_CACHE_TTL_MS);
}

function notFound() {
  return new Response("Mídia não encontrada.", {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
}

async function isPublishedMedia(deps: AppContainer, key: string): Promise<boolean> {
  const url = `/api/media/${key}`;
  if (key.startsWith("site/")) {
    const siteContent = await deps.siteContent.get();
    return siteContent?.heroImageUrl === url || siteContent?.aboutImageUrl === url;
  }
  if (key.startsWith("testimonials/")) {
    const testimonials = await deps.testimonials.listPublished();
    return testimonials.some((testimonial) => testimonial.imageUrl === url);
  }
  if (key.startsWith("portfolio/")) {
    const [portfolio, collections] = await Promise.all([
      deps.portfolio.listAll(),
      deps.portfolioCollections.listPublished(),
    ]);
    return (
      collections.some((collection) => collection.coverImageUrl === url) ||
      portfolio.some(
        (item) =>
          item.published &&
          (item.imageUrl === url || item.images.includes(url)),
      )
    );
  }
  return false;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ key: string[] }> },
) {
  await connection();
  const { key } = await context.params;
  const objectKey = resolvePublicMediaKey(key);
  if (!objectKey) return notFound();

  const deps = getContainer();
  try {
    if (!isCachedPublicKey(objectKey)) {
      const published = await isPublishedMedia(deps, objectKey);
      if (!published && !(await deps.adminAuth.isAuthorized(adminCredential(request)))) {
        return notFound();
      }
      if (published) cachePublicKey(objectKey);
    }
    const signed = await deps.storage.createDownloadUrl({
      key: objectKey,
      expiresInSeconds: MEDIA_URL_TTL_SECONDS,
    });
    return new Response(null, {
      status: 307,
      headers: {
        Location: signed.url,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return notFound();
  }
}

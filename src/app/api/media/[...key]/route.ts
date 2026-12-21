import { connection } from "next/server";
import type { AppContainer } from "@/infrastructure/composition/container";
import { getContainer } from "@/infrastructure/composition/container";
import { adminCredential } from "@/presentation/http/http-utils";
import { resolvePublicMediaKey } from "@/presentation/http/media-key";

const MEDIA_URL_TTL_SECONDS = 300;

function notFound() {
  return new Response("Mídia não encontrada.", {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
}

async function isPublishedMedia(deps: AppContainer, key: string): Promise<boolean> {
  const url = `/api/media/${key}`;
  const [portfolio, collections, testimonials, siteContent] = await Promise.all([
    deps.portfolio.listAll(),
    deps.portfolioCollections.listPublished(),
    deps.testimonials.listPublished(),
    deps.siteContent.get(),
  ]);
  return (
    siteContent?.heroImageUrl === url ||
    siteContent?.aboutImageUrl === url ||
    collections.some((collection) => collection.coverImageUrl === url) ||
    testimonials.some((testimonial) => testimonial.imageUrl === url) ||
    portfolio.some(
      (item) =>
        item.published &&
        (item.imageUrl === url || item.images.includes(url)),
    )
  );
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
    if (
      !(await isPublishedMedia(deps, objectKey)) &&
      !(await deps.adminAuth.isAuthorized(adminCredential(request)))
    ) {
      return notFound();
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

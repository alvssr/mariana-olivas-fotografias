import { connection } from "next/server";
import { getContainer } from "@/infrastructure/composition/container";
import { resolvePublicMediaKey } from "@/presentation/http/media-key";

const MEDIA_URL_TTL_SECONDS = 300;

function notFound() {
  return new Response("Mídia não encontrada.", {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string[] }> },
) {
  await connection();
  const { key } = await context.params;
  const objectKey = resolvePublicMediaKey(key);
  if (!objectKey) return notFound();

  try {
    const signed = await getContainer().storage.createDownloadUrl({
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

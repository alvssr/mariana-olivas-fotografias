import { makeZip, predictLength } from "client-zip";
import { AdminOrderDetailsUseCase } from "@/application/use-cases/admin/admin-order-details.use-case";
import { HttpError } from "./http-error";
import { query, route } from "./http-utils";
import { empty } from "./responses";

// shortcut: synchronous ZIP is capped at 200 MiB and 100 seconds; prebuild larger archives in a background job if needed.
const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;
const MAX_ARCHIVE_MS = 100_000;
const CHECK_MS = 25_000;
const SIZE_CHECK_CONCURRENCY = 12;
const ARCHIVE_UNAVAILABLE = "Não foi possível preparar o ZIP. Baixe as fotos pelas miniaturas.";

export const downloadOrderArchive = route(async (deps, request) => {
  const input = query(request);
  const started = performance.now();
  const cancel = new AbortController();
  const checkSignal = AbortSignal.any([request.signal, cancel.signal, AbortSignal.timeout(CHECK_MS)]);
  const { photos, expiresInSeconds } = await new AdminOrderDetailsUseCase(deps).prepareArchive(input, checkSignal)
    .catch((error: unknown) => {
      if (checkSignal.aborted) throw new HttpError(504, "ZIP_TIMEOUT", ARCHIVE_UNAVAILABLE);
      throw error;
    });
  const deadline = started + Math.min(MAX_ARCHIVE_MS, expiresInSeconds * 1000);
  const transferSignal = AbortSignal.any([
    request.signal, cancel.signal, AbortSignal.timeout(Math.max(0, Math.floor(deadline - performance.now()))),
  ]);
  const metadataSignal = AbortSignal.any([checkSignal, transferSignal]);
  const entries: { key: string; name: string; size: number }[] = [];
  let total = 0;

  try {
    for (let start = 0; start < photos.length; start += SIZE_CHECK_CONCURRENCY) {
      metadataSignal.throwIfAborted();
      const batch = photos.slice(start, start + SIZE_CHECK_CONCURRENCY);
      const sizes = await Promise.all(batch.map((photo) => deps.storage.getObjectSize(photo.originalKey, metadataSignal)));
      for (const [index, photo] of batch.entries()) {
        const size = sizes[index];
        if (size === undefined || !Number.isSafeInteger(size) || size < 1) {
          throw new HttpError(409, "ZIP_FILE_UNAVAILABLE", ARCHIVE_UNAVAILABLE);
        }
        total += size;
        if (total > MAX_ARCHIVE_BYTES) {
          throw new HttpError(413, "ZIP_TOO_LARGE", "O ZIP excede 200 MiB. Baixe as fotos pelas miniaturas.");
        }
        const baseName = (photo.fileName.split(/[/\\]/).pop() ?? "")
          .replace(/[<>:"|?*\p{Cc}]/gu, "_").slice(0, 120).trim().replace(/\.+$/, "");
        entries.push({ key: photo.originalKey, name: `${String(start + index + 1).padStart(3, "0")}-${baseName || "foto"}`, size });
      }
    }
    metadataSignal.throwIfAborted();
  } catch (error) {
    cancel.abort();
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "ZIP_UNAVAILABLE", ARCHIVE_UNAVAILABLE);
  }
  if (input.check === "1") return empty();

  async function* originals() {
    for (const { key, name, size } of entries) {
      transferSignal.throwIfAborted();
      const lifetime = Math.floor((deadline - performance.now()) / 1000);
      if (lifetime < 1) throw new Error(ARCHIVE_UNAVAILABLE);
      const { url } = await deps.storage.createDownloadUrl({ key, expiresInSeconds: lifetime, noStore: true });
      const response = await fetch(url, { signal: transferSignal, cache: "no-store", redirect: "error" });
      if (!response.ok || !response.body || Number(response.headers.get("content-length")) !== size) {
        await response.body?.cancel();
        throw new Error(ARCHIVE_UNAVAILABLE);
      }
      let remaining = size;
      const input = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          remaining -= chunk.byteLength;
          if (remaining < 0) throw new Error(ARCHIVE_UNAVAILABLE);
          controller.enqueue(chunk);
        },
        flush() {
          if (remaining !== 0) throw new Error(ARCHIVE_UNAVAILABLE);
        },
      }), { signal: transferSignal });
      yield { name, size, input };
    }
  }

  const reader = makeZip(originals()).getReader();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch {
        cancel.abort();
        controller.error(new Error(ARCHIVE_UNAVAILABLE));
      }
    },
    cancel() {
      cancel.abort();
      return reader.cancel().catch(() => undefined);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="fotos-do-pedido.zip"',
      "Content-Length": predictLength(entries).toString(),
      "Cache-Control": "private, no-store",
    },
  });
}, true);

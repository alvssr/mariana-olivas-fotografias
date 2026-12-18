import { GetObjectCommand, type GetObjectCommandOutput, type S3Client } from "@aws-sdk/client-s3";
import { addAbortSignal, Readable } from "node:stream";
import { InvalidUploadError } from "@/application/errors/application-error";
import { MAX_PHOTO_UPLOAD_BYTES } from "@/application/shared/photo-upload-limits";

const HEADER_BYTES = 12;
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const RIFF_SIGNATURE = Buffer.from("RIFF");
const WEBP_SIGNATURE = Buffer.from("WEBP");

function imageFormat(header: Buffer): "jpeg" | "png" | "webp" | null {
  if (header.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) {
    return "jpeg";
  }
  if (header.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return "png";
  }
  if (header.subarray(0, 4).equals(RIFF_SIGNATURE) && header.subarray(8, 12).equals(WEBP_SIGNATURE)) {
    return "webp";
  }
  return null;
}

async function readExact(response: GetObjectCommandOutput, bytes: number, signal: AbortSignal) {
  const { Body, ContentLength } = response;
  if (!(Body instanceof Readable) || ContentLength !== bytes) {
    if (Body instanceof Readable) Body.destroy();
    throw new InvalidUploadError("Não foi possível confirmar o tamanho do original.");
  }

  const data = Buffer.allocUnsafe(bytes);
  let offset = 0;
  for await (const chunk of addAbortSignal(signal, Body)) {
    if (!Buffer.isBuffer(chunk) || offset + chunk.length > bytes) {
      throw new InvalidUploadError("O original excedeu o tamanho confirmado.");
    }
    chunk.copy(data, offset);
    offset += chunk.length;
  }
  if (offset !== bytes) {
    throw new InvalidUploadError("O original está incompleto.");
  }
  return data;
}

/** Confere o objeto real usando apenas o prefixo antes de autorizar a leitura integral. */
export async function readValidatedImage(
  client: S3Client,
  bucket: string,
  key: string,
  signal: AbortSignal,
) {
  const probe = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${HEADER_BYTES - 1}` }),
    { abortSignal: signal },
  );
  const size = Number(/^bytes 0-11\/(\d+)$/.exec(probe.ContentRange ?? "")?.[1]);
  if (!Number.isSafeInteger(size) || size < HEADER_BYTES || !probe.ETag) {
    if (probe.Body instanceof Readable) probe.Body.destroy();
    throw new InvalidUploadError("Não foi possível confirmar o tamanho do original.");
  }
  if (size > MAX_PHOTO_UPLOAD_BYTES) {
    if (probe.Body instanceof Readable) probe.Body.destroy();
    throw new InvalidUploadError("O original excede o limite de 50 MiB.");
  }

  const header = await readExact(probe, HEADER_BYTES, signal);
  const format = imageFormat(header);
  if (!format) {
    throw new InvalidUploadError("O original deve ser uma imagem JPEG, PNG ou WebP.");
  }

  const object = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key, IfMatch: probe.ETag }),
    { abortSignal: signal },
  );
  const data = await readExact(object, size, signal);
  if (!data.subarray(0, HEADER_BYTES).equals(header)) {
    throw new InvalidUploadError("O original mudou durante a validação.");
  }
  return { data, format };
}

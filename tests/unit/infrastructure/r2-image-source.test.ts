import { Readable } from "node:stream";
import { type S3Client } from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";
import { InvalidUploadError } from "@/application/errors/application-error";
import { readValidatedImage } from "@/infrastructure/storage/r2-image-source";

const key = "galleries/gallery-1/originals/test.png";
const bucket = "test-bucket";
const etag = '"original-version"';
const header = Buffer.from("89504e470d0a1a0a0000000d", "hex");
const original = Buffer.concat([header, Buffer.from("test")]);

function setup() {
  const send = vi.fn();
  const signal = new AbortController().signal;
  return { send, signal, read: () => readValidatedImage({ send } as unknown as S3Client, bucket, key, signal) };
}

function probe(body = Readable.from([header])) {
  return {
    Body: body,
    ContentLength: 12,
    ContentRange: `bytes 0-11/${original.length}`,
    ETag: etag,
  };
}

describe("readValidatedImage", () => {
  it.each([
    ["o ETag está ausente", { ETag: undefined }],
    ["o tamanho anunciado é menor que o cabeçalho", { ContentRange: "bytes 0-11/11" }],
  ])("interrompe antes da leitura quando %s", async (_reason, metadata) => {
    const { send, read } = setup();
    const readChunk = vi.fn();
    const body = new Readable({ read: readChunk });
    send.mockResolvedValueOnce({ ...probe(body), ...metadata });

    await expect(read()).rejects.toBeInstanceOf(InvalidUploadError);
    expect(send).toHaveBeenCalledTimes(1);
    expect(readChunk).not.toHaveBeenCalled();
    expect(body.destroyed).toBe(true);
  });

  it("rejeita fluxo truncado mesmo com Content-Length compatível com o probe", async () => {
    const { send, read } = setup();
    send.mockResolvedValueOnce(probe()).mockResolvedValueOnce({
      Body: Readable.from([original.subarray(0, -1)]),
      ContentLength: original.length,
    });

    await expect(read()).rejects.toThrow("incompleto");
  });

  it("rejeita troca de assinatura mesmo se o servidor aceitar a leitura condicionada ao ETag", async () => {
    const { send, signal, read } = setup();
    const replacement = Buffer.from(original);
    replacement[0] = 0;
    send.mockResolvedValueOnce(probe()).mockResolvedValueOnce({
      Body: Readable.from([replacement]),
      ContentLength: replacement.length,
    });

    await expect(read()).rejects.toThrow("mudou durante a validação");
    expect(send).toHaveBeenNthCalledWith(1, expect.objectContaining({
      input: { Bucket: bucket, Key: key, Range: "bytes=0-11" },
    }), { abortSignal: signal });
    expect(send).toHaveBeenNthCalledWith(2, expect.objectContaining({
      input: { Bucket: bucket, Key: key, IfMatch: etag },
    }), { abortSignal: signal });
  });
});

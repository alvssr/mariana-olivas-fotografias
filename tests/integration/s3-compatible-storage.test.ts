import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { expect, it } from "vitest";
import { parseEnv } from "@/infrastructure/config/env";
import { readValidatedImage } from "@/infrastructure/storage/r2-image-source";
import { R2StorageAdapter } from "@/infrastructure/storage/r2-storage";

it("usa o caminho do endpoint customizado para upload, leitura e remoção de objetos privados", async () => {
  const originals = "galleries/gallery-1/originals/photo.png";
  const previews = "galleries/gallery-1/previews/photo.png";
  const bucket = "test-bucket";
  const prefix = `/storage/v1/s3/${bucket}/`;
  const image = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const preview = Buffer.from("preview");
  const etag = '"image-version"';
  const calls: Array<{ method?: string; path: string; headers: Record<string, unknown>; body: Buffer }> = [];

  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const { pathname } = new URL(request.url!, "http://localhost");
    calls.push({ method: request.method, path: pathname, headers: request.headers, body: Buffer.concat(chunks) });

    if (request.method === "GET" && pathname === prefix + originals) {
      const sample = request.headers.range === "bytes=0-11";
      const body = sample ? image.subarray(0, 12) : image;
      response.writeHead(sample ? 206 : 200, {
        ETag: etag,
        "Content-Length": body.length,
        ...(sample ? { "Content-Range": `bytes 0-11/${image.length}` } : {}),
      });
      response.end(body);
      return;
    }
    if (request.method === "GET" && pathname === prefix + previews) {
      response.end(preview);
      return;
    }
    response.writeHead(request.method === "DELETE" ? 204 : 200).end();
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let adapter: R2StorageAdapter | undefined;
  try {
    const { port } = server.address() as AddressInfo;
    adapter = new R2StorageAdapter(parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://localhost/studio",
      JWT_SECRET: "test".repeat(8),
      REDIS_URL: "rediss://redis.example.test:6379",
      S3_ENDPOINT: `http://127.0.0.1:${port}/storage/v1/s3`,
      S3_REGION: "us-east-1",
      S3_FORCE_PATH_STYLE: "true",
      R2_BUCKET: bucket,
      R2_ACCESS_KEY_ID: "test-access-key",
      R2_SECRET_ACCESS_KEY: "test-secret-key",
      ASAAS_API_KEY: "test-api-key",
      ASAAS_WEBHOOK_SECRET: "test-webhook-secret-0123456789abcdef",
    }));

    const upload = await adapter.createUploadUrl({ key: originals, contentType: "image/png" });
    const signedUpload = new URL(upload.url);
    expect(signedUpload.searchParams.get("X-Amz-Credential")).toContain("/us-east-1/s3/aws4_request");
    expect(signedUpload.searchParams.has("x-amz-checksum-crc32")).toBe(false);
    expect((await fetch(upload.url, {
      method: "PUT", headers: { "Content-Type": "image/png" }, body: new Uint8Array(image),
    })).ok).toBe(true);

    expect(await readValidatedImage(adapter.s3, adapter.bucketName, originals, AbortSignal.timeout(2_000)))
      .toEqual({ data: image, format: "png" });
    await adapter.s3.send(new PutObjectCommand({ Bucket: adapter.bucketName, Key: previews, Body: preview }));

    const download = await adapter.createDownloadUrl({ key: previews });
    expect(Buffer.from(await (await fetch(download.url)).arrayBuffer())).toEqual(preview);
    await adapter.deleteObject(previews);

    expect(calls.map(({ method, path }) => [method, path])).toEqual([
      ["PUT", prefix + originals],
      ["GET", prefix + originals],
      ["GET", prefix + originals],
      ["PUT", prefix + previews],
      ["GET", prefix + previews],
      ["DELETE", prefix + previews],
    ]);
    expect(calls[0]?.body).toEqual(image);
    expect(calls[1]?.headers).toMatchObject({ range: "bytes=0-11" });
    expect(calls[2]?.headers).toMatchObject({ "if-match": etag });
    expect(calls[3]?.body).toEqual(preview);
    expect(calls[3]?.headers).not.toHaveProperty("x-amz-sdk-checksum-algorithm");
  } finally {
    adapter?.s3.destroy();
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

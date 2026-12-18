import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "@/infrastructure/config/env";
import { R2StorageAdapter } from "@/infrastructure/storage/r2-storage";

vi.mock("@aws-sdk/s3-request-presigner", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/s3-request-presigner")>();
  return { ...actual, getSignedUrl: vi.fn(actual.getSignedUrl) };
});

const originals = "galleries/gallery-1/originals/minha foto.jpg";
const previews = "galleries/gallery-1/previews/minha foto.jpg";
const now = new Date("2026-05-01T12:00:00.000Z");

function setup() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  return new R2StorageAdapter({
    R2_ACCOUNT_ID: "test-account",
    R2_BUCKET: "test-bucket",
    R2_ACCESS_KEY_ID: "test-access-key",
    R2_SECRET_ACCESS_KEY: "test-signing-secret",
  } as Env);
}

afterEach(() => {
  vi.mocked(getSignedUrl).mockClear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("R2StorageAdapter", () => {
  it("assina PUT de upload e GET de original e prévia para operações e objetos distintos", async () => {
    const adapter = setup();
    const upload = await adapter.createUploadUrl({ key: originals, contentType: "image/jpeg", expiresInSeconds: 120 });
    const original = await adapter.createDownloadUrl({ key: originals, expiresInSeconds: 120 });
    const preview = await adapter.createDownloadUrl({ key: previews, expiresInSeconds: 120 });

    const calls = vi.mocked(getSignedUrl).mock.calls;
    const uploadCommand = calls[0]![1];
    const downloadCommand = calls[1]![1];
    const previewCommand = calls[2]![1];
    expect(uploadCommand).toBeInstanceOf(PutObjectCommand);
    expect(downloadCommand).toBeInstanceOf(GetObjectCommand);
    expect(previewCommand).toBeInstanceOf(GetObjectCommand);
    expect(uploadCommand.input).toEqual({ Bucket: "test-bucket", Key: originals, ContentType: "image/jpeg" });
    expect(downloadCommand.input).toEqual({ Bucket: "test-bucket", Key: originals });
    expect(previewCommand.input).toEqual({ Bucket: "test-bucket", Key: previews });

    const signatures = new Set<string>();
    for (const [result, key] of [[upload, originals], [original, originals], [preview, previews]] as const) {
      const url = new URL(result.url);
      expect(url.origin).toBe("https://test-account.r2.cloudflarestorage.com");
      expect(decodeURIComponent(url.pathname)).toBe(`/test-bucket/${key}`);
      expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
      expect(url.searchParams.get("X-Amz-Expires")).toBe("120");
      const signature = url.searchParams.get("X-Amz-Signature");
      expect(signature).toMatch(/^[a-f0-9]{64}$/);
      signatures.add(signature!);
      expect(result).toMatchObject({ key, expiresAt: new Date(now.getTime() + 120_000) });
      expect(result.url).not.toContain("test-signing-secret");
    }
    expect(signatures.size).toBe(3);
  });

  it("aplica os prazos padrão e limita a validade solicitada", async () => {
    const adapter = setup();
    const upload = await adapter.createUploadUrl({ key: originals, contentType: "image/jpeg" });
    const download = await adapter.createDownloadUrl({ key: previews, expiresInSeconds: Number.NaN });
    const capped = await adapter.createDownloadUrl({ key: previews, expiresInSeconds: 5_000 });

    expect(new URL(upload.url).searchParams.get("X-Amz-Expires")).toBe("600");
    expect(new URL(download.url).searchParams.get("X-Amz-Expires")).toBe("180");
    expect(new URL(capped.url).searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(capped.expiresAt).toEqual(new Date(now.getTime() + 3_600_000));
  });

  it("envia a exclusão ao bucket e objeto exatos e propaga a falha do R2", async () => {
    const adapter = setup();
    const unavailable = new Error("R2 indisponível");
    const send = vi.spyOn(adapter.s3, "send").mockRejectedValueOnce(unavailable);
    await expect(adapter.deleteObject(previews)).rejects.toBe(unavailable);
    const command = send.mock.calls[0]![0];
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toEqual({ Bucket: "test-bucket", Key: previews });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

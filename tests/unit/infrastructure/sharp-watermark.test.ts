import { GetObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { MAX_PHOTO_UPLOAD_BYTES } from "@/application/shared/photo-upload-limits";
import { SharpWatermarkAdapter } from "@/infrastructure/storage/sharp-watermark";
import { watermarkOverlay } from "@/infrastructure/storage/watermark-overlay";

const input = { sourceKey: "originals/test.jpg", outputKey: "previews/test.jpg" };
const etag = '"original-version"';

function setup() {
  const send = vi.fn();
  const adapter = new SharpWatermarkAdapter({ send } as unknown as S3Client, "test");
  return { send, adapter };
}

function probe(header: Buffer, size: number) {
  return {
    Body: Readable.from([header]),
    ContentLength: header.length,
    ContentRange: `bytes 0-11/${size}`,
    ContentType: "application/octet-stream",
    ETag: etag,
  };
}

async function renderPreview(original: Buffer): Promise<Buffer> {
  const { send, adapter } = setup();
  send
    .mockResolvedValueOnce(probe(original.subarray(0, 12), original.length))
    .mockResolvedValueOnce({ Body: Readable.from([original]), ContentLength: original.length })
    .mockResolvedValueOnce({});

  await adapter.applyWatermark(input);
  const upload = send.mock.calls[2]![0] as PutObjectCommand;
  return upload.input.Body as Buffer;
}

function image(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: "#446655" } });
}

describe("watermarkOverlay", () => {
  it("gera três linhas centralizadas com passo de 168 px e opacidade de 0.18", () => {
    const width = 640;
    const height = 480;
    const svg = watermarkOverlay(width, height, Buffer.alloc(width * height * 3)).toString();

    expect(svg).toContain('opacity="0.18"');
    expect(svg).toContain('stroke="#2C4A3E"');
    expect(svg.match(/translate\(320 \d+\) rotate\(-8\)/g)).toEqual([
      "translate(320 72) rotate(-8)",
      "translate(320 240) rotate(-8)",
      "translate(320 408) rotate(-8)",
    ]);
  });
});

describe("SharpWatermarkAdapter", () => {
  it("grava a marca no JPEG inclusive no recorte central 4:3 da miniatura de uma foto estreita", async () => {
    const width = 80;
    const height = 520;
    const original = await sharp({ create: { width, height, channels: 3, background: "#fff" } }).png().toBuffer();
    const preview = await renderPreview(original);
    const thumbnail = await sharp(preview)
      .extract({ left: 0, top: 230, width, height: 60 })
      .greyscale().raw().toBuffer();

    expect(thumbnail.filter((pixel) => pixel < 235).length).toBeGreaterThan(50);
  });

  it.each(["jpeg", "png", "webp"] as const)("valida %s pelo cabeçalho e fixa o ETag na leitura integral", async (format) => {
    const original = await image(120, 80).toFormat(format).toBuffer();
    const { send, adapter } = setup();
    send
      .mockResolvedValueOnce(probe(original.subarray(0, 12), original.length))
      .mockResolvedValueOnce({ Body: Readable.from([original]), ContentLength: original.length })
      .mockResolvedValueOnce({});

    expect(await adapter.applyWatermark(input)).toMatchObject({ width: 120, height: 80 });
    const [preflight, download, upload] = send.mock.calls.map(([command]) => command);
    expect(preflight).toBeInstanceOf(GetObjectCommand);
    expect(preflight.input).toMatchObject({ Range: "bytes=0-11", Key: input.sourceKey });
    expect(download).toBeInstanceOf(GetObjectCommand);
    expect(download.input).toMatchObject({ IfMatch: etag, Key: input.sourceKey });
    expect(upload).toBeInstanceOf(PutObjectCommand);
    expect(upload.input).toMatchObject({ Key: input.outputKey, ContentType: "image/jpeg" });
  });

  it("rejeita tamanho acima de 50 MiB antes de ler o corpo", async () => {
    const { send, adapter } = setup();
    const read = vi.fn();
    const body = new Readable({ read });
    send.mockResolvedValueOnce({ ...probe(Buffer.alloc(12), MAX_PHOTO_UPLOAD_BYTES + 1), Body: body });

    await expect(adapter.applyWatermark(input)).rejects.toThrow("50 MiB");
    expect(send).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
    expect(body.destroyed).toBe(true);
  });

  it("rejeita formato fora da lista mesmo com MIME de JPEG", async () => {
    const gif = await image(32, 32).gif().toBuffer();
    const { send, adapter } = setup();
    send.mockResolvedValueOnce({
      ...probe(gif.subarray(0, 12), gif.length),
      ContentType: "image/jpeg",
    });

    await expect(adapter.applyWatermark(input)).rejects.toThrow("JPEG, PNG ou WebP");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("descarta o corpo quando o servidor ignora o Range", async () => {
    const { send, adapter } = setup();
    const read = vi.fn();
    const body = new Readable({ read });
    send.mockResolvedValueOnce({ Body: body, ContentLength: 2000, ETag: etag });

    await expect(adapter.applyWatermark(input)).rejects.toThrow("confirmar o tamanho");
    expect(send).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
    expect(body.destroyed).toBe(true);
  });

  it("interrompe a leitura se o fluxo exceder o tamanho confirmado", async () => {
    const original = await image(32, 32).png().toBuffer();
    const { send, adapter } = setup();
    send
      .mockResolvedValueOnce(probe(original.subarray(0, 12), original.length))
      .mockResolvedValueOnce({
        Body: Readable.from([original, Buffer.from([0])]),
        ContentLength: original.length,
      });

    await expect(adapter.applyWatermark(input)).rejects.toThrow("excedeu o tamanho confirmado");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("não grava prévia se o R2 rejeitar o ETag da leitura integral", async () => {
    const original = await image(32, 32).jpeg().toBuffer();
    const { send, adapter } = setup();
    send
      .mockResolvedValueOnce(probe(original.subarray(0, 12), original.length))
      .mockRejectedValueOnce(new Error("PreconditionFailed"));

    await expect(adapter.applyWatermark(input)).rejects.toThrow("PreconditionFailed");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("remove EXIF com coordenadas GPS da prévia", async () => {
    const original = await image(320, 240).jpeg().withExif({
      IFD0: { Copyright: "Studio fixture" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "51/1 30/1 3230/100",
        GPSLongitudeRef: "W",
        GPSLongitude: "0/1 7/1 4366/100",
      },
    }).toBuffer();
    const { exif } = await sharp(original).metadata();
    expect(exif?.includes("Studio fixture")).toBe(true);
    // A tag 0x8825 aponta para o diretório GPS no EXIF.
    const gpsPointer = exif?.subarray(6, 8).toString() === "II" ? [0x25, 0x88] : [0x88, 0x25];
    expect(exif?.includes(Buffer.from(gpsPointer))).toBe(true);

    const preview = await renderPreview(original);

    expect((await sharp(preview).metadata()).exif).toBeUndefined();
  });

  it("adapta o halo aos dois lados da mesma foto e repete a marca nos quadrantes", async () => {
    const width = 640;
    const height = 480;
    const lightHalf = await sharp({ create: { width: width / 2, height, channels: 3, background: "#fff" } }).png().toBuffer();
    const original = await image(width, height)
      .composite([{ input: lightHalf, left: width / 2, top: 0 }]).jpeg().toBuffer();
    const preview = await renderPreview(original);
    const [plain, marked] = await Promise.all(
      [original, preview].map((buffer) => sharp(buffer).greyscale().raw().toBuffer()),
    );
    expect(marked).toHaveLength(width * height);

    const changed = [0, 0, 0, 0];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        const direction = x < width / 2 ? 1 : -1;
        if ((marked[index]! - plain[index]!) * direction > 12) {
          const quadrant = (y < height / 2 ? 0 : 2) + (x < width / 2 ? 0 : 1);
          changed[quadrant]!++;
        }
      }
    }
    for (const count of changed) expect(count).toBeGreaterThan(100);
  });

  it("orienta e reduz a prévia sem modificar o original", async () => {
    const original = await image(2000, 1000).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const { send, adapter } = setup();
    send
      .mockResolvedValueOnce(probe(original.subarray(0, 12), original.length))
      .mockResolvedValueOnce({ Body: Readable.from([original]), ContentLength: original.length })
      .mockResolvedValueOnce({});

    expect(await adapter.applyWatermark(input)).toMatchObject({ width: 800, height: 1600 });
    const upload = send.mock.calls[2]![0] as PutObjectCommand;
    expect(upload.input.Key).toBe(input.outputKey);
    expect(await sharp(upload.input.Body as Buffer).metadata()).toMatchObject({
      width: 800, height: 1600, format: "jpeg",
    });
  });

  it.each([{ background: "#fff", direction: -1 }, { background: "#000", direction: 1 }])(
    "preserva contraste em fundo $background",
    async ({ background, direction }) => {
      const original = await sharp({ create: { width: 640, height: 480, channels: 3, background } }).jpeg().toBuffer();
      const preview = await renderPreview(original);
      const pixels = await sharp(preview).greyscale().raw().toBuffer();
      const base = direction === 1 ? 0 : 255;
      expect(pixels.filter((pixel) => (pixel - base) * direction > 20).length).toBeGreaterThan(400);
    },
  );
});

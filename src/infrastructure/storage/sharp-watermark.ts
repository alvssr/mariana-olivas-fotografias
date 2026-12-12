import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import type {
  WatermarkInput,
  WatermarkPort,
  WatermarkResult,
} from "@/application/ports/watermark.port";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Gera derivada de pré-visualização com marca d'água a partir do original
 * privado no R2. O original nunca é sobrescrito; a prévia é gravada em
 * chave separada (Separation of Concerns; ADR-0006).
 */
export class SharpWatermarkAdapter implements WatermarkPort {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async applyWatermark(input: WatermarkInput): Promise<WatermarkResult> {
    const object = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: input.sourceKey }),
    );
    const body = object.Body as
      | { transformToByteArray(): Promise<Uint8Array> }
      | undefined;
    if (!body) {
      throw new Error("Original indisponível para geração de prévia.");
    }
    const source = Buffer.from(await body.transformToByteArray());

    const metadata = await sharp(source).metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;
    if (width <= 0 || height <= 0) {
      throw new Error("Dimensões da imagem não puderam ser determinadas.");
    }

    const opacity = Math.min(1, Math.max(0.05, input.opacity ?? 0.3));
    const fontSize = Math.max(22, Math.round(width / 28));
    const label = escapeXml(input.text);
    const rows = [0.22, 0.5, 0.78]
      .map(
        (ratio) =>
          `<text x="50%" y="${Math.round(height * ratio)}" text-anchor="middle" transform="rotate(-24 ${Math.round(width / 2)} ${Math.round(height * ratio)})">${label}</text>`,
      )
      .join("");

    const overlay = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <g fill="#ffffff" font-family="sans-serif" font-size="${fontSize}" font-weight="700" opacity="${opacity}" letter-spacing="${Math.max(1, Math.round(fontSize / 8))}">
          ${rows}
        </g>
      </svg>`,
    );

    const preview = await sharp(source)
      .composite([{ input: overlay, blend: "over" }])
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.outputKey,
        Body: preview,
        ContentType: "image/jpeg",
      }),
    );

    return { outputKey: input.outputKey, width, height };
  }
}

import {
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import { InvalidUploadError } from "@/application/errors/application-error";
import type {
  WatermarkInput,
  WatermarkPort,
  WatermarkResult,
} from "@/application/ports/watermark.port";
import { readValidatedImage } from "./r2-image-source";

const MAX_INPUT_PIXELS = 64_000_000;
const MAX_PREVIEW_EDGE = 1600;
const WORK_TIMEOUT_MS = 20_000;
const SHARP_TIMEOUT_SECONDS = 8;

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
    const signal = AbortSignal.timeout(WORK_TIMEOUT_MS);
    const source = await readValidatedImage(this.client, this.bucket, input.sourceKey, signal);
    const image = sharp(source.data, { limitInputPixels: MAX_INPUT_PIXELS });
    const metadata = await image.metadata();
    if (metadata.format !== source.format) {
      throw new InvalidUploadError("O formato do original não pôde ser confirmado.");
    }
    const { width: sourceWidth, height: sourceHeight } = metadata.autoOrient;
    const scale = Math.min(1, MAX_PREVIEW_EDGE / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));

    const watermarkText =
      (typeof input.text === "string" ? input.text.trim() : "") ||
      "Mariana Olivas Fotografias";
    const opacity = Math.min(1, Math.max(0.2, input.opacity ?? 0.3));
    const shadowOpacity = Math.min(0.45, Math.max(0.28, opacity * 0.9));
    const tileWidth = Math.min(width, Math.max(160, Math.ceil(width / 4)));
    const tileHeight = Math.min(height, Math.max(80, Math.ceil(height / 6)));
    const fontSize = Math.max(1, Math.floor(Math.min(
      tileWidth / (Math.max(1, watermarkText.length) * 0.9),
      tileHeight / 3,
      28,
    )));
    const centerX = tileWidth / 2;
    const centerY = tileHeight / 2;
    const shadowOffset = Math.max(1, Math.ceil(fontSize * 0.08));
    const label = escapeXml(watermarkText);
    const transform = `rotate(-24 ${centerX} ${centerY})`;

    const overlay = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <defs>
          <pattern id="watermark" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse">
            <text x="${centerX + shadowOffset}" y="${centerY + shadowOffset}" text-anchor="middle" dominant-baseline="central"
              transform="${transform}" fill="#000" fill-opacity="${shadowOpacity}"
              font-family="sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>
            <text x="${centerX}" y="${centerY}" text-anchor="middle" dominant-baseline="central"
              transform="${transform}" fill="#fff" fill-opacity="${opacity}"
              font-family="sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#watermark)"/>
      </svg>`,
    );

    signal.throwIfAborted();
    const preview = await image
      .autoOrient()
      .resize(width, height, { fit: "fill", withoutEnlargement: true })
      .composite([{ input: overlay, blend: "over" }])
      .jpeg({ quality: 82, mozjpeg: true })
      .timeout({ seconds: SHARP_TIMEOUT_SECONDS })
      .toBuffer();

    signal.throwIfAborted();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.outputKey,
        Body: preview,
        ContentType: "image/jpeg",
      }),
      { abortSignal: signal },
    );

    return { outputKey: input.outputKey, width, height };
  }
}

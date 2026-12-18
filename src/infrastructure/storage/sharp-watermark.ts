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

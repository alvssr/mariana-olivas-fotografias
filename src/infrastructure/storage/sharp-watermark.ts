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
import { watermarkOverlay } from "./watermark-overlay";

const MAX_INPUT_PIXELS = 64_000_000;
const MAX_PREVIEW_EDGE = 1600;
const WORK_TIMEOUT_MS = 20_000;
const SHARP_TIMEOUT_SECONDS = 8;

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

    signal.throwIfAborted();
    const pixels = await image
      .autoOrient()
      .resize(width, height, { fit: "fill", withoutEnlargement: true })
      .flatten()
      .toColourspace("srgb")
      .raw()
      .timeout({ seconds: SHARP_TIMEOUT_SECONDS })
      .toBuffer();
    const overlay = watermarkOverlay(width, height, pixels);

    signal.throwIfAborted();
    const preview = await sharp(pixels, { raw: { width, height, channels: 3 } })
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

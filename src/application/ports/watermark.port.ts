export interface WatermarkInput {
  sourceKey: string;
  outputKey: string;
}

export interface WatermarkResult {
  outputKey: string;
  width: number;
  height: number;
}

export interface WatermarkPort {
  applyWatermark(input: WatermarkInput): Promise<WatermarkResult>;
}

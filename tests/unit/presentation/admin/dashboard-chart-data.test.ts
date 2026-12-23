import { describe, expect, it } from "vitest";
import { OrderType } from "@/domain/enums/order-type";
import {
  DONUT_CIRCUMFERENCE,
  EVOLUTION_CHART,
  buildMonthlyRevenueBars,
  buildOriginSegments,
  formatMonthLabel,
} from "@/presentation/components/admin/financial/dashboard-chart-data";

describe("dashboard chart data", () => {
  it("calcula a rosca pela participação do valor bruto por origem", () => {
    const segments = buildOriginSegments([
      { origin: OrderType.PACKAGE, orders: 1, grossCents: 9000 },
      { origin: OrderType.EXTRA_PHOTOS, orders: 9, grossCents: 1000 },
    ]);

    expect(segments.map((segment) => segment.percentage)).toEqual([90, 10]);
    expect(segments[0]!.segmentLength).toBeCloseTo(
      DONUT_CIRCUMFERENCE * 0.9,
      6,
    );
    expect(segments[1]!.segmentLength).toBeCloseTo(
      DONUT_CIRCUMFERENCE * 0.1,
      6,
    );
    expect(segments[1]!.dashOffset).toBeCloseTo(-segments[0]!.segmentLength, 6);
  });

  it("zera a rosca quando não há valor bruto", () => {
    const segments = buildOriginSegments([
      { origin: OrderType.ALBUM, orders: 1, grossCents: 0 },
    ]);
    expect(segments[0]!.percentage).toBe(0);
    expect(segments[0]!.segmentLength).toBe(0);
  });

  it("calcula a altura das barras da evolução líquida relativa ao maior valor absoluto", () => {
    const { bars, maxCents, peakMagnitude } = buildMonthlyRevenueBars([
      { month: "2026-01", netCents: 1000, netFormatted: "R$ 10,00" },
      { month: "2026-02", netCents: 500, netFormatted: "R$ 5,00" },
      { month: "2026-03", netCents: 0, netFormatted: "R$ 0,00" },
      { month: "2026-04", netCents: -200, netFormatted: "-R$ 2,00" },
    ]);

    expect(maxCents).toBe(1000);
    expect(peakMagnitude).toBe(1000);
    expect(bars.map((bar) => bar.heightPercent)).toEqual([100, 50, 0, -20]);
    expect(bars.map((bar) => bar.barHeight)).toEqual([90, 45, 0, 18]);
    expect(bars.map((bar) => bar.y)).toEqual([50, 95, 140, 140]);
    expect(bars.map((bar) => bar.x)).toEqual([60, 150, 240, 330]);
    expect(bars.map((bar) => bar.label)).toEqual(["Jan", "Fev", "Mar", "Abr"]);
  });

  it("usa escala simétrica: +R$ 100 e -R$ 100 têm a mesma altura", () => {
    const { bars, peakMagnitude } = buildMonthlyRevenueBars([
      { month: "2026-05", netCents: 10000, netFormatted: "R$ 100,00" },
      { month: "2026-06", netCents: -10000, netFormatted: "-R$ 100,00" },
    ]);

    expect(peakMagnitude).toBe(10000);
    expect(bars.map((bar) => bar.heightPercent)).toEqual([100, -100]);
    expect(bars.map((bar) => bar.barHeight)).toEqual([
      EVOLUTION_CHART.height,
      EVOLUTION_CHART.height,
    ]);
    expect(bars.map((bar) => bar.y)).toEqual([
      EVOLUTION_CHART.baselineY - EVOLUTION_CHART.height,
      EVOLUTION_CHART.baselineY,
    ]);
  });

  it("desenha meses negativos abaixo da linha de base sem achatá-los em zero", () => {
    const { bars } = buildMonthlyRevenueBars([
      { month: "2026-05", netCents: -500, netFormatted: "-R$ 5,00" },
      { month: "2026-06", netCents: -1000, netFormatted: "-R$ 10,00" },
    ]);

    expect(bars.map((bar) => bar.heightPercent)).toEqual([-50, -100]);
    expect(bars.map((bar) => bar.barHeight)).toEqual([45, 90]);
    expect(bars.every((bar) => bar.y === EVOLUTION_CHART.baselineY)).toBe(true);
  });

  it("trata meses sem movimentação e rótulos consistentes", () => {
    const { bars, maxCents } = buildMonthlyRevenueBars([
      { month: "2026-05", netCents: 0, netFormatted: "R$ 0,00" },
    ]);
    expect(maxCents).toBe(0);
    expect(bars[0]!.barHeight).toBe(0);
    expect(formatMonthLabel("2026-12")).toBe("Dez");
    expect(formatMonthLabel("inválido")).toBe("inválido");
  });
});

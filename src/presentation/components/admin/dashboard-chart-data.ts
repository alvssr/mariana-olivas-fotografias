import type { FinancialDashboard } from "@/application/dtos/admin";
import type { OrderType } from "@/domain/enums/order-type";

export const ORIGIN_LABELS: Record<OrderType, string> = {
  PACKAGE: "Pacotes e ensaios",
  EXTRA_PHOTOS: "Fotos extras (upsell)",
  ALBUM: "Álbuns e produtos",
};

export const ORIGIN_COLORS: Record<OrderType, string> = {
  PACKAGE: "var(--color-finance-pine)",
  EXTRA_PHOTOS: "var(--color-finance-upsell)",
  ALBUM: "var(--color-finance-album)",
};

export const DONUT_RADIUS = 56;
export const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

export type OriginSegment = FinancialDashboard["revenueByOrigin"][number] & {
  percentage: number;
  color: string;
  segmentLength: number;
  dashOffset: number;
};

export function totalOriginCents(
  revenueByOrigin: FinancialDashboard["revenueByOrigin"],
): number {
  return revenueByOrigin.reduce((sum, item) => sum + item.grossCents, 0);
}

export function buildOriginSegments(
  revenueByOrigin: FinancialDashboard["revenueByOrigin"],
  totalCents = totalOriginCents(revenueByOrigin),
): OriginSegment[] {
  let cumulativeLength = 0;
  return revenueByOrigin.map((item) => {
    const ratio = totalCents > 0 ? item.grossCents / totalCents : 0;
    const segmentLength = ratio * DONUT_CIRCUMFERENCE;
    const dashOffset = -cumulativeLength;
    cumulativeLength += segmentLength;
    return {
      ...item,
      percentage: Math.round(ratio * 100),
      color: ORIGIN_COLORS[item.origin],
      segmentLength,
      dashOffset,
    };
  });
}

const MONTH_LABELS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

export function formatMonthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber || monthNumber < 1 || monthNumber > 12) {
    return month;
  }
  return MONTH_LABELS[monthNumber - 1]!;
}

export const EVOLUTION_CHART = {
  topY: 30,
  baselineY: 140,
  height: 90,
  labelY: 262,
  viewBoxHeight: 276,
  firstX: 60,
  groupSpacing: 90,
  barWidth: 24,
} as const;

export type MonthlyRevenueBar = FinancialDashboard["monthlyNetRevenue"][number] & {
  label: string;
  x: number;
  y: number;
  barHeight: number;
  heightPercent: number;
};

export function buildMonthlyRevenueBars(
  points: FinancialDashboard["monthlyNetRevenue"],
): { bars: MonthlyRevenueBar[]; maxCents: number; peakMagnitude: number } {
  const maxCents = points.reduce(
    (max, point) => Math.max(max, point.netCents),
    0,
  );
  const minCents = points.reduce(
    (min, point) => Math.min(min, point.netCents),
    0,
  );
  const peakMagnitude = Math.max(maxCents, Math.abs(minCents));

  const bars = points.map((point, index) => {
    const ratio = peakMagnitude > 0 ? point.netCents / peakMagnitude : 0;
    const barHeight = Math.abs(ratio) * EVOLUTION_CHART.height;
    return {
      ...point,
      label: formatMonthLabel(point.month),
      x: EVOLUTION_CHART.firstX + index * EVOLUTION_CHART.groupSpacing,
      y:
        ratio < 0
          ? EVOLUTION_CHART.baselineY
          : EVOLUTION_CHART.baselineY - barHeight,
      barHeight,
      heightPercent: Math.round(ratio * 100),
    };
  });
  return { bars, maxCents, peakMagnitude };
}

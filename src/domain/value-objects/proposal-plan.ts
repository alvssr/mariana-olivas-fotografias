import { Money } from "./money";

export const PROPOSAL_PLAN_LIMITS = {
  deadlineDays: 3650,
  durationMinutes: 1440,
  includedPhotos: 10_000,
} as const;

/** Prazos, duração e quantidade são contagens inteiras com limites próprios. */
export function isProposalPlanQuantity(value: number, field: keyof typeof PROPOSAL_PLAN_LIMITS): boolean {
  return Number.isInteger(value) && value >= 0 && value <= PROPOSAL_PLAN_LIMITS[field];
}

export type ProposalAmountIssue =
  | "negativeDiscount" | "discountWithoutItems" | "discountAboveSubtotal"
  | "inconsistentTotal" | "nonPositiveTotal" | "negativeDeposit" | "depositAboveTotal";

/** Soma os subtotais das linhas comerciais em centavos inteiros. */
export function sumProposalSubtotals(subtotals: readonly Money[]): Money {
  return subtotals.reduce((total, subtotal) => total.add(subtotal), Money.zero());
}

/** Calcula o plano em Money (ADR-0005); sem itens, conserva o total legado. */
export function evaluateProposalAmounts(
  itemSubtotals: readonly Money[],
  discount: Money,
  deposit: Money,
  statedTotal?: Money,
) {
  const issues: ProposalAmountIssue[] = [];
  const subtotal = sumProposalSubtotals(itemSubtotals);
  const hasItems = itemSubtotals.length > 0;
  if (discount.isNegative()) issues.push("negativeDiscount");
  else if (!hasItems && !discount.isZero()) issues.push("discountWithoutItems");
  else if (discount.greaterThan(subtotal)) issues.push("discountAboveSubtotal");

  const total = hasItems
    ? subtractNonNegative(subtotal, discount)
    : statedTotal ?? Money.zero();
  if (hasItems && statedTotal && !total.equals(statedTotal)) issues.push("inconsistentTotal");
  if (!total.isPositive()) issues.push("nonPositiveTotal");
  if (deposit.isNegative()) issues.push("negativeDeposit");
  if (deposit.greaterThan(total)) issues.push("depositAboveTotal");
  const remaining = subtractNonNegative(total, deposit);
  return { subtotal, total, remaining, issues };
}

function subtractNonNegative(amount: Money, deduction: Money): Money {
  if (!amount.isPositive() || !amount.greaterThan(deduction)) return Money.zero();
  return deduction.isPositive() ? amount.subtract(deduction) : amount;
}

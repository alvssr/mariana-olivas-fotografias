import { AdminIcon } from "../shell/admin-icon";
import type { FinanceBadgeStyle } from "./statement-format";

/** Exibe um rótulo financeiro legível com pictograma complementar. */
export function FinancialBadge({ label, style }: {
  label: string;
  style: FinanceBadgeStyle;
}) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-xs border px-2 py-0.5 font-label text-label-sm ${style.className}`}>
      <AdminIcon icon={style.icon} className="shrink-0" />
      {label}
    </span>
  );
}

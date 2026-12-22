/** Exibe um rótulo financeiro legível com pictograma complementar. */
export function FinancialBadge({ label, style }: {
  label: string;
  style: { className: string; icon: string };
}) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-xs border px-2 py-0.5 font-label text-label-sm ${style.className}`}>
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={style.icon} />
      </svg>
      {label}
    </span>
  );
}

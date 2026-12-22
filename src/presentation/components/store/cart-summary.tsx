import { estimateAlbum, type CartAlbum } from "@/application/use-cases/billing/estimate-cart-album";
import { Button } from "../ui/button";

interface Totals {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
}

export function sumCartTotals(groups: readonly Totals[]): Totals {
  return groups.reduce((sum, group) => ({
    subtotalCents: sum.subtotalCents + group.subtotalCents,
    discountCents: sum.discountCents + group.discountCents,
    totalCents: sum.totalCents + group.totalCents,
  }), { subtotalCents: 0, discountCents: 0, totalCents: 0 });
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const formatCartCurrency = (cents: number) => currency.format(cents / 100);

export function CartTotals({ subtotalCents, discountCents, totalCents }: Totals) {
  return (
    <dl className="rounded-sm border border-border bg-soft-highlight p-3 text-body-sm text-on-soft-highlight tabular-nums">
      <div className="flex justify-between gap-3"><dt>Subtotal</dt><dd>{formatCartCurrency(subtotalCents)}</dd></div>
      <div className="flex justify-between gap-3"><dt>Desconto</dt><dd>− {formatCartCurrency(discountCents)}</dd></div>
      <div className="mt-1 flex justify-between gap-3 border-t border-border pt-1 font-semibold">
        <dt>Total</dt><dd>{formatCartCurrency(totalCents)}</dd>
      </div>
    </dl>
  );
}

export function CartTrust({ emailAvailable }: { emailAvailable: boolean }) {
  return (
    <div className="rounded-sm border border-border bg-background p-3 text-body-sm text-on-surface-muted">
      <p className="font-semibold text-on-surface">Mariana Olivas Fotografias</p>
      <p>Pagamento via Asaas. Os arquivos sem marca d&apos;água são liberados automaticamente após a confirmação.</p>
      <p>Seu pedido fica salvo neste navegador.{emailAvailable ? " Informe seu e-mail para receber e poder reenviar o link de recuperação." : ""}</p>
    </div>
  );
}

export function CartSummary({ groups, removeAlbum }: {
  groups: readonly CartAlbum[];
  removeAlbum: (albumId: string) => void;
}) {
  const priced = groups.map((group) => ({ ...group, ...estimateAlbum(group) }));
  const totals = sumCartTotals(priced);
  return (
    <>
      <ul className="flex max-h-64 flex-col gap-3 overflow-y-auto">
        {priced.map((group) => (
          <li key={group.albumId} className="space-y-2 rounded-sm border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">{group.title}</h3>
              <Button variant="ghost" size="sm" onClick={() => removeAlbum(group.albumId)} aria-label={`Remover ${group.title}`}>Remover</Button>
            </div>
            <p className="text-body-sm text-on-surface-muted">
              {group.kind === "PRIVATE_EXTRA"
                ? `${group.photoCount} foto(s) extra(s), ${group.videoCount} vídeo(s) extra(s) · ${group.items.length - group.photoCount - group.videoCount} mídia(s) inclusa(s)`
                : `${group.photoCount} foto(s) avulsa(s)`}
            </p>
            <ul className="space-y-1 text-body-sm">{group.items.map((item) => (
              <li key={item.photoId} className="truncate">{item.fileName}</li>
            ))}</ul>
            <CartTotals {...group} />
          </li>
        ))}
      </ul>
      <CartTotals {...totals} />
    </>
  );
}

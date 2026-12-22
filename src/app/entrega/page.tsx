import type { Metadata } from "next";
import { OrderDelivery } from "@/presentation/components/store/order-delivery";

export const metadata: Metadata = {
  title: "Entrega do pedido",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Página de entrega acessada pelo comprovante opaco enviado ao comprador. */
export default function DeliveryPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-10">
      <h1 className="font-headline text-headline-md">Entrega do pedido</h1>
      <OrderDelivery />
    </main>
  );
}

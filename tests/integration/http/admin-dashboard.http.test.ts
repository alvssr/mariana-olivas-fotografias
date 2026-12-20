import { setupHttpHarness, adminHeaders } from "./http-test-helpers";
import { expect, it } from "vitest";
import { GET as dashboard } from "@/app/api/admin/dashboard/route";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Money } from "@/domain/value-objects/money";
import { aTransaction, aPaidOrder } from "../../support/in-memory";

const getHarness = setupHttpHarness();

it("exige JWT administrativo válido", async () => {
  expect((await dashboard(new Request("https://studio.test"))).status).toBe(401);
  const result = await dashboard(new Request("https://studio.test", {
    headers: await adminHeaders(),
  }));
  expect(result.status).toBe(200);
});

it("filtra extrato do dashboard e exporta CSV filtrado", async () => {
  const h = getHarness();
  h.repositories.orders.seed(
    aPaidOrder({ id: "order-package", type: OrderType.PACKAGE }),
    aPaidOrder({ id: "order-album", type: OrderType.ALBUM }),
  );
  const card = aTransaction({
    id: "tx-card",
    orderId: "order-package",
    amount: Money.fromCents(3000),
    method: PaymentMethod.CREDIT_CARD,
    externalId: "pay_card",
  });
  card.markPaid(h.now());
  const pix = aTransaction({
    id: "tx-pix",
    orderId: "order-album",
    amount: Money.fromCents(2000),
    method: PaymentMethod.PIX,
    externalId: "pay_pix",
  });
  pix.markPaid(h.now());
  h.repositories.transactions.seed(card, pix);

  const headers = await adminHeaders();
  const query = "status=PAID&method=CREDIT_CARD&origin=PACKAGE";
  const csv = await dashboard(new Request(`https://studio.test/api/admin/dashboard?format=csv&${query}`, { headers }));
  expect(csv.status).toBe(200);
  expect(csv.headers.get("content-type")).toContain("text/csv");
  const csvBody = await csv.text();
  expect(csvBody).toContain("pay_card");
  expect(csvBody).not.toContain("pay_pix");

  const json = await dashboard(new Request(`https://studio.test/api/admin/dashboard?${query}`, { headers }));
  expect(json.status).toBe(200);
  const body = await json.json();
  expect(body.statement).toHaveLength(1);
  expect(body.statement[0]).toMatchObject({
    id: "tx-card",
    orderId: "order-package",
    origin: OrderType.PACKAGE,
    method: PaymentMethod.CREDIT_CARD,
    status: TransactionStatus.PAID,
  });
});

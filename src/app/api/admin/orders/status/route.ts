import { connection } from "next/server";
import { overrideOrderStatus } from "@/presentation/http/admin-dashboard-handlers";

/** Atualiza o status de um pedido pendente por conciliação administrativa. */
export async function PATCH(request: Request) {
  await connection();
  return overrideOrderStatus(request);
}

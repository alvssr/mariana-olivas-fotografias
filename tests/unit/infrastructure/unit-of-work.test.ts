import { expect, it, vi } from "vitest";
import type { Database } from "@/infrastructure/db/database";
import { DrizzleUnitOfWork } from "@/infrastructure/db/repositories/unit-of-work";
import { idempotencyRecords } from "@/infrastructure/db/schema";

it("usa somente o executor da transação para bloquear e gravar a idempotência", async () => {
  const execute = vi.fn().mockResolvedValue({ rows: [{ acquired: true }] });
  const update = vi.fn().mockResolvedValue(undefined);
  const insert = vi.fn().mockReturnValue({ values: () => ({ onConflictDoUpdate: update }) });
  const rootInsert = vi.fn();
  const db = {
    insert: rootInsert,
    transaction: async (work: (tx: { execute: typeof execute; insert: typeof insert }) => unknown) =>
      work({ execute, insert }),
  } as unknown as Database;

  await new DrizzleUnitOfWork(db).run(async (tx) => {
    expect(await tx.idempotency.tryLock("checkout", "key")).toBe(true);
    await tx.idempotency.set("checkout", "key", { output: "saved" });
  });
  expect(execute).toHaveBeenCalledTimes(1);
  expect(insert).toHaveBeenCalledWith(idempotencyRecords);
  expect(update).toHaveBeenCalledTimes(1);
  expect(rootInsert).not.toHaveBeenCalled();
});

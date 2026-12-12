import { and, eq } from "drizzle-orm";
import type { IdempotencyStorePort } from "@/application/ports/idempotency-store.port";
import type { Database } from "../database";
import { idempotencyRecords } from "../schema";

/**
 * Persistência de idempotência em PostgreSQL. A chave primária composta
 * (scope, key) impede registros duplicados mesmo com requests concorrentes.
 */
export class DrizzleIdempotencyStore implements IdempotencyStorePort {
  constructor(private readonly db: Database) {}

  async get<T>(scope: string, key: string): Promise<T | null> {
    const [row] = await this.db
      .select({ value: idempotencyRecords.value })
      .from(idempotencyRecords)
      .where(
        and(
          eq(idempotencyRecords.scope, scope),
          eq(idempotencyRecords.key, key),
        ),
      )
      .limit(1);
    return row ? (row.value as T) : null;
  }

  async set<T>(scope: string, key: string, value: T): Promise<void> {
    await this.db
      .insert(idempotencyRecords)
      .values({ scope, key, value, createdAt: new Date() })
      .onConflictDoUpdate({
        target: [idempotencyRecords.scope, idempotencyRecords.key],
        set: { value, createdAt: new Date() },
      });
  }
}

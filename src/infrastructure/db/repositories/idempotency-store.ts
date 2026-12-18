import { and, eq, sql } from "drizzle-orm";
import type { IdempotencyStorePort } from "@/application/ports/idempotency-store.port";
import type { Database } from "../database";
import { idempotencyRecords } from "../schema";

/**
 * Persistência de idempotência em PostgreSQL. A chave primária composta
 * (scope, key) impede registros duplicados mesmo com requests concorrentes.
 */
export class DrizzleIdempotencyStore implements IdempotencyStorePort {
  constructor(private readonly db: Database) {}

  async tryLock(scope: string, key: string): Promise<boolean> {
    const identity = JSON.stringify(["checkout", scope, key]);
    const result = await this.db.execute<{ acquired: boolean }>(
      sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${identity}, 0)) AS acquired`,
    );
    return result.rows[0]?.acquired === true;
  }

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

  async remove(scope: string, key: string): Promise<void> {
    await this.db.delete(idempotencyRecords).where(
      and(eq(idempotencyRecords.scope, scope), eq(idempotencyRecords.key, key)),
    );
  }
}

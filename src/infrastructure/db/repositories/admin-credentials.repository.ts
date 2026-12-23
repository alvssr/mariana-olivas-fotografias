import { and, eq, sql } from "drizzle-orm";
import type { AdminCredentials, AdminCredentialsRepository } from "@/application/ports/admin-credentials.repository";
import type { Database } from "../database";
import { adminCredentials } from "../schema";

export const ADMIN_CREDENTIALS_ID = "studio";

export class DrizzleAdminCredentialsRepository implements AdminCredentialsRepository {
  constructor(private readonly db: Database, private readonly bootstrapHash?: string) {}

  async get(): Promise<AdminCredentials> {
    const select = () => this.db.select({
      passwordHash: adminCredentials.passwordHash,
      version: adminCredentials.version,
    }).from(adminCredentials).where(eq(adminCredentials.id, ADMIN_CREDENTIALS_ID));
    let [row] = await select();
    if (!row && this.bootstrapHash) {
      await this.db.insert(adminCredentials)
        .values({ id: ADMIN_CREDENTIALS_ID, passwordHash: this.bootstrapHash })
        .onConflictDoNothing({ target: adminCredentials.id });
      [row] = await select();
    }
    if (!row) return { passwordHash: null, version: 0 };
    return { passwordHash: row.passwordHash ?? this.bootstrapHash ?? null, version: row.version };
  }

  async rotatePassword(expectedVersion: number, passwordHash: string): Promise<boolean> {
    if (expectedVersion === 0) {
      const [row] = await this.db.insert(adminCredentials)
        .values({ id: ADMIN_CREDENTIALS_ID, passwordHash, version: 1 })
        .onConflictDoUpdate({
          target: adminCredentials.id,
          set: { passwordHash, version: 1 },
          setWhere: eq(adminCredentials.version, expectedVersion),
        })
        .returning({ version: adminCredentials.version });
      return row !== undefined;
    }
    const [row] = await this.db.update(adminCredentials)
      .set({ passwordHash, version: sql`${adminCredentials.version} + 1` })
      .where(and(eq(adminCredentials.id, ADMIN_CREDENTIALS_ID), eq(adminCredentials.version, expectedVersion)))
      .returning({ version: adminCredentials.version });
    return row !== undefined;
  }
}

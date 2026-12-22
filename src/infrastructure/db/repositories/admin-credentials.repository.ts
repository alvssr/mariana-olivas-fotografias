import { and, eq, sql } from "drizzle-orm";
import type { AdminCredentials, AdminCredentialsRepository } from "@/application/ports/admin-credentials.repository";
import type { Database } from "../database";
import { adminCredentials } from "../schema";

export const ADMIN_CREDENTIALS_ID = "studio";

export class DrizzleAdminCredentialsRepository implements AdminCredentialsRepository {
  constructor(private readonly db: Database, private readonly bootstrapHash?: string) {}

  async get(): Promise<AdminCredentials> {
    const [row] = await this.db.select({
      passwordHash: adminCredentials.passwordHash,
      version: adminCredentials.version,
    }).from(adminCredentials).where(eq(adminCredentials.id, ADMIN_CREDENTIALS_ID));
    if (!row) throw new Error("Credencial administrativa não inicializada.");
    return { passwordHash: row.passwordHash ?? this.bootstrapHash ?? null, version: row.version };
  }

  async rotatePassword(expectedVersion: number, passwordHash: string): Promise<boolean> {
    const [row] = await this.db.update(adminCredentials)
      .set({ passwordHash, version: sql`${adminCredentials.version} + 1` })
      .where(and(eq(adminCredentials.id, ADMIN_CREDENTIALS_ID), eq(adminCredentials.version, expectedVersion)))
      .returning({ version: adminCredentials.version });
    return row !== undefined;
  }
}

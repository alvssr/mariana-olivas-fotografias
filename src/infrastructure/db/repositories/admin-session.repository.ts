import { and, eq, getTableColumns, isNull } from "drizzle-orm";
import type {
  AdminSession,
  AdminSessionRepository,
} from "@/application/ports/admin-session.repository";
import type { Database } from "../database";
import { adminCredentials, adminSessions } from "../schema";
import { ADMIN_CREDENTIALS_ID } from "./admin-credentials.repository";

function adminSessionFromRow(
  row: typeof adminSessions.$inferSelect,
): AdminSession {
  return {
    id: row.id,
    subject: row.subject,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    credentialVersion: row.credentialVersion,
  };
}

export class DrizzleAdminSessionRepository implements AdminSessionRepository {
  constructor(private readonly db: Database) {}

  async create(session: AdminSession): Promise<void> {
    await this.db.insert(adminSessions).values(session);
  }

  async findById(id: string): Promise<AdminSession | null> {
    const [row] = await this.db
      .select(getTableColumns(adminSessions))
      .from(adminSessions)
      .innerJoin(adminCredentials, and(
        eq(adminCredentials.id, ADMIN_CREDENTIALS_ID),
        eq(adminSessions.credentialVersion, adminCredentials.version),
      ))
      .where(eq(adminSessions.id, id))
      .limit(1);
    return row ? adminSessionFromRow(row) : null;
  }

  async revoke(id: string, revokedAt: Date): Promise<void> {
    await this.db
      .update(adminSessions)
      .set({ revokedAt })
      .where(and(eq(adminSessions.id, id), isNull(adminSessions.revokedAt)));
  }
}

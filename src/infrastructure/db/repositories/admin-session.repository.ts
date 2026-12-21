import { and, eq, isNull } from "drizzle-orm";
import type {
  AdminSession,
  AdminSessionRepository,
} from "@/application/ports/admin-session.repository";
import type { Database } from "../database";
import { adminSessions } from "../schema";

function adminSessionFromRow(
  row: typeof adminSessions.$inferSelect,
): AdminSession {
  return {
    id: row.id,
    subject: row.subject,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
  };
}

export class DrizzleAdminSessionRepository implements AdminSessionRepository {
  constructor(private readonly db: Database) {}

  async create(session: AdminSession): Promise<void> {
    await this.db.insert(adminSessions).values(session);
  }

  async findById(id: string): Promise<AdminSession | null> {
    const [row] = await this.db
      .select()
      .from(adminSessions)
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

/**
 * Sessão administrativa revogável vinculada ao JWT pelo claim `sid`.
 * Permite invalidar o token no servidor antes de limpar o cookie (logout).
 */
export interface AdminSession {
  id: string;
  subject: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  credentialVersion?: number;
}

export interface AdminSessionRepository {
  create(session: AdminSession): Promise<void>;
  findById(id: string): Promise<AdminSession | null>;
  revoke(id: string, revokedAt: Date): Promise<void>;
}

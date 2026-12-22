/** Credencial interna do administrador único e sua versão de sessão. */
export interface AdminCredentials {
  passwordHash: string | null;
  version: number;
}

export interface AdminCredentialsRepository {
  get(): Promise<AdminCredentials>;
  rotatePassword(expectedVersion: number, passwordHash: string): Promise<boolean>;
}

/**
 * Autorização das rotas administrativas. Nega por padrão e exige credencial
 * válida de administrador (least privilege / complete mediation —
 * Saltzer & Schroeder, 1975).
 */
export interface AdminAuthorizationPort {
  isAuthorized(authorizationHeader: string | null): Promise<boolean>;
}

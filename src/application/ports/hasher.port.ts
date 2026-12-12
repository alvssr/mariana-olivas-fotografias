/**
 * Hash/verificação de segredos com algoritmo forte (Argon2id/scrypt).
 * PINs e senhas nunca trafegam nem são armazenados em texto plano
 * (LGPD; ADR-0006).
 */
export interface HasherPort {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string): Promise<boolean>;
}

/**
 * Armazém de chaves de idempotência para checkouts. O mesmo
 * `idempotencyKey` dentro de um escopo retorna o resultado já produzido,
 * impedindo cobrança/registro duplicado (Kleppmann, DDIA).
 */
export interface IdempotencyStorePort {
  tryLock(scope: string, key: string): Promise<boolean>;
  get<T>(scope: string, key: string): Promise<T | null>;
  set<T>(scope: string, key: string, value: T): Promise<void>;
  remove(scope: string, key: string): Promise<void>;
}

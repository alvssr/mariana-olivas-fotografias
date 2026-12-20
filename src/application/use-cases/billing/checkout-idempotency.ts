import {
  CheckoutPendingError,
  IdempotencyConflictError,
} from "@/application/errors/application-error";
import type {
  UnitOfWorkContext,
  UnitOfWorkPort,
} from "@/application/ports/unit-of-work.port";
import {
  CHECKOUT_RECORD_VERSION,
  type CheckoutRecord,
  type CheckoutResult,
  type StoredCheckout,
} from "./checkout-contracts";

/**
 * Encapsula o acesso ao armazém de idempotência do checkout: lock da chave,
 * reserva de recurso exclusivo e persistência do resultado final. Mantém a
 * orquestração livre dos detalhes de concorrência (Kleppmann, DDIA).
 */
export class CheckoutIdempotency<T extends CheckoutResult> {
  private readonly resourceScope: string;

  constructor(
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly scope: string,
    private readonly key: string,
    private readonly signature: string,
    private readonly resource: string | undefined,
  ) {
    this.resourceScope = `${scope}:resource`;
  }

  /** Executa o trabalho sob lock da chave, recusando concorrência com 409 transitório. */
  runLocked<R>(work: (tx: UnitOfWorkContext) => Promise<R>): Promise<R> {
    return this.unitOfWork.run(async (tx) => {
      if (!(await tx.idempotency.tryLock(this.scope, this.key))) {
        throw new CheckoutPendingError();
      }
      return work(tx);
    });
  }

  /** Lê o registro de idempotência da chave dentro da transação corrente. */
  read(tx: UnitOfWorkContext): Promise<StoredCheckout<T> | null> {
    return tx.idempotency.get<StoredCheckout<T>>(this.scope, this.key);
  }

  /** Grava o registro versionado da chave dentro da transação corrente. */
  save(tx: UnitOfWorkContext, record: CheckoutRecord<T>): Promise<void> {
    return tx.idempotency.set(this.scope, this.key, record);
  }

  /** Persiste o resultado final; reenvios futuros retornam o mesmo output. */
  async finish(tx: UnitOfWorkContext, output: T): Promise<T> {
    await this.save(tx, {
      checkoutVersion: CHECKOUT_RECORD_VERSION,
      state: "finished",
      fingerprint: this.signature,
      output,
    });
    return output;
  }

  /**
   * Reserva o recurso exclusivo (ex.: comprovante de download ou proposta).
   * Dono com checkout concluído gera conflito definitivo; operação em curso
   * gera 409 transitório para retentativa.
   */
  async claimResource(tx: UnitOfWorkContext): Promise<void> {
    if (!this.resource) return;
    if (!(await tx.idempotency.tryLock(this.resourceScope, this.resource))) {
      throw new CheckoutPendingError();
    }
    const owner = await tx.idempotency.get<{ key: string }>(
      this.resourceScope,
      this.resource,
    );
    if (owner) {
      const operation = await tx.idempotency.get<CheckoutRecord<T>>(
        this.scope,
        owner.key,
      );
      if (operation?.state === "finished") throw new IdempotencyConflictError();
      throw new CheckoutPendingError();
    }
    await tx.idempotency.set(this.resourceScope, this.resource, { key: this.key });
  }

  /** Remove a reserva do recurso exclusivo para permitir nova tentativa. */
  async removeResource(tx: UnitOfWorkContext): Promise<void> {
    if (this.resource) {
      await tx.idempotency.remove(this.resourceScope, this.resource);
    }
  }
}

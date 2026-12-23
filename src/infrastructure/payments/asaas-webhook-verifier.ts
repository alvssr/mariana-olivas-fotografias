import { createHash, timingSafeEqual } from "node:crypto";
import type { WebhookVerifierPort } from "@/application/ports/webhook-verifier.port";

const ACCESS_TOKEN_HEADER = "asaas-access-token";

/**
 * Asaas autentica webhooks pelo header `asaas-access-token`. A comparação é
 * feita em tempo constante para evitar timing attacks (OWASP ASVS).
 */
export class AsaasWebhookVerifier implements WebhookVerifierPort {
  private readonly secret: Buffer;

  constructor(secret: string) {
    this.secret = createHash("sha256").update(secret, "utf8").digest();
  }

  async verify(input: {
    headers: Record<string, string>;
  }): Promise<boolean> {
    const received = input.headers[ACCESS_TOKEN_HEADER];
    if (!received) {
      return false;
    }
    const receivedDigest = createHash("sha256").update(received, "utf8").digest();
    return timingSafeEqual(receivedDigest, this.secret);
  }
}

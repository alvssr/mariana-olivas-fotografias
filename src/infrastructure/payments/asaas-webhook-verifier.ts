import { timingSafeEqual } from "node:crypto";
import type { WebhookVerifierPort } from "@/application/ports/webhook-verifier.port";

const ACCESS_TOKEN_HEADER = "asaas-access-token";

/**
 * Asaas autentica webhooks pelo header `asaas-access-token`. A comparação é
 * feita em tempo constante para evitar timing attacks (OWASP ASVS).
 */
export class AsaasWebhookVerifier implements WebhookVerifierPort {
  private readonly secret: Buffer;

  constructor(secret: string) {
    this.secret = Buffer.from(secret, "utf8");
  }

  async verify(input: {
    rawBody: string;
    headers: Record<string, string>;
  }): Promise<boolean> {
    void input.rawBody;
    const received = input.headers[ACCESS_TOKEN_HEADER];
    if (!received) {
      return false;
    }
    const receivedBuffer = Buffer.from(received, "utf8");
    return (
      receivedBuffer.length === this.secret.length &&
      timingSafeEqual(receivedBuffer, this.secret)
    );
  }
}

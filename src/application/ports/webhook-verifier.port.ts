export interface WebhookVerificationInput {
  headers: Record<string, string>;
}

/**
 * Verificação de autenticidade de webhooks. O token do header é validado antes
 * de consumir o corpo (OWASP ASVS — autenticação de webhook).
 */
export interface WebhookVerifierPort {
  verify(input: WebhookVerificationInput): Promise<boolean>;
}

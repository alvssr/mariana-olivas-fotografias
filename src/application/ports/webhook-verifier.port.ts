export interface WebhookVerificationInput {
  rawBody: string;
  headers: Record<string, string>;
}

/**
 * Verificação de autenticidade de webhooks. O corpo é validado contra a
 * assinatura/segredo do provedor antes de qualquer efeito colateral
 * (OWASP ASVS — autenticação de webhook).
 */
export interface WebhookVerifierPort {
  verify(input: WebhookVerificationInput): Promise<boolean>;
}

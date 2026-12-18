/**
 * Erro base do domínio. Nenhuma dependência externa (ver ADR-0001).
 * `code` permite que adaptadores de infraestrutura mapeiem o erro sem
 * acoplar-se à mensagem textual (Fail-Fast / Parse, don't validate).
 */
export class DomainError extends Error {
  readonly code: string;

  constructor(message: string, code = "DOMAIN_ERROR") {
    super(message);
    this.name = new.target.name;
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, code = "VALIDATION_ERROR") {
    super(message, code);
  }
}

export class InvalidMoneyError extends ValidationError {
  constructor(message = "Valor monetário inválido: use inteiros em centavos.") {
    super(message, "INVALID_MONEY");
  }
}

export class InvalidEmailError extends ValidationError {
  constructor(message = "E-mail inválido.") {
    super(message, "INVALID_EMAIL");
  }
}

export class InvalidPhoneError extends ValidationError {
  constructor(message = "Telefone inválido.") {
    super(message, "INVALID_PHONE");
  }
}

export class InvalidGalleryPinError extends ValidationError {
  constructor(message = "PIN de galeria inválido.") {
    super(message, "INVALID_GALLERY_PIN");
  }
}

/**
 * Máquina de estados determinística: rejeita qualquer transição não
 * declarada na tabela de transições da entidade (Martin, Clean Architecture).
 */
export class InvalidStateTransitionError extends DomainError {
  constructor(entity: string, from: string, to: string) {
    super(
      `Transição de estado inválida em ${entity}: ${from} -> ${to}.`,
      "INVALID_STATE_TRANSITION",
    );
  }
}

export class BusinessRuleError extends DomainError {
  constructor(message: string, code = "BUSINESS_RULE_VIOLATION") {
    super(message, code);
  }
}

export class PricingError extends BusinessRuleError {
  constructor(message: string) {
    super(message, "PRICING_ERROR");
  }
}

/**
 * Negativa de acesso por padrão (least privilege / complete mediation —
 * Saltzer & Schroeder, 1975; OWASP API1 — IDOR).
 */
export class AccessDeniedError extends DomainError {
  constructor(message = "Acesso ao recurso negado.") {
    super(message, "ACCESS_DENIED");
  }
}

export class GalleryExpiredError extends AccessDeniedError {
  constructor() {
    super("Galeria expirada.");
  }
}

export class ProposalExpiredError extends BusinessRuleError {
  constructor(message = "A proposta está expirada.") {
    super(message, "PROPOSAL_EXPIRED");
  }
}

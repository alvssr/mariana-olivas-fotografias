import { describe, expect, it } from "vitest";
import {
  AccessDeniedError,
  BusinessRuleError,
  DomainError,
  InvalidEmailError,
  InvalidGalleryPinError,
  InvalidMoneyError,
  InvalidPhoneError,
  InvalidStateTransitionError,
  PricingError,
  ProposalExpiredError,
  ValidationError,
} from "@/domain/errors/domain-error";

describe("DomainError e exceções tipadas", () => {
  it("preserva mensagem, nome e código", () => {
    const error = new DomainError("falha", "CUSTOM");
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("falha");
    expect(error.name).toBe("DomainError");
    expect(error.code).toBe("CUSTOM");
  });

  it("cada subclasse herda de DomainError com código próprio", () => {
    const cases: Array<[DomainError, string]> = [
      [new ValidationError("x"), "VALIDATION_ERROR"],
      [new InvalidMoneyError(), "INVALID_MONEY"],
      [new InvalidEmailError(), "INVALID_EMAIL"],
      [new InvalidPhoneError(), "INVALID_PHONE"],
      [new InvalidGalleryPinError(), "INVALID_GALLERY_PIN"],
      [new PricingError("x"), "PRICING_ERROR"],
      [new ProposalExpiredError(), "PROPOSAL_EXPIRED"],
      [new AccessDeniedError(), "ACCESS_DENIED"],
      [new BusinessRuleError("x"), "BUSINESS_RULE_VIOLATION"],
      [
        new InvalidStateTransitionError("Proposal", "DRAFT", "ACCEPTED"),
        "INVALID_STATE_TRANSITION",
      ],
    ];

    for (const [error, code] of cases) {
      expect(error).toBeInstanceOf(DomainError);
      expect(error.code).toBe(code);
      expect(error.name).toBe(error.constructor.name);
    }
  });

  it("mantém instanceof após captura", () => {
    try {
      throw new AccessDeniedError();
    } catch (error) {
      expect(error).toBeInstanceOf(AccessDeniedError);
      expect(error).toBeInstanceOf(DomainError);
    }
  });
});

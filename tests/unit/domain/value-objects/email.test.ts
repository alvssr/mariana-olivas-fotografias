import { describe, expect, it } from "vitest";
import { InvalidEmailError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";

describe("Email", () => {
  it("normaliza espaços e maiúsculas", () => {
    const email = Email.create("  Mariana@Studio.COM.br  ");
    expect(email.value).toBe("mariana@studio.com.br");
    expect(email.toString()).toBe("mariana@studio.com.br");
  });

  it("compara por valor normalizado", () => {
    expect(Email.create("A@B.com").equals(Email.create("a@b.com"))).toBe(true);
  });

  it("rejeita vazio", () => {
    expect(() => Email.create("   ")).toThrow(InvalidEmailError);
  });

  it("rejeita formato sem arroba ou domínio", () => {
    expect(() => Email.create("sem-arroba.com")).toThrow(InvalidEmailError);
    expect(() => Email.create("a@b")).toThrow(InvalidEmailError);
    expect(() => Email.create("@b.com")).toThrow(InvalidEmailError);
  });

  it("rejeita pontos consecutivos", () => {
    expect(() => Email.create("a..b@c.com")).toThrow(InvalidEmailError);
  });

  it("rejeita domínio começando com ponto", () => {
    expect(() => Email.create("a@.com")).toThrow(InvalidEmailError);
  });

  it("rejeita e-mail acima de 254 caracteres", () => {
    const long = `${"a".repeat(250)}@b.com`;
    expect(() => Email.create(long)).toThrow(InvalidEmailError);
  });
});

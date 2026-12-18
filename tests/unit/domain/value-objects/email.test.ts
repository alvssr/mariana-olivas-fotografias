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

  it("rejeita ponto no início ou no fim da parte local", () => {
    expect(() => Email.create(".ana@example.com")).toThrow(InvalidEmailError);
    expect(() => Email.create("ana.@example.com")).toThrow(InvalidEmailError);
  });

  it("reconstrói e-mail legado sem reaplicar validação de entrada", () => {
    const legacy = Email.reconstitute("  .Ana@Example.COM ");
    expect(legacy.value).toBe(".ana@example.com");
  });

  it("rejeita domínio começando com ponto", () => {
    expect(() => Email.create("a@.com")).toThrow(InvalidEmailError);
  });

  it("rejeita rótulos de domínio iniciados ou terminados por hífen", () => {
    expect(() => Email.create("ana@-studio.com")).toThrow(InvalidEmailError);
    expect(() => Email.create("ana@studio-.com")).toThrow(InvalidEmailError);
    expect(() => Email.create("ana@studio.-com")).toThrow(InvalidEmailError);
  });

  it("aceita hífen interno em rótulo de domínio", () => {
    expect(Email.create("ana@my-studio.com.br").value).toBe(
      "ana@my-studio.com.br",
    );
  });

  it("rejeita rótulo de domínio com mais de 63 caracteres", () => {
    expect(() =>
      Email.create(`ana@${"a".repeat(64)}.com`),
    ).toThrow(InvalidEmailError);
    expect(() =>
      Email.create(`ana@${"a".repeat(63)}.com`),
    ).not.toThrow();
  });

  it("rejeita e-mail acima de 254 caracteres", () => {
    const long = `${"a".repeat(250)}@b.com`;
    expect(() => Email.create(long)).toThrow(InvalidEmailError);
  });
});

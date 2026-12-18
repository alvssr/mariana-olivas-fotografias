import { describe, expect, it } from "vitest";
import { InvalidPhoneError } from "@/domain/errors/domain-error";
import { Phone, formatPhoneBr, normalizePhoneDigits } from "@/domain/value-objects/phone";

describe("Phone", () => {
  it("normaliza celular com máscara", () => {
    const phone = Phone.create("(11) 91234-5678");
    expect(phone.value).toBe("11912345678");
    expect(phone.areaCode).toBe("11");
    expect(phone.nationalNumber).toBe("912345678");
  });

  it("remove código do país +55", () => {
    const phone = Phone.create("+55 11 91234-5678");
    expect(phone.value).toBe("11912345678");
    expect(phone.toE164()).toBe("+5511912345678");
  });

  it("aceita fixo com 10 dígitos", () => {
    const phone = Phone.create("(11) 3456-7890");
    expect(phone.value).toBe("1134567890");
    expect(phone.format()).toBe("(11) 3456-7890");
  });

  it("formata celular em 5-4", () => {
    expect(Phone.create("11912345678").format()).toBe("(11) 91234-5678");
  });

  it("rejeita quantidade incorreta de dígitos", () => {
    expect(() => Phone.create("119123456")).toThrow(InvalidPhoneError);
    expect(() => Phone.create("119123456789")).toThrow(InvalidPhoneError);
  });

  it("rejeita DDD começando com zero", () => {
    expect(() => Phone.create("01912345678")).toThrow(InvalidPhoneError);
  });

  it("rejeita celular de 11 dígitos que não inicia com 9", () => {
    expect(() => Phone.create("11812345678")).toThrow(InvalidPhoneError);
  });

  it("rejeita fixo começando com zero", () => {
    expect(() => Phone.create("1104567890")).toThrow(InvalidPhoneError);
  });

  it("compara dígitos", () => {
    expect(Phone.create("11912345678").equals(Phone.create("+55 11 91234-5678"))).toBe(
      true,
    );
  });
});

it("formata números parciais, fixos e celulares colados", () => {
  expect(normalizePhoneDigits("a(11) 98765-4321 ext 23")).toBe("11987654321");
  expect(formatPhoneBr("1198")).toBe("(11) 98");
  expect(formatPhoneBr("1134567890")).toBe("(11) 3456-7890");
  expect(formatPhoneBr("11987654321")).toBe("(11) 98765-4321");
  expect(() => Phone.create("119876543211")).toThrow();
});

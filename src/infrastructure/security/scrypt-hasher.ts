import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import type { HasherPort } from "@/application/ports/hasher.port";

const ALGORITHM = "scrypt";
const COST = 16384;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const MAX_MEMORY = 64 * 1024 * 1024;

function deriveKey(plain: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      plain,
      salt,
      KEY_LENGTH,
      { N: COST, r: BLOCK_SIZE, p: PARALLELIZATION, maxmem: MAX_MEMORY },
      (error, derived) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derived as Buffer);
      },
    );
  });
}

/**
 * Hash de segredos (PIN/senha) com scrypt e salt aleatório por registro.
 * O formato versionado permite migração futura sem invalidar hashes
 * existentes (OWASP Password Storage Cheat Sheet; ADR-0006).
 */
export class ScryptHasher implements HasherPort {
  async hash(plain: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const derived = await deriveKey(plain, salt);
    return [
      ALGORITHM,
      COST,
      BLOCK_SIZE,
      PARALLELIZATION,
      salt.toString("base64"),
      derived.toString("base64"),
    ].join("$");
  }

  async verify(plain: string, hash: string): Promise<boolean> {
    const parts = hash.split("$");
    if (parts.length !== 6 || parts[0] !== ALGORITHM) {
      return false;
    }
    const [, , , , saltPart, hashPart] = parts;
    if (!saltPart || !hashPart) {
      return false;
    }
    try {
      const salt = Buffer.from(saltPart, "base64");
      const expected = Buffer.from(hashPart, "base64");
      const derived = await deriveKey(plain, salt);
      return (
        expected.length === derived.length &&
        timingSafeEqual(expected, derived)
      );
    } catch {
      return false;
    }
  }
}

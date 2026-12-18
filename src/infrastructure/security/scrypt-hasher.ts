import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import type { HasherPort } from "@/application/ports/hasher.port";

const ALGORITHM = "scrypt";
const COST = 16384;
export const ADMIN_PASSWORD_COST = 131072;
export const ADMIN_PASSWORD_HASH_PATTERN =
  /^scrypt\$131072\$8\$1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{86}==$/;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
function deriveKey(plain: string, salt: Buffer, cost: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      plain,
      salt,
      KEY_LENGTH,
      {
        N: cost,
        r: BLOCK_SIZE,
        p: PARALLELIZATION,
        maxmem: 256 * 1024 * 1024,
      },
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
  constructor(private readonly cost = COST) {}

  async hash(plain: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const derived = await deriveKey(plain, salt, this.cost);
    return [
      ALGORITHM,
      this.cost,
      BLOCK_SIZE,
      PARALLELIZATION,
      salt.toString("base64"),
      derived.toString("base64"),
    ].join("$");
  }

  async verify(plain: string, hash: string): Promise<boolean> {
    const [algorithm, cost, blockSize, parallelization, saltPart, hashPart, extra] = hash.split("$");
    if (
      algorithm !== ALGORITHM ||
      cost !== String(this.cost) ||
      blockSize !== String(BLOCK_SIZE) ||
      parallelization !== String(PARALLELIZATION) ||
      !saltPart || !hashPart || extra !== undefined
    ) {
      return false;
    }
    try {
      const salt = Buffer.from(saltPart, "base64");
      const expected = Buffer.from(hashPart, "base64");
      if (salt.length !== SALT_BYTES || expected.length !== KEY_LENGTH) {
        return false;
      }
      const derived = await deriveKey(plain, salt, this.cost);
      return timingSafeEqual(expected, derived);
    } catch {
      return false;
    }
  }
}

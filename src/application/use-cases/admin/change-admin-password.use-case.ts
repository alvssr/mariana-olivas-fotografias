import { changeAdminPasswordInputSchema } from "@/application/dtos/admin-profile";
import { RateLimitExceededError } from "@/application/errors/application-error";
import type { AdminCredentialsRepository } from "@/application/ports/admin-credentials.repository";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";
import { AccessDeniedError, BusinessRuleError } from "@/domain/errors/domain-error";

/** Troca a senha após reautenticação e invalida as sessões da versão anterior. */
export class ChangeAdminPasswordUseCase {
  constructor(private readonly deps: {
    adminCredentials: AdminCredentialsRepository;
    adminPasswordHasher: HasherPort;
    rateLimiter: RateLimiterPort;
  }) {}

  async execute(rawInput: unknown): Promise<void> {
    const { currentPassword, newPassword } = changeAdminPasswordInputSchema.parse(rawInput);
    const limit = await this.deps.rateLimiter.consume({
      key: "admin-change-password",
      limit: 5,
      windowSeconds: 300,
    });
    if (!limit.allowed) throw new RateLimitExceededError(limit.retryAfterSeconds);

    const { passwordHash, version } = await this.deps.adminCredentials.get();
    if (!passwordHash || !(await this.deps.adminPasswordHasher.verify(currentPassword, passwordHash))) {
      throw new AccessDeniedError("Senha atual incorreta.");
    }
    const newHash = await this.deps.adminPasswordHasher.hash(newPassword);
    if (!(await this.deps.adminCredentials.rotatePassword(version, newHash))) {
      throw new BusinessRuleError("A senha foi alterada em outra sessão. Entre novamente.");
    }
  }
}

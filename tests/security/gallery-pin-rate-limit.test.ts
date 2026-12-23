import { describe, expect, it, vi } from "vitest";
import { AccessDeniedError } from "@/domain/errors/domain-error";
import { RateLimitExceededError } from "@/application/errors/application-error";
import { UnlockGalleryByPinUseCase } from "@/application/use-cases/galleries/unlock-gallery-by-pin.use-case";
import { aDeliveredGallery, createHarness } from "../support/in-memory";

function setup() {
  const harness = createHarness();
  harness.repositories.galleries.seedGallery(aDeliveredGallery());
  const useCase = new UnlockGalleryByPinUseCase({
    galleries: harness.repositories.galleries,
    hasher: harness.hasher,
    rateLimiter: harness.rateLimiter,
    logger: harness.logger,
    now: harness.now,
  });
  return { harness, useCase };
}

describe("Segurança — rate limiting / força bruta no PIN", () => {
  it("reuses a verified PIN only within the grant window", async () => {
    const { harness, useCase } = setup();
    const verify = vi.spyOn(harness.hasher, "verify");
    const input = { galleryId: "gallery-1", pin: "123456", clientKey: "198.51.100.10" };
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await expect(useCase.execute(input)).resolves.toMatchObject({ unlocked: true });
    }
    expect(verify).toHaveBeenCalledTimes(1);
    await expect(useCase.execute({ ...input, pin: "999999" })).rejects.toBeInstanceOf(AccessDeniedError);
    harness.clock.date = new Date(harness.now().getTime() + 300_000);
    await expect(useCase.execute(input)).resolves.toMatchObject({ unlocked: true });
    expect(verify).toHaveBeenCalledTimes(3);
  });

  it("bloqueia após 5 tentativas erradas, mesmo com PIN correto", async () => {
    const { useCase } = setup();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        useCase.execute({
          galleryId: "gallery-1",
          pin: "999999",
          clientKey: "198.51.100.10",
        }),
      ).rejects.toBeInstanceOf(AccessDeniedError);
    }

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        pin: "123456",
        clientKey: "198.51.100.10",
      }),
    ).rejects.toBeInstanceOf(RateLimitExceededError);
  });

  it("libera nova tentativa após a janela de tempo", async () => {
    const { harness, useCase } = setup();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        useCase.execute({
          galleryId: "gallery-1",
          pin: "999999",
          clientKey: "198.51.100.10",
        }),
      ).rejects.toBeInstanceOf(AccessDeniedError);
    }

    harness.clock.date = new Date(
      harness.clock.date.getTime() + 301 * 1000,
    );

    const output = await useCase.execute({
      galleryId: "gallery-1",
      pin: "123456",
      clientKey: "198.51.100.10",
    });
    expect(output.unlocked).toBe(true);
  });

  it("não registra o PIN em logs", async () => {
    const { harness, useCase } = setup();
    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        pin: "999999",
        clientKey: "198.51.100.10",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);

    const serialized = JSON.stringify(harness.logger.entries);
    expect(serialized).not.toContain("999999");
  });
});

import { ExpireGalleriesUseCase } from "../src/application/use-cases/admin/expire-galleries.use-case";
import { getContainer } from "../src/infrastructure/composition/container";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some((arg) => arg !== "--apply" && arg !== "--dry-run")) {
    console.error("Uso: npm run albums:cleanup -- [--dry-run | --apply]");
    process.exitCode = 1;
    return;
  }
  const result = await new ExpireGalleriesUseCase(getContainer()).execute(args[0] !== "--apply");
  console.log(JSON.stringify(result));
  if (result.failures) process.exitCode = 1;
}

void main().catch(() => {
  console.error("Não foi possível executar a limpeza de álbuns.");
  process.exitCode = 1;
});

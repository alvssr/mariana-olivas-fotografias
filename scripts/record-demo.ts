import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { chromium } from "playwright";

/** Records a walkthrough of the local app in a fresh Chromium context. */
async function recordDemo(): Promise<void> {
  const browser = await chromium.launch({ headless: false });
  try {
    const viewport = { width: 1280, height: 720 };
    const context = await browser.newContext({
      viewport,
      recordVideo: { dir: "tmp/demo", size: viewport },
    });
    const page = await context.newPage();
    const response = await page.goto("http://localhost:3000");
    assert.ok(response?.ok(), "A aplicação local não respondeu com sucesso.");

    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    try {
      await terminal.question("Navegue no Chromium. Pressione Enter aqui para salvar a demo. ");
    } finally {
      terminal.close();
    }

    const video = page.video();
    await context.close();
    assert.ok(video, "A gravação não foi criada.");
    const videoPath = await video.path();
    assert.ok((await stat(videoPath)).size > 0, "O vídeo está vazio.");
    console.log(`Demo gravada: ${videoPath}`);
  } finally {
    await browser.close();
  }
}

recordDemo().catch((error: unknown) => {
  console.error("Falha na gravação da demo:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

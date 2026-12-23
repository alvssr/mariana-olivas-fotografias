import { describe, expect, it } from "vitest";
import { GalleryType } from "@/domain/enums/gallery-type";
import {
  acceptedUploadMimeTypes,
  classifyUploadFiles,
  queueHasVideo,
} from "@/presentation/components/admin/gallery/gallery-media";

function makeFile(name: string, type: string, size = 1024): File {
  const file = new File([new Uint8Array(Math.min(size, 16))], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("gallery-media", () => {
  it("inclui MIME e extensões de vídeo no accept apenas para álbuns privados", () => {
    expect(acceptedUploadMimeTypes(GalleryType.PRIVATE)).toContain(
      "video/mp4",
    );
    expect(acceptedUploadMimeTypes(GalleryType.PRIVATE)).toContain(".mov");
    expect(acceptedUploadMimeTypes(GalleryType.PUBLIC_EVENT)).not.toContain(
      "video/mp4",
    );
    expect(acceptedUploadMimeTypes(GalleryType.PUBLIC_EVENT)).not.toContain(".mov");
  });

  it("preserva os formatos aceitos quando o navegador omite o MIME e rejeita divergências", () => {
    const files = [
      makeFile("foto.JPEG", ""),
      makeFile("foto.webp", "image/webp"),
      makeFile("clipe.MOV", ""),
      makeFile("clipe.webm", "video/webm"),
      makeFile("divergente.png", "image/jpeg"),
    ];
    const { accepted, rejected } = classifyUploadFiles(files, GalleryType.PRIVATE);

    expect(accepted.map(({ name, type }) => [name, type])).toEqual([
      ["foto.JPEG", "image/jpeg"],
      ["foto.webp", "image/webp"],
      ["clipe.MOV", "video/quicktime"],
      ["clipe.webm", "video/webm"],
    ]);
    expect(rejected).toEqual(["divergente.png (formato não suportado)"]);
  });

  it("classifica arquivos aceitos e rejeitados com as mensagens da UI", () => {
    const photo = makeFile("foto.jpg", "image/jpeg");
    const video = makeFile("clipe.mp4", "video/mp4");
    const text = makeFile("texto.txt", "text/plain");
    const empty = makeFile("vazio.jpg", "image/jpeg", 0);
    const oversized = makeFile("enorme.jpg", "image/jpeg", 50 * 1024 * 1024 + 1);

    const publicResult = classifyUploadFiles(
      [photo, video, text, empty, oversized],
      GalleryType.PUBLIC_EVENT,
    );
    expect(publicResult.accepted).toEqual([photo]);
    expect(publicResult.rejected).toEqual([
      "clipe.mp4 (formato não suportado)",
      "texto.txt (formato não suportado)",
      "vazio.jpg (acima de 50 MB)",
      "enorme.jpg (acima de 50 MB)",
    ]);

    const privateResult = classifyUploadFiles(
      [photo, video],
      GalleryType.PRIVATE,
    );
    expect(privateResult.accepted).toEqual([photo, video]);
    expect(privateResult.rejected).toEqual([]);
  });

  it("detecta vídeo na fila para bloquear salvamento público", () => {
    const photo = makeFile("foto.webp", "image/webp");
    const video = makeFile("clipe.mov", "video/quicktime");
    expect(queueHasVideo([{ file: photo }])).toBe(false);
    expect(queueHasVideo([{ file: photo }, { file: video }])).toBe(true);
  });
});

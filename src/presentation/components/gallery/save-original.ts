/** Recebe o original em memória, sem cache HTTP. */
export async function fetchOriginal(url: string, signal?: AbortSignal): Promise<Blob> {
  const file = await fetch(url, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal });
  if (!file.ok) throw new Error("Falha ao baixar o original.");
  const content = await file.blob();
  signal?.throwIfAborted();
  return content;
}

/** Inicia um download e libera a URL de memória após o clique. */
export async function saveOriginal(url: string, fileName: string, signal?: AbortSignal): Promise<void> {
  const objectUrl = URL.createObjectURL(await fetchOriginal(url, signal));
  try {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = fileName;
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export function normalizeEventName(name: string): string {
  return name.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function searchAlbumsByEventName<T extends { title: string }>(
  albums: readonly T[],
  query: string,
): readonly T[] {
  const search = normalizeEventName(query);
  return albums.filter((album) => normalizeEventName(album.title).includes(search));
}

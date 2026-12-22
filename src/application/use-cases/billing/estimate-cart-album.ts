import { priceAlbum, type AlbumPricingInput } from "@/domain/services/album-pricing";
import type { GalleryMediaType } from "@/domain/enums/gallery-media-type";

export type CartAlbum = Omit<AlbumPricingInput, "photoCount" | "videoCount"> & {
  albumId: string;
  title: string;
  items: { photoId: string; fileName: string; mediaType: `${GalleryMediaType}` }[];
} & (
  | { kind: "PUBLIC_ALBUM" }
  | { kind: "PRIVATE_EXTRA"; pin: string; remainingPhotos: number; remainingVideos: number }
);

/** Estima a cobrança com a cota e os preços enviados pelo servidor. O checkout revalida os dados. */
export function estimateAlbum(group: CartAlbum) {
  const videos = group.items.filter(({ mediaType }) => mediaType === "VIDEO").length;
  const remainingPhotos = group.kind === "PRIVATE_EXTRA" ? group.remainingPhotos : 0;
  const remainingVideos = group.kind === "PRIVATE_EXTRA" ? group.remainingVideos : 0;
  const photoCount = Math.max(0, group.items.length - videos - remainingPhotos);
  const videoCount = Math.max(0, videos - remainingVideos);
  return { photoCount, videoCount, ...priceAlbum({ ...group, photoCount, videoCount }) };
}

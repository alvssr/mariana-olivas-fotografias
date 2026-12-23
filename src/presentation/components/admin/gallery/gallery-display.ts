import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import type { BadgeTone } from "../../ui/badge";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const KILOBYTE = 1024;
const MEGABYTE = 1024 * 1024;

const TYPE_LABELS: Record<string, string> = {
  [GalleryType.PRIVATE]: "Privada",
  [GalleryType.PUBLIC_EVENT]: "Evento público",
};

const STATUS_LABELS: Record<string, string> = {
  [GalleryStatus.DRAFT]: "Rascunho",
  [GalleryStatus.PROCESSING]: "Processando",
  [GalleryStatus.READY]: "Publicado",
  [GalleryStatus.DELIVERED]: "Publicado",
  [GalleryStatus.ARCHIVED]: "Arquivada",
  [GalleryStatus.EXPIRED]: "Expirada",
};

const STATUS_TONES: Record<string, BadgeTone> = {
  [GalleryStatus.DRAFT]: "muted",
  [GalleryStatus.PROCESSING]: "soft",
  [GalleryStatus.READY]: "primary",
  [GalleryStatus.DELIVERED]: "primary",
  [GalleryStatus.ARCHIVED]: "muted",
  [GalleryStatus.EXPIRED]: "error",
};

/** Formata centavos como moeda brasileira para resumos e preços. */
export function formatPrice(cents: number): string {
  return brl.format(cents / 100);
}

/** Formata o tamanho do arquivo em KB ou MB para a fila de upload. */
export function formatBytes(bytes: number): string {
  if (bytes < MEGABYTE) {
    return `${Math.max(1, Math.round(bytes / KILOBYTE))} KB`;
  }
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}

/** Rótulo legível do tipo do álbum, com fallback para valores inesperados. */
export function galleryTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type;
}

/** Rótulo e tom do selo de status, unificando READY/DELIVERED como Publicado. */
export function galleryStatusBadge(status: string): {
  label: string;
  tone: BadgeTone;
} {
  if (status === GalleryStatus.READY || status === GalleryStatus.DELIVERED) {
    return { label: "Publicado", tone: "primary" };
  }
  if (status === GalleryStatus.DRAFT) {
    return { label: "Rascunho", tone: "muted" };
  }
  return {
    label: STATUS_LABELS[status] ?? status,
    tone: STATUS_TONES[status] ?? "soft",
  };
}

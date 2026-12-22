"use client";

import { GalleryType } from "@/domain/enums/gallery-type";
import { Input } from "../ui/input";
import {
  DEFAULT_GALLERY_WATERMARK,
  sanitizePinInput,
  type GalleryFormState,
} from "./gallery-manager-helpers";

export interface GalleryFormFieldsProps {
  values: GalleryFormState;
  onChange: (next: GalleryFormState) => void;
  pinRequired: boolean;
}

/** Campos de configuração do álbum privado ou evento público (regras e preços). */
export function GalleryFormFields({
  values,
  onChange,
  pinRequired,
}: GalleryFormFieldsProps) {
  return (
    <>
      <Input
        label="Título do álbum"
        name="gallery-title"
        value={values.title}
        onChange={(event) =>
          onChange({ ...values, title: event.target.value })
        }
        placeholder="Casamento Ana e João"
        required
      />

      <Input
        label="Expiração do álbum (opcional)"
        name="gallery-expires-at"
        type="datetime-local"
        value={values.expiresAt}
        onChange={(event) => onChange({ ...values, expiresAt: event.target.value })}
        hint="Horário deste dispositivo. A vitrine e novas compras são bloqueadas a partir deste horário."
      />

      <label className="flex flex-col gap-1.5">
        <span className="font-sans text-label-md text-on-surface">
          Tipo do álbum
        </span>
        <select
          value={values.type}
          onChange={(event) =>
            onChange({
              ...values,
              type: event.target.value as GalleryType,
            })
          }
          className="min-h-11 w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value={GalleryType.PRIVATE}>
            Privada (acesso por PIN)
          </option>
          <option value={GalleryType.PUBLIC_EVENT}>
            Evento público (loja)
          </option>
        </select>
      </label>

      {values.type === GalleryType.PUBLIC_EVENT && (
        <>
          <Input
            label="Quantidade mínima para desconto"
            type="number"
            required
            min={0}
            max={10000}
            value={values.discountMinQuantity}
            onChange={(event) =>
              onChange({
                ...values,
                discountMinQuantity: event.target.value,
              })
            }
          />
          <Input
            required
            label="Desconto por quantidade (%)"
            type="number"
            min={0}
            max={99}
            step={1}
            value={values.discountPercent}
            onChange={(event) =>
              onChange({ ...values, discountPercent: event.target.value })
            }
          />
        </>
      )}

      {values.type === GalleryType.PRIVATE ? (
        <Input
          label="Fotos inclusas no pacote"
          name="included-photos"
          type="number"
          min={0}
          value={values.includedPhotos}
          onChange={(event) =>
            onChange({ ...values, includedPhotos: event.target.value })
          }
          className="tabular-nums"
          required
        />
      ) : null}

      {values.type === GalleryType.PRIVATE && (
        <Input
          label="Vídeos inclusos no pacote"
          type="number"
          min={0}
          max={10000}
          required
          value={values.includedVideos}
          onChange={(event) =>
            onChange({ ...values, includedVideos: event.target.value })
          }
        />
      )}

      <Input
        label={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Valor unitário do vídeo (R$)"
            : "Valor do vídeo extra (R$)"
        }
        name="video-price"
        inputMode="decimal"
        className="tabular-nums"
        hint={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Álbum público não tem cota inclusa: o vídeo é vendido por este valor unitário."
            : undefined
        }
        value={values.videoPrice}
        onChange={(event) =>
          onChange({ ...values, videoPrice: event.target.value })
        }
        required
      />

      <Input
        label={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Valor unitário da foto (R$)"
            : "Valor da foto extra (R$)"
        }
        name="extra-price"
        value={values.photoPrice}
        onChange={(event) =>
          onChange({ ...values, photoPrice: event.target.value })
        }
        inputMode="decimal"
        placeholder="30,00"
        className="tabular-nums"
        hint={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Álbum público não tem cota de pacote: cada foto é vendida por este valor unitário."
            : undefined
        }
        required
      />

      {values.type === GalleryType.PRIVATE ? (
        <Input
          label="PIN de acesso privado"
          name="gallery-pin"
          value={values.pin}
          onChange={(event) =>
            onChange({
              ...values,
              pin: sanitizePinInput(event.target.value),
            })
          }
          inputMode="text"
          pattern="[A-Za-z0-9]{6,}"
          minLength={6}
          autoComplete="off"
          placeholder="pelo menos 6 caracteres"
          hint={
            pinRequired
              ? "Use letras e números. Armazenado apenas como hash criptográfico."
              : "Deixe em branco para manter o PIN atual. Use letras e números."
          }
          required={pinRequired}
        />
      ) : null}

      <Input
        label="Marca d'água da prévia"
        name="watermark-text"
        value={values.watermarkText}
        onChange={(event) =>
          onChange({ ...values, watermarkText: event.target.value })
        }
        maxLength={120}
        placeholder={DEFAULT_GALLERY_WATERMARK}
        hint="Aplicada nas prévias geradas no upload em lote."
      />
    </>
  );
}

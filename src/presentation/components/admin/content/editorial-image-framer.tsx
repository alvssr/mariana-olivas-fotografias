import { useId, useRef, useState, type ChangeEventHandler, type PointerEvent } from "react";
import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";
import type { SiteImageFraming } from "@/domain/entities/site-content";
import {
  CENTER_IMAGE,
  clampImageFocus,
  IMAGE_FOCUS_RANGE,
  IMAGE_ZOOM_RANGE,
  imageFocusAfterDrag,
  SITE_IMAGE_ASPECT,
  siteImageStyle,
  type SiteImageSection,
} from "../../home/site-image-framing";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Spinner } from "../../ui/spinner";

const SECTION_LABELS = {
  hero: { label: "Hero", uploadName: "hero-image-upload" },
  about: { label: "Sobre", uploadName: "about-image-upload" },
};
const ORIGINAL_PREVIEW_MAX_HEIGHT_REM = 28;
const focusPresets = [
  { label: "Topo", focusY: IMAGE_FOCUS_RANGE.min },
  { label: "Centro", focusY: CENTER_IMAGE.focusY },
  { label: "Retrato", focusY: 30 },
];

export type EditorialImageUploadProps = {
  busy: boolean;
  uploading: boolean;
  onUpload: ChangeEventHandler<HTMLInputElement>;
};

type Props = EditorialImageUploadProps & {
  section: SiteImageSection;
  imageUrl: string;
  framing: SiteImageFraming;
  onFramingChange: (framing: SiteImageFraming) => void;
  onUrlChange: (url: string) => void;
};

type DragStart = {
  pointerId: number;
  x: number;
  y: number;
  frame: DOMRect;
  image: { width: number; height: number };
  framing: SiteImageFraming;
};

/** Edits a section's shared public crop and selects its single replacement image. */
export function EditorialImageFramer({
  section, imageUrl, framing, busy, onFramingChange, onUrlChange, uploading, onUpload,
}: Props) {
  return (
    <>
      <ImageFramingControls
        section={section}
        imageUrl={imageUrl}
        framing={framing}
        busy={busy}
        onFramingChange={onFramingChange}
        onUrlChange={onUrlChange}
      />
      <label className="flex flex-col gap-1.5">
        <span className="font-sans text-label-md text-on-surface">
          Enviar imagem
        </span>
        <input
          type="file"
          name={SECTION_LABELS[section].uploadName}
          accept="image/jpeg,image/png,image/webp"
          multiple={false}
          disabled={busy}
          onChange={onUpload}
          className="min-h-11 w-full cursor-pointer rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface-muted file:mr-3 file:rounded-sm file:border-0 file:bg-soft-highlight file:px-3 file:py-2 file:font-sans file:text-label-md file:text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </label>
      {uploading ? (
        <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
          <Spinner />
          Enviando imagem...
        </div>
      ) : null}
    </>
  );
}

function ImageFramingControls({
  section, imageUrl, framing, busy, onFramingChange, onUrlChange,
}: Omit<Props, "uploading" | "onUpload">) {
  const zoomId = useId();

  return (
    <div className="min-w-0 space-y-3">
      <ImageFramingPreview
        section={section}
        imageUrl={imageUrl}
        framing={framing}
        busy={busy}
        onFramingChange={onFramingChange}
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor={zoomId} className="font-sans text-label-md">Zoom</label>
        <output htmlFor={zoomId} className="font-sans text-label-md tabular-nums">
          {framing.zoom.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}x
        </output>
        <input
          id={zoomId}
          name={`${section}-image-zoom`}
          type="range"
          min={IMAGE_ZOOM_RANGE.min}
          max={IMAGE_ZOOM_RANGE.max}
          step={IMAGE_ZOOM_RANGE.step}
          value={framing.zoom}
          onChange={(event) => onFramingChange({ ...framing, zoom: event.currentTarget.valueAsNumber })}
          className="min-h-11 min-w-24 flex-1 accent-primary"
        />
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          onClick={() => onFramingChange({ ...framing, ...CENTER_IMAGE })}
        >
          Resetar 1x / Centro
        </Button>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Posições de foco">
        {focusPresets.map(({ label, focusY }) => (
          <Button
            key={label}
            type="button"
            variant="secondary"
            aria-pressed={framing.focusX === CENTER_IMAGE.focusX && framing.focusY === focusY}
            className="min-h-11 aria-pressed:border-primary aria-pressed:bg-soft-highlight"
            onClick={() => onFramingChange({ ...framing, focusX: CENTER_IMAGE.focusX, focusY })}
          >
            {label}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Ajuste à proporção">
        {([{ mode: "contain", label: "Ajustar à área" }, { mode: "cover", label: "Preencher área" }] as const)
          .map(({ mode, label }) => (
            <Button
              key={mode}
              type="button"
              variant="secondary"
              aria-pressed={framing.fitMode === mode}
              className="min-h-11 aria-pressed:border-primary aria-pressed:bg-soft-highlight"
              onClick={() => onFramingChange({ ...framing, fitMode: mode })}
            >
              {label}
            </Button>
          ))}
      </div>

      <details className="rounded-sm border border-border px-3">
        <summary className="min-h-11 cursor-pointer py-3 font-sans text-label-md">
          Ajustes avançados da imagem
        </summary>
        <div className="space-y-3 pb-3">
          <Input
            label="URL da imagem"
            name={`${section}-image-url`}
            value={imageUrl}
            onChange={(event) => onUrlChange(event.currentTarget.value)}
            placeholder="https://... ou /api/media/site/..."
            hint="Deixe em branco para usar a foto padrão."
          />
          <div className="grid grid-cols-2 gap-3">
            {([{ key: "focusX", label: "Foco horizontal (%)" }, { key: "focusY", label: "Foco vertical (%)" }] as const)
              .map(({ key, label }) => (
                <Input
                  key={key}
                  label={label}
                  name={`${section}-image-${key}`}
                  type="number"
                  min={IMAGE_FOCUS_RANGE.min}
                  max={IMAGE_FOCUS_RANGE.max}
                  step="any"
                  value={framing[key]}
                  onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber;
                    if (Number.isFinite(value)) {
                      onFramingChange({ ...framing, [key]: clampImageFocus(value) });
                    }
                  }}
                />
              ))}
          </div>
        </div>
      </details>
    </div>
  );
}

function ImageFramingPreview({
  section, imageUrl, framing, busy, onFramingChange,
}: Pick<Props, "section" | "imageUrl" | "framing" | "busy" | "onFramingChange">) {
  const [preview, setPreview] = useState<SiteImageSection | "original">(section);
  const [loaded, setLoaded] = useState<{ url: string; ratio: number } | null>(null);
  const drag = useRef<DragStart | null>(null);
  const image = useRef<HTMLImageElement>(null);
  const label = SECTION_LABELS[section].label;
  const url = imageUrl.trim() || DEFAULT_SITE_CONTENT[section].imageUrl;
  const originalRatio = loaded?.url === url ? loaded.ratio : 1;

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    const photo = image.current;
    if (busy || event.button !== 0 || drag.current || !photo?.naturalWidth || !photo.naturalHeight) return;
    const frame = event.currentTarget.getBoundingClientRect();
    if (!frame.width || !frame.height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      frame,
      image: { width: photo.naturalWidth, height: photo.naturalHeight },
      framing,
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (busy || !start || start.pointerId !== event.pointerId) return;
    const next = imageFocusAfterDrag(start.framing, start.frame, start.image, {
      x: event.clientX - start.x,
      y: event.clientY - start.y,
    });
    if (next.focusX !== framing.focusX || next.focusY !== framing.focusY) {
      onFramingChange(next);
    }
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  }

  function changePreview(value: SiteImageSection | "original") {
    drag.current = null;
    setPreview(value);
  }

  return (
    <>
      <label className="flex flex-col gap-1.5 font-sans text-label-md">
        Proporção da prévia
        <select
          className="min-h-11 rounded-sm border border-border bg-surface px-2"
          value={preview}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "hero" || value === "about" || value === "original") changePreview(value);
          }}
        >
          <option value="hero">Hero</option>
          <option value="about">Sobre</option>
          <option value="original">Original</option>
        </select>
      </label>

      <div
        className={`relative mx-auto w-full overflow-hidden rounded-sm bg-surface-subtle outline outline-border ${preview === "original" ? "" : SITE_IMAGE_ASPECT[preview]} ${!busy ? "touch-none cursor-grab select-none active:cursor-grabbing" : ""}`}
        style={preview === "original" ? { aspectRatio: originalRatio, maxWidth: `${ORIGINAL_PREVIEW_MAX_HEIGHT_REM * originalRatio}rem` } : undefined}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={url}
          ref={image}
          src={url}
          alt={`Prévia da imagem do ${label}`}
          className="pointer-events-none absolute inset-0 h-full w-full"
          draggable={false}
          style={siteImageStyle(framing)}
          onLoad={({ currentTarget }) => setLoaded({
            url,
            ratio: currentTarget.naturalWidth / currentTarget.naturalHeight,
          })}
        />
      </div>
      <p className="font-body text-body-sm text-on-surface-muted">Arraste a foto para ajustar o foco.</p>
    </>
  );
}

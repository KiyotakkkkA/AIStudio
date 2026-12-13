import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import type { ImageAttachmentDto } from "@zvs/shared";
import { mdiClose, mdiImageOffOutline } from "@mdi/js";
import Icon from "../../ui/atoms/Icon";
import IconButton from "../../ui/atoms/buttons/IconButton";
import { useFx, useTransition } from "../../ui/motion/fx";
import { CLOSE_IMAGE, IMAGE_UNAVAILABLE, OPEN_IMAGE, REMOVE_IMAGE } from "./imageCopy";

export type ImageDataLoader = (image: ImageAttachmentDto) => Promise<string | null>;

function useImageData(
  load: ImageDataLoader,
  image: ImageAttachmentDto,
): { readonly dataUrl: string | null; readonly failed: boolean } {
  const [state, setState] = useState<{ dataUrl: string | null; failed: boolean }>({
    dataUrl: null,
    failed: false,
  });
  useEffect(() => {
    let alive = true;
    setState({ dataUrl: null, failed: false });
    void load(image).then((dataUrl) => {
      if (alive) setState({ dataUrl, failed: dataUrl === null });
    });
    return () => {
      alive = false;
    };
  }, [load, image]);
  return state;
}

export function ImageAttachmentThumb({
  image,
  load,
  size,
  onOpen,
  onRemove,
}: {
  readonly image: ImageAttachmentDto;
  readonly load: ImageDataLoader;
  readonly size: number;
  readonly onOpen?: (image: ImageAttachmentDto) => void;
  readonly onRemove?: (id: string) => void;
}) {
  const { dataUrl, failed } = useImageData(load, image);
  const content = failed ? (
    <span
      role="img"
      aria-label={`${IMAGE_UNAVAILABLE}: ${image.name}`}
      title={`${IMAGE_UNAVAILABLE}: ${image.name}`}
      className="flex size-full items-center justify-center text-main-500"
    >
      <Icon path={mdiImageOffOutline} size={Math.max(16, Math.round(size * 0.4))} />
    </span>
  ) : dataUrl === null ? null : (
    <img src={dataUrl} alt={image.name} draggable={false} className="size-full object-cover" />
  );
  const frame =
    "block size-full overflow-hidden rounded-lg bg-main-800 fx-on:shadow-[inset_0_0_0_1px_var(--color-line)]";
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      {onOpen === undefined ? (
        <span title={image.name} className={frame}>
          {content}
        </span>
      ) : (
        <button
          type="button"
          aria-label={`${OPEN_IMAGE}: ${image.name}`}
          title={image.name}
          onClick={() => onOpen(image)}
          className={`${frame} cursor-zoom-in`}
        >
          {content}
        </button>
      )}
      {onRemove === undefined ? null : (
        <button
          type="button"
          aria-label={`${REMOVE_IMAGE}: ${image.name}`}
          onClick={() => onRemove(image.id)}
          className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-main-600 text-main-100 shadow-pop hover:bg-main-500"
        >
          <Icon path={mdiClose} size={12} />
        </button>
      )}
    </span>
  );
}

export default function ImageAttachments({
  images,
  load,
  size = 80,
  className = "",
  onOpen,
  onRemove,
}: {
  readonly images: readonly ImageAttachmentDto[];
  readonly load: ImageDataLoader;
  readonly size?: number;
  readonly className?: string;
  readonly onOpen?: (image: ImageAttachmentDto) => void;
  readonly onRemove?: (id: string) => void;
}) {
  if (images.length === 0) return null;
  return (
    <div className={`flex flex-wrap gap-2 px-1 ${className}`}>
      {images.map((image) => (
        <ImageAttachmentThumb
          key={image.id}
          image={image}
          load={load}
          size={size}
          {...(onOpen === undefined ? {} : { onOpen })}
          {...(onRemove === undefined ? {} : { onRemove })}
        />
      ))}
    </div>
  );
}

export function ImagePreview({
  image,
  load,
}: {
  readonly image: ImageAttachmentDto;
  readonly load: ImageDataLoader;
}) {
  const { dataUrl, failed } = useImageData(load, image);
  if (failed) {
    return (
      <span
        role="img"
        aria-label={`${IMAGE_UNAVAILABLE}: ${image.name}`}
        className="flex h-44 w-72 flex-col items-center justify-center gap-2 rounded-card bg-main-800 text-main-400"
      >
        <Icon path={mdiImageOffOutline} size={32} />
        <span className="text-[12.5px]">{IMAGE_UNAVAILABLE}</span>
      </span>
    );
  }
  if (dataUrl === null) {
    return <span className="block h-44 w-72 animate-pulse rounded-card bg-main-800" />;
  }
  return (
    <img
      src={dataUrl}
      alt={image.name}
      draggable={false}
      className="max-h-[70vh] max-w-full rounded-card object-contain shadow-pop"
    />
  );
}

export function ImageLightbox({
  image,
  load,
  close,
}: {
  readonly image: ImageAttachmentDto | null;
  readonly load: ImageDataLoader;
  readonly close: () => void;
}) {
  const { motion: level } = useFx();
  const transition = useTransition("reveal");
  useEffect(() => {
    if (image === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [image, close]);
  return createPortal(
    <AnimatePresence>
      {image !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={transition}
          className="zvs-blur-backdrop fixed inset-0 z-50 flex items-center justify-center bg-main-950/85 p-10"
          onClick={close}
        >
          <motion.div
            initial={{ opacity: 0, scale: level === "full" ? 0.85 : 1 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: level === "full" ? 0.85 : 1 }}
            transition={transition}
            className="relative flex max-h-full max-w-full flex-col items-center gap-2"
            onClick={(event) => event.stopPropagation()}
          >
            <ImagePreview image={image} load={load} />
            <span className="max-w-full truncate text-[12px] text-main-300">{image.name}</span>
            <span className="absolute -top-2.5 -right-2.5">
              <IconButton size="sm" path={mdiClose} label={CLOSE_IMAGE} onClick={close} />
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

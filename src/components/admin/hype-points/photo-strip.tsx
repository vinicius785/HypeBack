import { useRef, useState } from "react";

import { adminToast } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { MAX_ITEM_IMAGES, type ItemImage } from "@/shared/marketplace.types";

import { validatePhoto } from "./item-utils";

interface Props {
  images: ItemImage[];
  onChange: (images: ItemImage[]) => void;
  disabled?: boolean;
}

/**
 * Fotos do item: área para arrastar ou escolher, capa grande e miniaturas que se reordenam arrastando (ou pelos botões).
 * A primeira é a capa. Enquanto a API não guarda imagem, a foto vira prévia local (não é enviada para lugar nenhum).
 */
export function PhotoStrip({ images, onChange, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const add = (files: FileList | File[] | null) => {
    if (!files) return;
    let next = images;
    for (const file of Array.from(files)) {
      const problem = validatePhoto(file, next.length);
      if (problem) {
        adminToast.error(problem);
        break;
      }
      next = [...next, { id: `${Date.now()}-${next.length}`, url: URL.createObjectURL(file) }];
    }
    if (next !== images) onChange(next);
    if (input.current) input.current.value = "";
  };

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= images.length) return;
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (disabled) return;
    add(e.dataTransfer.files);
  };

  const picker = (
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => add(e.target.files)} />
  );

  if (images.length === 0) {
    return (
      <div className="adm-hp-photos">
        <button
          type="button"
          className="adm-hp-drop"
          data-over={over ? "true" : undefined}
          disabled={disabled}
          onClick={() => input.current?.click()}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
        >
          <span className="adm-hp-drop-ic">
            <I n="image" />
          </span>
          <b>Arraste as fotos aqui</b>
          <span>ou clique para escolher no computador</span>
          <small>JPEG, PNG ou WebP · até 5 MB cada · até {MAX_ITEM_IMAGES} fotos</small>
        </button>
        {picker}
      </div>
    );
  }

  return (
    <div className="adm-hp-photos">
      <div className="adm-hp-gallery">
      <figure className="adm-hp-cover">
        <img src={images[0].url} alt="Capa do item" />
        <em>Capa</em>
      </figure>
      <ul
        className="adm-hp-thumbs"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) drop(e);
        }}
      >
        {images.map((img, i) => (
          <li
            key={img.id}
            data-cover={i === 0 ? "true" : undefined}
            data-drag={dragFrom === i ? "true" : undefined}
            draggable={!disabled}
            onDragStart={() => setDragFrom(i)}
            onDragEnd={() => setDragFrom(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              if (e.dataTransfer.files.length) return;
              e.preventDefault();
              if (dragFrom !== null) move(dragFrom, i);
              setDragFrom(null);
            }}
          >
            <img src={img.url} alt={`Foto ${i + 1}`} draggable={false} />
            <span className="adm-hp-thumb-n">{i + 1}</span>
            <span className="adm-hp-photo-act">
              <button type="button" aria-label={`Mover a foto ${i + 1} para trás`} disabled={disabled || i === 0} onClick={() => move(i, i - 1)}>
                <I n="back" cls="sm" />
              </button>
              <button type="button" aria-label={`Mover a foto ${i + 1} para frente`} disabled={disabled || i === images.length - 1} onClick={() => move(i, i + 1)}>
                <I n="chev" cls="sm" />
              </button>
              <button type="button" aria-label={`Remover a foto ${i + 1}`} disabled={disabled} onClick={() => onChange(images.filter((_, k) => k !== i))}>
                <I n="trash" cls="sm" />
              </button>
            </span>
          </li>
        ))}
        {images.length < MAX_ITEM_IMAGES ? (
          <li>
            <button type="button" className="adm-hp-photo-add" disabled={disabled} onClick={() => input.current?.click()}>
              <I n="plus" />
              <span>Adicionar</span>
            </button>
          </li>
        ) : null}
      </ul>
      </div>
      <small className="adm-hp-photos-hint">
        {images.length} de {MAX_ITEM_IMAGES} fotos. Arraste uma miniatura para mudar a ordem: a primeira é a capa.
      </small>
      {picker}
    </div>
  );
}

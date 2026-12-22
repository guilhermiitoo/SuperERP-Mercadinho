import React, { useEffect, useRef, useState } from "react";
import { Camera, Package, Trash2 } from "lucide-react";
import type { Product } from "../shared/contracts";
import { api, ErrorBox } from "./ui";

/** Toda foto vira um quadrado deste tamanho, leve o bastante para o caixa. */
const SIDE = 480;
const MAX_CHARS = 120_000; // cerca de 90 KB

export async function openImage(file: File) {
  try {
    // Já respeita a rotação gravada pelo celular.
    return await createImageBitmap(file);
  } catch {
    throw Error(
      "Não foi possível abrir essa imagem. Use JPG, PNG ou WebP (fotos HEIC do iPhone precisam ser convertidas para JPG).",
    );
  }
}
/** JPEG sobre fundo branco, baixando a qualidade só se passar do limite. */
export function toJPEG(canvas: HTMLCanvasElement, limit = MAX_CHARS) {
  let quality = 0.76;
  let data = canvas.toDataURL("image/jpeg", quality);
  while (data.length > limit && quality > 0.35) {
    quality -= 0.1;
    data = canvas.toDataURL("image/jpeg", quality);
  }
  return data;
}

type View = { zoom: number; x: number; y: number };
/** zoom 1 preenche o quadrado; menor que 1 mostra a foto inteira com borda branca. */
function draw(canvas: HTMLCanvasElement, image: ImageBitmap, v: View) {
  const ctx = canvas.getContext("2d")!;
  const scale = (SIDE / Math.min(image.width, image.height)) * v.zoom;
  const w = image.width * scale,
    h = image.height * scale;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    (SIDE - w) / 2 + v.x * Math.max(0, (w - SIDE) / 2),
    (SIDE - h) / 2 + v.y * Math.max(0, (h - SIDE) / 2),
    w,
    h,
  );
}

export function PhotoField({
  product,
  value,
  onChange,
}: {
  product: Product | null;
  /** undefined: sem mudança; null: remover; texto: foto nova. */
  value: string | null | undefined;
  onChange: (data: string | null | undefined) => void;
}) {
  const [image, setImage] = useState<ImageBitmap | null>(null),
    [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 }),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    drag = useRef<{ x: number; y: number; view: View } | null>(null);
  const saved = usePhoto(value === undefined ? product : null);
  useEffect(() => {
    if (!image || !canvas.current) return;
    draw(canvas.current, image, view);
    onChange(toJPEG(canvas.current));
  }, [image, view]);
  const whole = image
    ? Math.min(image.width, image.height) / Math.max(image.width, image.height)
    : 1;
  const choose = async (file?: File) => {
    if (!file) return;
    setError("");
    try {
      const opened = await openImage(file);
      setView({ zoom: 1, x: 0, y: 0 });
      setImage(opened);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const move = (e: React.PointerEvent) => {
    if (!drag.current || !image) return;
    const box = canvas.current!.getBoundingClientRect();
    const scale = (box.width / Math.min(image.width, image.height)) * view.zoom;
    const start = drag.current;
    const axis = (delta: number, size: number, from: number) => {
      const spare = (size * scale - box.width) / 2;
      return spare > 0.5 ? Math.max(-1, Math.min(1, from + delta / spare)) : 0;
    };
    setView({
      zoom: view.zoom,
      x: axis(e.clientX - start.x, image.width, start.view.x),
      y: axis(e.clientY - start.y, image.height, start.view.y),
    });
  };
  return (
    <div
      className="photo-field"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        choose(e.dataTransfer.files[0]);
      }}
    >
      {image ? (
        <canvas
          ref={canvas}
          width={SIDE}
          height={SIDE}
          className="photo-frame adjustable"
          aria-label="Prévia da foto. Arraste para reposicionar."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, view };
          }}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
        />
      ) : (
        <button
          type="button"
          className="photo-frame"
          aria-label="Escolher foto do produto"
          onClick={() => input.current?.click()}
        >
          {saved ? <img src={saved} alt="" /> : <Camera size={30} />}
        </button>
      )}
      <div className="photo-controls">
        <strong>Foto do produto</strong>
        {image ? (
          <>
            <p className="muted">Arraste a foto para enquadrar.</p>
            <label>
              Zoom
              <input
                type="range"
                min={whole}
                max={3}
                step={0.01}
                value={view.zoom}
                onChange={(e) =>
                  setView({ ...view, zoom: Number(e.target.value) })
                }
              />
            </label>
          </>
        ) : (
          <p className="muted">
            Pode ser foto do celular, em pé ou deitada. O sistema corta em
            quadrado e deixa o arquivo leve.
          </p>
        )}
        <div className="row-actions wrap">
          <button type="button" onClick={() => input.current?.click()}>
            <Camera size={15} />
            {image || saved ? "Trocar foto" : "Escolher foto"}
          </button>
          {image && whole < 0.99 && (
            <button
              type="button"
              onClick={() => setView({ zoom: whole, x: 0, y: 0 })}
            >
              Foto inteira
            </button>
          )}
          {(image || saved) && (
            <button
              type="button"
              className="danger-text"
              onClick={() => {
                setImage(null);
                onChange(product?.photo ? null : undefined);
              }}
            >
              <Trash2 size={15} />
              Remover
            </button>
          )}
        </div>
        <ErrorBox text={error} />
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/*"
        aria-label="Arquivo da foto do produto"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// As fotos ficam fora do snapshot (que é relido a cada operação): cada tela
// pede as que mostra, em um único lote, e elas ficam guardadas na memória.
const cache = new Map<string, string>();
const waiting = new Map<string, Set<() => void>>();
let batch: Product[] = [];
async function load() {
  const products = batch;
  batch = [];
  for (let i = 0; i < products.length; i += 100) {
    const part = products.slice(i, i + 100);
    const found: Record<string, string> = await api
      .call("photos", { ids: part.map((p) => p.id) })
      .catch(() => ({}));
    for (const p of part) {
      const key = p.id + p.photo;
      if (found[p.id]) cache.set(key, found[p.id]);
      waiting.get(key)?.forEach((done) => done());
      waiting.delete(key);
    }
  }
}
export function usePhoto(product: Product | null | undefined) {
  const [, update] = useState(0);
  const key = product?.photo ? product.id + product.photo : "";
  useEffect(() => {
    if (!key || cache.has(key)) return;
    const done = () => update((n) => n + 1);
    const queued = waiting.get(key);
    if (queued) queued.add(done);
    else {
      waiting.set(key, new Set([done]));
      if (!batch.length) setTimeout(load);
      batch.push(product!);
    }
    return () => void waiting.get(key)?.delete(done);
  }, [key]);
  return cache.get(key) ?? "";
}
export function Photo({
  product,
  placeholder = false,
}: {
  product: Product | null | undefined;
  placeholder?: boolean;
}) {
  const src = usePhoto(product);
  if (!product?.photo && !placeholder) return null;
  return (
    <span className="photo-thumb">
      {src ? <img src={src} alt="" /> : <Package size={18} />}
    </span>
  );
}

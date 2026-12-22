import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Copy,
  Image as ImageIcon,
  Italic,
  Minus,
  Printer,
  Redo2,
  Store,
  Trash2,
  Type,
  Undo2,
  List,
  Wallet,
} from "lucide-react";
import {
  FIELDS,
  FONTS,
  GROWS,
  bottom,
  elementHTML,
  newElement,
  sampleData,
  textCSS,
  type LayoutElement,
  type ReceiptLayout,
} from "../shared/receipt-layout";
import { api, ErrorBox, Field, Receipt, Select, useTask } from "./ui";
import { openImage, toJPEG } from "./photo";

const PX = 96 / 25.4; // pixels de tela por milímetro
const round = (v: number) => Math.round(v * 10) / 10;
const NAMES: Record<LayoutElement["type"], string> = {
  text: "Texto",
  line: "Linha",
  logo: "Logo",
  image: "Imagem",
  items: "Lista de itens",
  payments: "Pagamentos",
  legal: "Aviso obrigatório",
};
const isImage = (e: LayoutElement) => e.type === "image" || e.type === "logo";

/** A medida real de cada elemento vem da tela; listas empurram o que está abaixo. */
function withHeights(layout: ReceiptLayout, heights: Map<string, number>) {
  let elements = layout.elements;
  for (const el of layout.elements) {
    const h = heights.get(el.id);
    if (h === undefined || Math.abs(h - el.h) < 0.15) continue;
    const end = el.y + el.h - 0.5;
    const shift = GROWS.includes(el.type) ? h - el.h : 0;
    elements = elements.map((e) =>
      e.id === el.id
        ? { ...e, h }
        : shift && e.y >= end
          ? { ...e, y: round(Math.max(0, e.y + shift)) }
          : e,
    );
  }
  return elements === layout.elements ? layout : { ...layout, elements };
}
/** Nada pode ficar no meio de uma lista que cresce: vai para logo abaixo dela. */
function clearLists(elements: LayoutElement[]) {
  return elements.map((e) => {
    const list = elements.find(
      (g) => GROWS.includes(g.type) && e.y > g.y && e.y < g.y + g.h,
    );
    return list ? { ...e, y: round(list.y + list.h) } : e;
  });
}

export function ReceiptEditor({
  initial,
  business,
  onClose,
  onSaved,
}: {
  initial: ReceiptLayout;
  business: { name: string; logo: string };
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [layout, setLayout] = useState(initial),
    [selected, setSelected] = useState(""),
    [writing, setWriting] = useState(""),
    [zoom, setZoom] = useState(1.6),
    [guides, setGuides] = useState<{ x?: number; y?: number }>({}),
    [testing, setTesting] = useState(false),
    [message, setMessage] = useState(""),
    [dirty, setDirty] = useState(false);
  const past = useRef<ReceiptLayout[]>([]),
    future = useRef<ReceiptLayout[]>([]),
    lastEdit = useRef({ key: "", time: 0 });
  const nodes = useRef(new Map<string, HTMLElement>()),
    picture = useRef<HTMLInputElement>(null),
    replacing = useRef(""),
    reveal = useRef(""); // recém-adicionado: a tela rola até ele
  const task = useTask();
  const data = sampleData(business.name, business.logo);
  const current = layout.elements.find((e) => e.id === selected);

  useEffect(() => {
    const root = document.getElementById("root")!;
    root.inert = true;
    document.documentElement.style.overflow = "hidden";
    return () => {
      root.inert = false;
      document.documentElement.style.overflow = "";
    };
  }, []);
  useLayoutEffect(() => {
    const heights = new Map<string, number>();
    for (const el of layout.elements) {
      const node = nodes.current.get(el.id);
      if (node && !isImage(el) && el.id !== writing)
        heights.set(el.id, round(node.offsetHeight / PX));
    }
    const next = withHeights(layout, heights);
    if (next !== layout) setLayout(next);
    const added = nodes.current.get(reveal.current);
    if (added) {
      reveal.current = "";
      added.scrollIntoView({ block: "center" });
    }
  });

  /** Muda o desenho guardando o anterior; mudanças seguidas iguais viram uma só. */
  const change = (next: ReceiptLayout, key = "") => {
    const now = Date.now();
    if (
      !key ||
      key !== lastEdit.current.key ||
      now - lastEdit.current.time > 900
    )
      past.current = [...past.current.slice(-99), layout];
    lastEdit.current = { key, time: now };
    future.current = [];
    setLayout(next);
    setDirty(true);
    setMessage("");
  };
  const patch = (id: string, p: Partial<LayoutElement>, key = "") =>
    change(
      {
        ...layout,
        elements: layout.elements.map((e) =>
          e.id === id ? { ...e, ...p } : e,
        ),
      },
      key && key + id,
    );
  const travel = (from: typeof past, to: typeof past) => {
    const target = from.current.at(-1);
    if (!target) return;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, layout];
    lastEdit.current = { key: "", time: 0 };
    setLayout(target);
    setDirty(true);
  };
  const add = (el: LayoutElement) => {
    const y = round(bottom(layout) + 2);
    change({ ...layout, elements: [...layout.elements, { ...el, y }] });
    setSelected(el.id);
    reveal.current = el.id;
  };
  const remove = (el: LayoutElement) => {
    if (el.type === "legal") return;
    change({
      ...layout,
      elements: layout.elements.filter((e) => e.id !== el.id),
    });
    setSelected("");
  };
  const duplicate = (el: LayoutElement) => {
    if (GROWS.includes(el.type) || el.type === "legal") return;
    const copy = {
      ...el,
      id: crypto.randomUUID(),
      y: round(el.y + el.h + 1),
    };
    change({
      ...layout,
      elements: clearLists([...layout.elements, copy]),
    });
    setSelected(copy.id);
  };
  const insertField = (key: string) => {
    if (current?.type === "text")
      patch(current.id, { text: `${current.text}{${key}}` });
    else
      add(
        newElement("text", {
          text: `{${key}}`,
          w: layout.width,
          align: "center",
        }),
      );
  };
  const addPicture = async (file?: File) => {
    if (!file) return;
    const image = await openImage(file);
    const scale = Math.min(1, 560 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const src = toJPEG(canvas);
    if (replacing.current) patch(replacing.current, { src });
    else {
      const w = Math.min(30, layout.width);
      add(
        newElement("image", {
          src,
          w,
          h: round((w * canvas.height) / canvas.width),
          x: round((layout.width - w) / 2),
        }),
      );
    }
  };

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (testing) return;
      const typing = (e.target as HTMLElement).closest?.(
        "input,textarea,select",
      );
      const command = e.ctrlKey || e.metaKey;
      if (typing) return;
      const key = e.key.toLowerCase();
      if (command && key === "z") {
        e.preventDefault();
        e.shiftKey ? travel(future, past) : travel(past, future);
      } else if (command && key === "y") {
        e.preventDefault();
        travel(future, past);
      } else if (!current) return;
      else if (command && key === "d") {
        e.preventDefault();
        duplicate(current);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        remove(current);
      } else if (e.key === "Escape") setSelected("");
      else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        const dx =
          e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy =
          e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        patch(
          current.id,
          {
            x: round(
              Math.max(0, Math.min(layout.width - current.w, current.x + dx)),
            ),
            y: round(Math.max(0, current.y + dy)),
          },
          "nudge",
        );
      }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });

  /** Arrastar (move) ou puxar as alças (largura / canto). */
  const grab = (
    e: React.PointerEvent,
    el: LayoutElement,
    mode: "move" | "width" | "corner",
  ) => {
    if (e.button || writing === el.id) return;
    e.stopPropagation();
    setSelected(el.id);
    const start = { x: e.clientX, y: e.clientY };
    const before = layout;
    let moved = false;
    const others = layout.elements.filter((o) => o.id !== el.id);
    const lines = {
      x: [
        0,
        layout.width / 2,
        layout.width,
        ...others.flatMap((o) => [o.x, o.x + o.w]),
      ],
      y: others.flatMap((o) => [o.y, o.y + o.h]),
    };
    const snap = (edges: number[], targets: number[]) => {
      let best = { delta: 0, at: undefined as number | undefined, gap: 1 };
      for (const edge of edges)
        for (const at of targets) {
          const gap = Math.abs(at - edge);
          if (gap < best.gap) best = { delta: at - edge, at, gap };
        }
      return best;
    };
    const onMove = (m: PointerEvent) => {
      const dx = (m.clientX - start.x) / PX / zoom,
        dy = (m.clientY - start.y) / PX / zoom;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 0.4) return;
      moved = true;
      let next: Partial<LayoutElement>;
      if (mode === "move") {
        let x = el.x + dx,
          y = Math.max(0, el.y + dy);
        if (!m.altKey) {
          const sx = snap([x, x + el.w / 2, x + el.w], lines.x);
          const sy = snap([y, y + el.h], lines.y);
          x += sx.delta;
          y += sy.delta;
          setGuides({ x: sx.at, y: sy.at });
        }
        next = {
          x: round(Math.max(0, Math.min(layout.width - el.w, x))),
          y: round(Math.max(0, y)),
        };
      } else {
        const w = Math.max(3, Math.min(layout.width - el.x, el.w + dx));
        next =
          mode === "width"
            ? { w: round(w) }
            : isImage(el)
              ? { w: round(w), h: round((el.h * w) / el.w) }
              : {
                  w: round(w),
                  size: Math.max(
                    5,
                    Math.min(60, Math.round(((el.size * w) / el.w) * 2) / 2),
                  ),
                };
      }
      setLayout((l) => ({
        ...l,
        elements: l.elements.map((o) =>
          o.id === el.id ? { ...o, ...next } : o,
        ),
      }));
    };
    const end = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setGuides({});
      if (!moved) return;
      past.current = [...past.current.slice(-99), before];
      future.current = [];
      lastEdit.current = { key: "", time: 0 };
      setLayout((l) => ({ ...l, elements: clearLists(l.elements) }));
      setDirty(true);
      setMessage("");
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const save = async (use: boolean) => {
    const name = layout.name.trim();
    if (!name) throw Error("Dê um nome para o modelo.");
    await api.call("saveLayout", { ...layout, name });
    if (use) await api.call("useLayout", { id: layout.id });
    setDirty(false);
    await onSaved();
    setMessage(
      use
        ? "Modelo salvo. As próximas vendas já saem com ele."
        : "Modelo salvo.",
    );
  };
  const leave = () => {
    if (!dirty || confirm("Sair sem salvar as mudanças deste modelo?"))
      onClose();
  };
  const has = (type: LayoutElement["type"]) =>
    layout.elements.some((e) => e.type === type);
  const number = (
    label: string,
    key: "x" | "y" | "w" | "h" | "size",
    min: number,
    max: number,
    step = 0.5,
  ) => (
    <Field
      label={label}
      type="number"
      min={min}
      max={max}
      step={step}
      value={current![key]}
      onChange={(e) => {
        const v = Number(e.target.value);
        if (e.target.value && v >= min && v <= max)
          patch(current!.id, { [key]: v }, key);
      }}
    />
  );

  return createPortal(
    <div
      className="receipt-editor"
      role="dialog"
      aria-modal="true"
      aria-label="Editor do comprovante"
    >
      <header>
        <button onClick={leave}>
          <ArrowLeft size={16} />
          Voltar
        </button>
        <input
          className="editor-name"
          aria-label="Nome do modelo"
          placeholder="Nome do modelo"
          maxLength={60}
          value={layout.name}
          onChange={(e) => change({ ...layout, name: e.target.value }, "name")}
        />
        <button
          className="icon"
          title="Desfazer (Ctrl+Z)"
          aria-label="Desfazer"
          disabled={!past.current.length}
          onClick={() => travel(past, future)}
        >
          <Undo2 size={18} />
        </button>
        <button
          className="icon"
          title="Refazer (Ctrl+Y)"
          aria-label="Refazer"
          disabled={!future.current.length}
          onClick={() => travel(future, past)}
        >
          <Redo2 size={18} />
        </button>
        <span className="editor-message" role="status">
          {message || (dirty ? "Mudanças não salvas" : "")}
        </span>
        <button onClick={() => setTesting(true)}>
          <Printer size={16} />
          Testar
        </button>
        <button
          disabled={task.busy}
          onClick={() => task.run(() => save(false))}
        >
          Salvar
        </button>
        <button
          className="primary"
          disabled={task.busy}
          onClick={() => task.run(() => save(true))}
        >
          Salvar e usar nas vendas
        </button>
      </header>
      <ErrorBox text={task.error} />
      <div className="editor-body">
        <aside className="editor-tools">
          <h3>Adicionar</h3>
          <div className="tool-grid">
            <button
              onClick={() =>
                add(
                  newElement("text", {
                    text: "Escreva aqui",
                    w: layout.width,
                    align: "center",
                    font: "arial",
                    size: 10,
                  }),
                )
              }
            >
              <Type size={18} />
              Texto
            </button>
            <button
              onClick={() =>
                add(newElement("line", { w: layout.width, h: 0.5 }))
              }
            >
              <Minus size={18} />
              Linha
            </button>
            <button
              onClick={() => {
                replacing.current = "";
                picture.current?.click();
              }}
            >
              <ImageIcon size={18} />
              Imagem
            </button>
            <button
              disabled={!business.logo}
              title={business.logo ? "" : "Cadastre a logo em Configurações"}
              onClick={() =>
                add(
                  newElement("logo", {
                    w: 30,
                    h: 14,
                    x: round((layout.width - 30) / 2),
                  }),
                )
              }
            >
              <Store size={18} />
              Logo
            </button>
            {!has("items") && (
              <button
                onClick={() =>
                  add(newElement("items", { w: layout.width, h: 20 }))
                }
              >
                <List size={18} />
                Itens
              </button>
            )}
            {!has("payments") && (
              <button
                onClick={() =>
                  add(newElement("payments", { w: layout.width, h: 8 }))
                }
              >
                <Wallet size={18} />
                Pagamentos
              </button>
            )}
          </div>
          <h3>Dados da venda</h3>
          <p className="muted">
            {current?.type === "text"
              ? "Clique para inserir no texto selecionado."
              : "São preenchidos sozinhos em cada venda."}
          </p>
          <div className="field-chips">
            {Object.entries(FIELDS).map(([key, f]) => (
              <button key={key} onClick={() => insertField(key)}>
                {f.label}
              </button>
            ))}
          </div>
        </aside>
        <div
          className="editor-stage"
          onPointerDown={() => {
            setSelected("");
            setWriting("");
          }}
        >
          <div
            className="paper-space"
            style={{
              width: (layout.width + 6) * PX * zoom,
              height: (Math.max(90, bottom(layout) + 14) + 8) * PX * zoom,
            }}
          >
            <div
              className="paper"
              style={{
                width: `${layout.width + 6}mm`,
                height: `${Math.max(90, bottom(layout) + 14) + 8}mm`,
                transform: `scale(${zoom})`,
              }}
            >
              <div
                className="paper-area"
                style={{ width: `${layout.width}mm` }}
              >
                {layout.elements.map((el) => (
                  <div
                    key={el.id}
                    className={
                      "layout-element" +
                      (el.id === selected ? " selected" : "") +
                      (GROWS.includes(el.type) ? " grows" : "")
                    }
                    style={{
                      left: `${el.x}mm`,
                      top: `${el.y}mm`,
                      width: `${el.w}mm`,
                      ["--handle" as any]: 1 / zoom,
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`${NAMES[el.type]}${el.type === "text" ? ": " + el.text : ""}`}
                    aria-pressed={el.id === selected}
                    onFocus={() => setSelected(el.id)}
                    onPointerDown={(e) => grab(e, el, "move")}
                    onDoubleClick={() =>
                      el.type === "text" && setWriting(el.id)
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && el.type === "text" && !writing) {
                        e.preventDefault();
                        setWriting(el.id);
                      }
                    }}
                  >
                    {writing === el.id ? (
                      <TextBox
                        el={el}
                        onChange={(text) => patch(el.id, { text }, "text")}
                        onDone={() => setWriting("")}
                      />
                    ) : (
                      <div
                        ref={(node) => {
                          if (node) nodes.current.set(el.id, node);
                          else nodes.current.delete(el.id);
                        }}
                        dangerouslySetInnerHTML={{
                          __html: elementHTML(el, data),
                        }}
                      />
                    )}
                    {el.id === selected && writing !== el.id && (
                      <>
                        <i
                          className="handle side"
                          title="Largura"
                          onPointerDown={(e) => grab(e, el, "width")}
                        />
                        {el.type !== "line" && (
                          <i
                            className="handle corner"
                            title="Tamanho"
                            onPointerDown={(e) => grab(e, el, "corner")}
                          />
                        )}
                      </>
                    )}
                  </div>
                ))}
                {guides.x !== undefined && (
                  <i className="guide x" style={{ left: `${guides.x}mm` }} />
                )}
                {guides.y !== undefined && (
                  <i className="guide y" style={{ top: `${guides.y}mm` }} />
                )}
              </div>
            </div>
          </div>
        </div>
        <aside className="editor-properties">
          {current ? (
            <>
              <h3>{NAMES[current.type]}</h3>
              {current.type === "text" && (
                <label className="field">
                  <span>Texto</span>
                  <textarea
                    rows={4}
                    maxLength={1000}
                    value={current.text}
                    onChange={(e) =>
                      patch(current.id, { text: e.target.value }, "text")
                    }
                  />
                </label>
              )}
              {current.type === "legal" && (
                <p className="muted">
                  Este aviso sai em todo comprovante, porque o sistema ainda não
                  emite nota fiscal. Você pode mudar o lugar e o tamanho.
                </p>
              )}
              {GROWS.includes(current.type) && (
                <p className="muted">
                  Esta lista cresce conforme a venda e empurra para baixo o que
                  vem depois dela.
                </p>
              )}
              {!isImage(current) && current.type !== "line" && (
                <>
                  <Select
                    label="Letra"
                    value={current.font}
                    onChange={(e) =>
                      patch(current.id, { font: e.target.value as any })
                    }
                  >
                    {Object.entries(FONTS).map(([key, f]) => (
                      <option key={key} value={key}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                  {number(
                    "Tamanho da letra",
                    "size",
                    current.type === "legal" ? 7 : 5,
                    60,
                  )}
                  <div className="format-buttons">
                    <button
                      aria-label="Negrito"
                      aria-pressed={current.bold}
                      onClick={() => patch(current.id, { bold: !current.bold })}
                    >
                      <Bold size={16} />
                    </button>
                    <button
                      aria-label="Itálico"
                      aria-pressed={current.italic}
                      onClick={() =>
                        patch(current.id, { italic: !current.italic })
                      }
                    >
                      <Italic size={16} />
                    </button>
                    {!GROWS.includes(current.type) &&
                      (
                        [
                          ["left", AlignLeft, "Alinhar à esquerda"],
                          ["center", AlignCenter, "Centralizar texto"],
                          ["right", AlignRight, "Alinhar à direita"],
                        ] as const
                      ).map(([align, Icon, label]) => (
                        <button
                          key={align}
                          aria-label={label}
                          aria-pressed={current.align === align}
                          onClick={() => patch(current.id, { align })}
                        >
                          <Icon size={16} />
                        </button>
                      ))}
                  </div>
                </>
              )}
              {current.type === "line" && (
                <Select
                  label="Estilo"
                  value={current.dashed ? "dashed" : "solid"}
                  onChange={(e) =>
                    patch(current.id, { dashed: e.target.value === "dashed" })
                  }
                >
                  <option value="dashed">Tracejada</option>
                  <option value="solid">Contínua</option>
                </Select>
              )}
              {current.type === "items" && (
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={current.showCode}
                    onChange={(e) =>
                      patch(current.id, { showCode: e.target.checked })
                    }
                  />
                  Mostrar o código do produto
                </label>
              )}
              {current.type === "image" && (
                <button
                  onClick={() => {
                    replacing.current = current.id;
                    picture.current?.click();
                  }}
                >
                  <ImageIcon size={15} />
                  Trocar imagem
                </button>
              )}
              <h3>Posição (mm)</h3>
              <div className="form-grid">
                {number("Da esquerda", "x", 0, layout.width)}
                {number("Do topo", "y", 0, 400)}
                {number("Largura", "w", 2, layout.width)}
                {isImage(current) && number("Altura", "h", 2, 200)}
              </div>
              <div className="row-actions wrap">
                <button
                  onClick={() =>
                    patch(current.id, {
                      x: round((layout.width - current.w) / 2),
                    })
                  }
                >
                  Centralizar
                </button>
                <button
                  onClick={() => patch(current.id, { x: 0, w: layout.width })}
                >
                  Largura toda
                </button>
                {!GROWS.includes(current.type) && current.type !== "legal" && (
                  <button onClick={() => duplicate(current)}>
                    <Copy size={15} />
                    Duplicar
                  </button>
                )}
                {current.type !== "legal" && (
                  <button
                    className="danger-text"
                    onClick={() => remove(current)}
                  >
                    <Trash2 size={15} />
                    Excluir
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <h3>Como editar</h3>
              <ul className="editor-help">
                <li>Clique em algo no papel e arraste para onde quiser.</li>
                <li>Dois cliques no texto para escrever.</li>
                <li>Puxe a bolinha do canto para aumentar ou diminuir.</li>
                <li>Setas do teclado movem aos poucos; Delete apaga.</li>
                <li>Ctrl+Z desfaz.</li>
              </ul>
            </>
          )}
          <label className="editor-zoom">
            Zoom da tela
            <input
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
        </aside>
      </div>
      <input
        ref={picture}
        type="file"
        hidden
        accept="image/*"
        aria-label="Arquivo da imagem do comprovante"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          task.run(() => addPicture(file));
        }}
      />
      {testing && (
        <Receipt
          kind="layout"
          id=""
          layout={layout}
          onClose={() => setTesting(false)}
        />
      )}
    </div>,
    document.body,
  );
}

function TextBox({
  el,
  onChange,
  onDone,
}: {
  el: LayoutElement;
  onChange: (text: string) => void;
  onDone: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current!.setAttribute("style", textCSS(el));
    ref.current!.focus();
    ref.current!.select();
  }, []);
  useLayoutEffect(() => {
    ref.current!.style.height = "0";
    ref.current!.style.height = ref.current!.scrollHeight + "px";
  });
  return (
    <textarea
      ref={ref}
      className="text-box"
      aria-label="Escrever texto"
      maxLength={1000}
      value={el.text}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => {
        if (e.key === "Escape") onDone();
        e.stopPropagation();
      }}
    />
  );
}

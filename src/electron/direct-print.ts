// Impressão direta: manda os comandos para a impressora pela rede (porta 9100)
// ou pelo USB, sem driver de impressora. O USB usa o usbprint, que já vem no
// Windows (também no ARM).
import { execFile } from "node:child_process";
import { open } from "node:fs/promises";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { promisify } from "node:util";
import type { BrowserWindow } from "electron";
import type { Settings } from "../shared/contracts";
import { escpos, raster, toBits } from "../core/escpos";

export interface Found {
  address: string;
  label: string;
}
const USB_PRINTERS = "{28d78fad-5a12-11d1-ae5b-0000f803a8c2}";
const USB_PATH =
  /^\\\\\?\\usb#[^\\/]+#\{28d78fad-5a12-11d1-ae5b-0000f803a8c2\}$/i;

export function parseAddress(text: string) {
  const m = /^([a-z0-9][a-z0-9.-]{0,252})(?::(\d{1,5}))?$/i.exec(text.trim());
  const port = Number(m?.[2] ?? 9100);
  if (!m || port < 1 || port > 65535)
    throw Error("Informe o IP da impressora, por exemplo 192.168.0.50.");
  return { host: m[1], port };
}
export function sendNetwork(address: string, bytes: Uint8Array, ms = 20_000) {
  const { host, port } = parseAddress(address);
  return new Promise<void>((resolve, reject) => {
    let connected = false;
    const socket = connect({ host, port });
    const fail = () => {
      clearTimeout(slow);
      socket.destroy();
      reject(
        Error(
          connected
            ? "A impressora parou de responder. Confira o papel e a tampa."
            : `A impressora não respondeu em ${host}. Confira se está ligada, o cabo de rede e o IP.`,
        ),
      );
    };
    let slow = setTimeout(fail, 5000);
    socket.on("connect", () => {
      connected = true;
      clearTimeout(slow);
      slow = setTimeout(fail, ms);
      socket.resume(); // descarta respostas de estado
      socket.end(bytes);
    });
    socket.on("error", fail);
    socket.on("close", (bad) => {
      clearTimeout(slow);
      if (!bad) resolve();
    });
  });
}
/** Caminhos do Registro ("##?#USB#…") viram caminhos de dispositivo. */
export const parseUsb = (text: string): Found[] =>
  [...text.matchAll(/##\?#(USB#\S+?#\{[0-9a-f-]{36}\})\s*$/gim)]
    .map((m) => "\\\\?\\" + m[1])
    .filter((p) => USB_PATH.test(p))
    .map((address) => {
      const id = /VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i.exec(address);
      return {
        address,
        label: `Impressora USB${id ? ` (${id[1]}:${id[2]})` : ""}`,
      };
    });
/** Impressoras USB ligadas agora (o Registro também lembra as antigas). */
export async function findUsb(): Promise<Found[]> {
  if (process.platform !== "win32") return [];
  const { stdout } = await promisify(execFile)(
    "reg.exe",
    [
      "query",
      `HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceClasses\\${USB_PRINTERS}`,
    ],
    { windowsHide: true, timeout: 10_000 },
  ).catch(() => ({ stdout: "" }));
  const found: Found[] = [];
  for (const printer of parseUsb(stdout)) {
    try {
      await (await open(printer.address, "r+")).close();
      found.push(printer);
    } catch (e) {
      // Ocupada ainda é uma impressora ligada; inexistente, não.
      if (["EBUSY", "EACCES", "EPERM"].includes((e as any).code))
        found.push(printer);
    }
  }
  return found;
}
export async function sendUsb(address: string, bytes: Uint8Array, ms = 20_000) {
  if (!address) {
    const found = await findUsb();
    if (!found.length)
      throw Error(
        "Nenhuma impressora USB encontrada. Confira se está ligada e o cabo.",
      );
    if (found.length > 1)
      throw Error(
        "Há mais de uma impressora USB. Escolha qual em Configurações.",
      );
    address = found[0].address;
  }
  if (!USB_PATH.test(address)) throw Error("Impressora USB inválida.");
  const file = await open(address, "r+").catch((e) => {
    throw Error(
      e.code === "ENOENT"
        ? "A impressora USB não foi encontrada. Confira se está ligada ou procure de novo em Configurações."
        : `O Windows está usando a impressora (${e.code}). Cancele os documentos na fila dela e tente de novo.`,
    );
  });
  let timer: NodeJS.Timeout | undefined;
  const work = (async () => {
    try {
      for (let at = 0; at < bytes.length;) {
        const size = Math.min(4096, bytes.length - at);
        const { bytesWritten } = await file.write(bytes, at, size, null);
        if (!bytesWritten) throw Error("A impressora não aceitou os dados.");
        at += bytesWritten;
      }
    } finally {
      await file.close();
    }
  })();
  try {
    await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              Error(
                "A impressora parou de responder. Confira o papel e a tampa.",
              ),
            ),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
    work.catch(() => {});
  }
}
/** Procura quem atende na porta de impressão, só na rede deste computador. */
export async function findNetwork(port = 9100): Promise<Found[]> {
  const own = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter(
      (i) =>
        i.family === "IPv4" &&
        !i.internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address),
    )
    .map((i) => i.address);
  const nets = [...new Set(own.map((a) => a.replace(/\d+$/, "")))].slice(0, 3);
  const hosts = nets
    .flatMap((n) => Array.from({ length: 254 }, (_, i) => n + (i + 1)))
    .filter((h) => !own.includes(h));
  const answers = await Promise.all(
    hosts.map(
      (host) =>
        new Promise<boolean>((resolve) => {
          const socket = connect({ host, port });
          const done = (ok: boolean) => {
            clearTimeout(timer);
            socket.destroy();
            resolve(ok);
          };
          const timer = setTimeout(() => done(false), 1500);
          socket.on("connect", () => done(true));
          socket.on("error", () => done(false));
        }),
    ),
  );
  return hosts
    .filter((_, i) => answers[i])
    .map((address) => ({ address, label: `Impressora em ${address}` }));
}

/** Fotografa o comprovante já carregado na janela, na resolução da impressora. */
export async function receiptBytes(
  window: BrowserWindow,
  cfg: Settings,
  toBitmap: (png: Buffer) => { width: number; height: number; data: Buffer },
) {
  const { width, content, scale, left } = raster(cfg);
  const px = 96 / 25.4; // px de tela por mm
  const cssWidth = Math.ceil(content * px);
  const cdp = window.webContents.debugger;
  cdp.attach("1.3");
  try {
    const metrics = (height: number) =>
      cdp.sendCommand("Emulation.setDeviceMetricsOverride", {
        width: cssWidth,
        height,
        deviceScaleFactor: scale / px,
        mobile: false,
      });
    await cdp.sendCommand("Emulation.setScrollbarsHidden", { hidden: true });
    await metrics(600);
    const total: number = await window.webContents.executeJavaScript(
      "document.fonts.ready.then(() => Math.ceil(document.body.getBoundingClientRect().height))",
    );
    const parts: Uint8Array[] = [];
    // Em pedaços: um cupom muito comprido não cabe numa imagem só.
    for (let y = 0; y < total; y += 1200) {
      const height = Math.min(1200, total - y);
      await metrics(height);
      const { data } = await cdp.sendCommand("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        clip: { x: 0, y, width: cssWidth, height, scale: 1 },
      });
      const image = toBitmap(Buffer.from(data, "base64"));
      parts.push(
        toBits(image.data, image.width, image.height, width, Math.max(0, left)),
      );
    }
    return escpos(Buffer.concat(parts), width, cfg.copies);
  } finally {
    cdp.detach();
  }
}

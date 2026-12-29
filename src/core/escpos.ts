// Comprovante como imagem nos comandos ESC/POS que as impressoras térmicas
// (Elgin i8 e parecidas) entendem. Assim o modelo do editor sai igual à prévia.
import type { Settings } from "../shared/contracts";

/** Medidas da impressão: 203 dpi são 8 pontos por mm; a cabeça é menor que o papel. */
export function raster(cfg: Pick<Settings, "paper" | "margin">) {
  const head = cfg.paper === "58" ? 48 : 72;
  const content = Number(cfg.paper) - cfg.margin * 2;
  const width = head * 8;
  const scale = Math.min(8, width / content); // pontos por mm
  return {
    width,
    content,
    scale,
    left: Math.floor((width - content * scale) / 2),
  };
}

/** Pixels BGRA → 1 bit por ponto (1 = preto). Meios-tons viram pontilhado. */
export function toBits(
  bgra: Uint8Array,
  srcWidth: number,
  height: number,
  width: number,
  left = 0,
) {
  const stride = width / 8;
  const bits = new Uint8Array(stride * height);
  let error = new Float32Array(width + 2);
  for (let y = 0; y < height; y++) {
    const next = new Float32Array(width + 2);
    for (let x = 0; x < width; x++) {
      const sx = x - left;
      if (sx < 0 || sx >= srcWidth) continue;
      const i = (y * srcWidth + sx) * 4;
      const light = bgra[i] * 0.114 + bgra[i + 1] * 0.587 + bgra[i + 2] * 0.299;
      // Letras e linhas ficam nítidas: só o cinza do meio é pontilhado.
      const middle = light > 100 && light < 200;
      const value = middle ? light + error[x + 1] : light;
      const black = value < 140;
      if (black) bits[y * stride + (x >> 3)] |= 0x80 >> (x & 7);
      if (middle) {
        const rest = value - (black ? 0 : 255);
        error[x + 2] += (rest * 7) / 16;
        next[x] += (rest * 3) / 16;
        next[x + 1] += (rest * 5) / 16;
        next[x + 2] += rest / 16;
      }
    }
    error = next;
  }
  return bits;
}

const BAND = 128; // linhas por comando: cabe na memória de qualquer modelo
/** Inicia, imprime a imagem, avança e corta o papel; repete para cada via. */
export function escpos(bits: Uint8Array, width: number, copies = 1) {
  const stride = width / 8;
  const height = bits.length / stride;
  const parts: Uint8Array[] = [Uint8Array.of(0x1b, 0x40, 0x1b, 0x61, 0)];
  for (let y = 0; y < height; y += BAND) {
    const rows = Math.min(BAND, height - y);
    parts.push(
      // GS v 0: imagem de `stride` bytes por linha
      Uint8Array.of(0x1d, 0x76, 0x30, 0, stride, 0, rows & 255, rows >> 8),
      bits.subarray(y * stride, (y + rows) * stride),
    );
  }
  parts.push(Uint8Array.of(0x1d, 0x56, 66, 0)); // avança até a guilhotina e corta
  const one = Buffer.concat(parts);
  return Buffer.concat(Array.from({ length: copies }, () => one));
}

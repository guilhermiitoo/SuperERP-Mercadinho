import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { escpos, raster, toBits } from "../src/core/escpos";
import {
  parseAddress,
  parseUsb,
  sendNetwork,
} from "../src/electron/direct-print";

test("impressão direta: medidas, imagem em 1 bit, vias e corte", () => {
  assert.equal(raster({ paper: "80", margin: 3 }).width, 576);
  const narrow = raster({ paper: "58", margin: 10 });
  assert.deepEqual([narrow.width, narrow.scale, narrow.left], [384, 8, 40]);
  // Preto, branco; com um ponto de recuo à esquerda.
  const bits = toBits(
    Uint8Array.of(0, 0, 0, 255, 255, 255, 255, 255),
    2,
    1,
    8,
    1,
  );
  assert.deepEqual([...bits], [0b01000000]);
  const out = escpos(new Uint8Array(72 * 130), 576, 2);
  const one = 5 + 8 + 72 * 128 + 8 + 72 * 2 + 4;
  assert.equal(out.length, one * 2);
  assert.deepEqual([...out.subarray(5, 13)], [29, 118, 48, 0, 72, 0, 128, 0]);
  assert.deepEqual([...out.subarray(one - 4, one)], [29, 86, 66, 0]);
});
test("impressão direta: endereço, envio pela rede e impressora desligada", async () => {
  assert.deepEqual(parseAddress(" 192.168.0.50 "), {
    host: "192.168.0.50",
    port: 9100,
  });
  for (const bad of ["", "http://x", "1.2.3.4:99999", "a b"])
    assert.throws(() => parseAddress(bad), /IP da impressora/);
  const got: Buffer[] = [];
  const server = createServer((s) => s.on("data", (d) => got.push(d)));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = `127.0.0.1:${(server.address() as any).port}`;
  const data = Buffer.alloc(300_000, 7);
  await sendNetwork(address, data);
  await new Promise((r) => server.close(r));
  assert.ok(Buffer.concat(got).equals(data));
  await assert.rejects(sendNetwork(address, data), /não respondeu/);
});
test("impressão direta: lê as impressoras USB do Registro", () => {
  const guid = "{28d78fad-5a12-11d1-ae5b-0000f803a8c2}";
  const key = `HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\DeviceClasses\\${guid}`;
  assert.deepEqual(
    parseUsb(
      `\r\n${key}\\##?#USB#VID_20D1&PID_7008#5&1a2b&0&2#${guid}\r\n${key}\\outra\r\n`,
    ),
    [
      {
        address: `\\\\?\\USB#VID_20D1&PID_7008#5&1a2b&0&2#${guid}`,
        label: "Impressora USB (20D1:7008)",
      },
    ],
  );
});

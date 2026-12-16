// Senhas na versão web: mesmo formato do desktop (src/core/passwords.ts),
// "sal:chave" com scrypt N=16384, r=8, p=1 e 64 bytes. Um backup feito em um
// funciona no outro.
import { scrypt } from "@noble/hashes/scrypt";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
const derive = (p: string, salt: string) =>
  scrypt(p, salt, { N: 16384, r: 8, p: 1, dkLen: 64 });
export function randomHex(bytes: number) {
  return bytesToHex(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));
}
export function hash(p: string) {
  const salt = randomHex(16);
  return `${salt}:${bytesToHex(derive(p, salt))}`;
}
export function matches(p: string, stored: string) {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const expected = hexToBytes(key);
  const actual = derive(p, salt);
  if (expected.length !== actual.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= expected[i] ^ actual[i];
  return diff === 0;
}

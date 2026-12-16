// Senhas do aplicativo de desktop. A versão web usa src/web/passwords.ts,
// que gera exatamente o mesmo formato ("sal:chave" com scrypt N=16384, r=8, p=1, 64 bytes).
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export const randomHex = (bytes: number) => randomBytes(bytes).toString("hex");
export function hash(p: string) {
  const salt = randomHex(16);
  return `${salt}:${scryptSync(p, salt, 64).toString("hex")}`;
}
export function matches(p: string, stored: string) {
  const [salt, key] = stored.split(":");
  const expected = Buffer.from(key, "hex");
  const actual = scryptSync(p, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

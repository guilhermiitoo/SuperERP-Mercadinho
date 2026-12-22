// Lista de estoques (lojas) deste computador. Cada um tem o próprio banco:
// produtos, vendas, caixa, logins e backup não se misturam.
export const MAIN = "principal";
export interface Store {
  id: string;
  name: string;
  /** Subpasta em Backup e em Logins; o principal usa a própria pasta. */
  folder: string;
}
export interface StoreList {
  active: string;
  items: Store[];
}
export const emptyList = (): StoreList => ({
  active: MAIN,
  items: [{ id: MAIN, name: "Estoque principal", folder: "" }],
});
const same = (a: string, b: string) =>
  a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;

/** Nome de pasta válido no Windows e que ainda não está em uso. */
export function folderFor(name: string, used: string[]) {
  const clean =
    name
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40)
      .replace(/[. ]+$/, "") || "sem nome";
  const base = `Loja - ${clean}`;
  let folder = base;
  for (let n = 2; used.some((u) => same(u, folder)); n++)
    folder = `${base} (${n})`;
  return folder;
}
export function addStore(list: StoreList, id: string, name: string): StoreList {
  const clean = name.trim();
  if (list.items.some((s) => same(s.name, clean)))
    throw Error("Já existe um estoque com esse nome. Escolha outro.");
  const folder = folderFor(
    clean,
    list.items.map((s) => s.folder),
  );
  return { ...list, items: [...list.items, { id, name: clean, folder }] };
}
export const renameStore = (
  list: StoreList,
  id: string,
  name: string,
): StoreList => ({
  ...list,
  items: list.items.map((s) => (s.id === id ? { ...s, name } : s)),
});
/** Confere o que foi lido do disco; na dúvida, volta para o principal. */
export function parseList(text: string | null): StoreList {
  const list = emptyList();
  try {
    const raw = JSON.parse(text ?? "");
    for (const s of raw.items)
      if (s.id === MAIN) list.items[0].name = String(s.name);
      else if (
        /^[0-9a-f-]{36}$/.test(s.id) &&
        !list.items.some((x) => x.id === s.id)
      )
        list.items.push({
          id: s.id,
          name: String(s.name),
          folder: folderFor(
            String(s.folder).replace(/^Loja - /, ""),
            list.items.map((x) => x.folder),
          ),
        });
    if (list.items.some((s) => s.id === raw.active)) list.active = raw.active;
  } catch {
    /* Primeira vez, ou arquivo estragado. */
  }
  return list;
}

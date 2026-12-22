// Gerador mínimo de planilhas .xlsx (Excel, LibreOffice, Google Planilhas).
import { zipSync, strToU8 } from "fflate";

/** money recebe centavos; qty recebe milésimos; date recebe Date já em hora local (UTC). */
export type ColumnType = "text" | "int" | "money" | "qty" | "date" | "datetime";
export interface Sheet {
  name: string;
  columns: { title: string; width: number; type: ColumnType }[];
  rows: unknown[][];
}
const MAX_ROWS = 1_048_575; // limite do Excel, menos o cabeçalho
const esc = (v: unknown) =>
  String(v)
    // Caracteres de controle são inválidos em XML e corromperiam o arquivo.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const col = (i: number): string =>
  (i >= 26 ? col(Math.floor(i / 26) - 1) : "") +
  String.fromCharCode(65 + (i % 26));
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006";
const STYLE: Record<ColumnType, number> = {
  text: 0,
  int: 0,
  qty: 0,
  money: 2,
  date: 3,
  datetime: 4,
};
const serial = (d: Date) => d.getTime() / 86_400_000 + 25_569;

function cell(ref: string, value: unknown, type: ColumnType) {
  if (value === null || value === undefined || value === "") return "";
  if (type === "text")
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
  const v =
    value instanceof Date
      ? serial(value)
      : Number(value) / (type === "money" ? 100 : type === "qty" ? 1000 : 1);
  return `<c r="${ref}" s="${STYLE[type]}"><v>${v}</v></c>`;
}
function sheetXML(s: Sheet) {
  const rows = s.rows.slice(0, MAX_ROWS);
  const last = `${col(s.columns.length - 1)}${rows.length + 1}`;
  const parts = [
    `${HEAD}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>`,
    ...s.columns.map(
      (c, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`,
    ),
    '</cols><sheetData><row r="1">',
    ...s.columns.map(
      (c, i) =>
        `<c r="${col(i)}1" s="1" t="inlineStr"><is><t>${esc(c.title)}</t></is></c>`,
    ),
    "</row>",
  ];
  rows.forEach((r, n) =>
    parts.push(
      `<row r="${n + 2}">${s.columns.map((c, i) => cell(col(i) + (n + 2), r[i], c.type)).join("")}</row>`,
    ),
  );
  parts.push(`</sheetData><autoFilter ref="A1:${last}"/></worksheet>`);
  return parts.join("");
}
export function buildXLSX(sheets: Sheet[]): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    ),
    "_rels/.rels": strToU8(
      `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `${HEAD}<Relationships xmlns="${PKG}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(
      `${HEAD}<styleSheet xmlns="${NS}"><numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1C3044"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf xfId="0"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" xfId="0"/><xf numFmtId="164" applyNumberFormat="1" xfId="0"/><xf numFmtId="165" applyNumberFormat="1" xfId="0"/><xf numFmtId="166" applyNumberFormat="1" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXML(s));
  });
  return zipSync(files, { level: 5 });
}

// Extração por regra: cada formato tem um leitor. Nenhuma IA. Mesmo texto, mesmo resultado.
import { parseXml, XmlError, type XmlNode } from './xml.ts';
import { parseMoney } from './money.ts';
import { parseDate } from './dates.ts';
import { fold } from './text.ts';
import { LIMITS } from './limits.ts';
import type { FieldName, Extracted, Invoice, SourceFormat } from './types.ts';

type Raw = { value: string; line: number };
type RawFields = Partial<Record<FieldName, Raw>>;

const FIELD_ORDER: FieldName[] = ['supplier', 'number', 'date', 'po', 'total'];

/** Rótulos aceitos, em português e inglês, sem acento e em minúsculo. */
const ALIASES: Record<FieldName, string[]> = {
  supplier: ['fornecedor', 'supplier'],
  number: ['numero', 'numero da nota', 'nota', 'number', 'invoice', 'invoice number'],
  date: ['data', 'data de emissao', 'date', 'issue date'],
  po: ['pedido', 'pedido de compra', 'po', 'purchase order'],
  total: ['valor total', 'valor', 'total', 'amount', 'total amount'],
};

function fieldFromAlias(label: string): FieldName | null {
  const f = fold(label);
  for (const name of FIELD_ORDER) if (ALIASES[name].includes(f)) return name;
  return null;
}

function emptyInvoice(id: string, sourceName: string, format: SourceFormat): Invoice {
  return { id, sourceName, format, missing: [] };
}

/** Converte o bruto de cada campo para valor tipado. Campo inválido vira "faltando". */
export function toInvoice(base: Invoice, fields: RawFields): Invoice {
  const inv: Invoice = { ...base, missing: [] };
  for (const name of FIELD_ORDER) {
    const raw = fields[name];
    const text = raw?.value.trim() ?? '';
    if (!text) { inv.missing.push(name); continue; }
    if (name === 'total') {
      const m = parseMoney(text);
      if (m.ok) inv.total = { value: m.cents, raw: text, line: raw!.line };
      else inv.missing.push(name);
    } else if (name === 'date') {
      const d = parseDate(text);
      if (d.ok) inv.date = { value: d.iso, raw: text, line: raw!.line };
      else inv.missing.push(name);
    } else {
      (inv as unknown as Record<string, Extracted<string>>)[name] = { value: text, raw: text, line: raw!.line };
    }
  }
  return inv;
}

/** Reaplica valores editados pela pessoa (mesmas regras de extração). */
export function applyEdits(inv: Invoice, edits: Partial<Record<FieldName, string>>): Invoice {
  const fields: RawFields = {};
  const keep = (name: FieldName): Raw | undefined => {
    const cur = inv[name];
    return cur ? { value: cur.raw, line: cur.line } : undefined;
  };
  for (const name of FIELD_ORDER) {
    const edited = edits[name];
    const raw = edited !== undefined ? { value: edited, line: 0 } : keep(name);
    if (raw) fields[name] = { value: raw.value, line: edited !== undefined ? (inv[name]?.line ?? 0) : raw.line };
  }
  return toInvoice({ id: inv.id, sourceName: inv.sourceName, format: inv.format, missing: [] }, fields);
}

export function readXml(sourceName: string, text: string): Invoice[] {
  const base = emptyInvoice(sourceName, sourceName, 'xml');
  let root: XmlNode;
  try { root = parseXml(text, LIMITS.maxDepth); } catch (e) {
    return [{ ...base, missing: [...FIELD_ORDER], readError: e instanceof XmlError ? e.message : 'XML inválido' }];
  }
  if (root.name !== 'invoice') return [{ ...base, missing: [...FIELD_ORDER], readError: 'a raiz deve ser <invoice>' }];
  const fields: RawFields = {};
  for (const child of root.children) {
    const name = FIELD_ORDER.find((f) => f === child.name);
    if (name && !fields[name]) fields[name] = { value: child.text, line: child.line };
  }
  return [toInvoice(base, fields)];
}

/** Separa uma linha CSV respeitando aspas ("" dentro de aspas). */
export function splitCsvLine(line: string, sep: string): string[] | null {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += ch;
    } else if (ch === '"' && cur === '') quoted = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  if (quoted) return null;
  out.push(cur);
  return out;
}

const CSV_HEADERS: Record<FieldName, string[]> = {
  supplier: ['fornecedor', 'supplier'],
  number: ['numero', 'nota', 'number', 'invoice'],
  date: ['data', 'date', 'emissao'],
  po: ['pedido', 'po', 'purchase order'],
  total: ['valor', 'valor total', 'total', 'amount'],
};

export function readCsv(sourceName: string, text: string): Invoice[] {
  // Números de linha são os do arquivo original (linhas vazias contam), para o destaque bater.
  const all = text.split(/\r?\n/).map((content, i) => ({ content, line: i + 1 })).filter((l) => l.content.trim() !== '');
  const headerLine = all[0]?.content ?? '';
  const sep = (headerLine.match(/;/g)?.length ?? 0) >= (headerLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const bad = (msg: string): Invoice[] => [{ ...emptyInvoice(`${sourceName}#0`, sourceName, 'csv'), missing: [...FIELD_ORDER], readError: msg }];
  if (all.length < 2) return bad('CSV sem linhas de dados');
  if (all.length - 1 > LIMITS.maxRowsPerCsv) return bad(`mais de ${LIMITS.maxRowsPerCsv} linhas`);
  const header = splitCsvLine(headerLine, sep);
  if (!header) return bad('cabeçalho com aspas não fechadas');
  const col = new Map<FieldName, number>();
  header.forEach((h, i) => {
    const name = (Object.keys(CSV_HEADERS) as FieldName[]).find((f) => CSV_HEADERS[f].includes(fold(h)));
    if (name && !col.has(name)) col.set(name, i);
  });
  for (const req of ['number', 'total'] as FieldName[]) if (!col.has(req)) return bad(`cabeçalho sem a coluna de ${req}`);
  const out: Invoice[] = [];
  for (const { content, line } of all.slice(1)) {
    const cells = splitCsvLine(content, sep);
    const base = emptyInvoice(`${sourceName}#${line}`, sourceName, 'csv');
    if (!cells) { out.push({ ...base, missing: [...FIELD_ORDER], readError: `linha ${line} com aspas não fechadas` }); continue; }
    const fields: RawFields = {};
    for (const [name, i] of col) if (cells[i] !== undefined) fields[name] = { value: cells[i]!, line };
    out.push(toInvoice(base, fields));
  }
  return out;
}

export function readText(sourceName: string, text: string): Invoice[] {
  const base = emptyInvoice(sourceName, sourceName, 'txt');
  const fields: RawFields = {};
  text.split(/\r?\n/).forEach((line, i) => {
    const m = /^\s*([^:]{1,40}):\s*(.*?)\s*$/.exec(line);
    if (!m) return;
    const name = fieldFromAlias(m[1]!);
    if (name && !fields[name]) fields[name] = { value: m[2]!, line: i + 1 };
  });
  if (!Object.keys(fields).length) return [{ ...base, missing: [...FIELD_ORDER], readError: 'nenhum campo de fatura encontrado' }];
  return [toInvoice(base, fields)];
}

/** Ponto de entrada: escolhe o leitor pelo formato. Rejeita tamanho acima do limite e bytes binários. */
export function readDocument(sourceName: string, format: SourceFormat, text: string): Invoice[] {
  const size = new TextEncoder().encode(text).byteLength;
  if (size > LIMITS.maxBytes) return [{ ...emptyInvoice(sourceName, sourceName, format), missing: [...FIELD_ORDER], readError: 'arquivo maior que 256 KB' }];
  if (text.includes('\u0000')) return [{ ...emptyInvoice(sourceName, sourceName, format), missing: [...FIELD_ORDER], readError: 'arquivo binário' }];
  if (format === 'xml') return readXml(sourceName, text);
  if (format === 'csv') return readCsv(sourceName, text);
  return readText(sourceName, text);
}


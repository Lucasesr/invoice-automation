// Robô em lote: o mesmo motor da interface, sobre arquivos. Sem efeitos colaterais: quem chama grava.
// Idempotente: uma fatura já registrada no log (mesmo id) não é decidida de novo; uma fatura nova com a
// mesma chave de uma já paga vira duplicata, nunca um segundo pagamento.
import { readDocument } from './parsers.ts';
import { checkAll, docKey } from './engine.ts';
import { poTable } from './po.ts';
import { formatOf, LIMITS } from './limits.ts';
import { plainMoney } from './money.ts';
import { csvCell } from './export.ts';
import type { Checked, ExceptionCause, Invoice, LogEntry, PurchaseOrder } from './types.ts';

export const CAUSE_PT: Record<ExceptionCause, string> = {
  duplicate: 'Duplicada: já existe uma nota igual paga',
  po_missing: 'Sem número de pedido',
  po_unknown: 'Pedido não encontrado',
  supplier_diff: 'Fornecedor diferente do pedido',
  po_billed: 'Pedido já faturado por outra nota',
  amount_diff: 'Valor diferente do pedido',
  unreadable: 'Documento ilegível ou campo faltando',
};

export interface SourceFile { name: string; text: string }

export interface BatchResult {
  /** Todas as entradas do log (antigas + novas), na ordem de gravação. */
  entries: LogEntry[];
  /** Só as novas, para acrescentar ao log.jsonl. */
  added: LogEntry[];
  readyCsv: string;
  exceptionsCsv: string;
  skipped: string[];
}

export function parseLog(text: string): LogEntry[] {
  return text.split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l) as LogEntry);
}

function entryFor(inv: Invoice, c: Checked, key: string | undefined, at: string): LogEntry {
  const base = {
    at, invoiceId: inv.id, sourceName: inv.sourceName, docKey: key ?? '',
    supplier: inv.supplier?.value, number: inv.number?.value, date: inv.date?.value,
    po: inv.po?.value, totalCents: inv.total?.value,
  };
  if (c.decision.status === 'ready') return { ...base, outcome: 'ready', by: 'robot' };
  return { ...base, outcome: 'exception', by: 'robot', cause: c.decision.cause };
}

export function runBatch(files: SourceFile[], existingLog: string, at: string, pos: Map<string, PurchaseOrder> = poTable()): BatchResult {
  const previous = parseLog(existingLog);
  const doneIds = new Set(previous.map((e) => e.invoiceId));
  // Só o que já foi pago conta como histórico de duplicidade.
  const history = new Map<string, string>();
  const billed = new Map<string, string>();
  for (const e of previous) {
    if (e.outcome !== 'ready' && e.outcome !== 'approved') continue;
    if (e.docKey) history.set(e.docKey, e.invoiceId);
    if (e.po) billed.set(e.po.toUpperCase().replace(/\s+/g, ''), e.invoiceId);
  }

  const skipped: string[] = [];
  const invoices: Invoice[] = [];
  const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name)).slice(0, LIMITS.maxFiles);
  for (const f of ordered) {
    const format = formatOf(f.name);
    if (!format) { skipped.push(f.name); continue; }
    invoices.push(...readDocument(f.name, format, f.text));
  }
  const fresh = invoices.filter((inv) => !doneIds.has(inv.id));
  const checked = checkAll(fresh, pos, { history, billed });
  const added = checked.map((c) => entryFor(c.invoice, c, docKey(c.invoice), at));
  const entries = [...previous, ...added];
  return { entries, added, readyCsv: readyCsv(entries), exceptionsCsv: exceptionsCsv(entries), skipped };
}

/** Contas a pagar a partir do log inteiro. Mesmo log, mesmo CSV. */
export function readyCsv(entries: LogEntry[]): string {
  const lines = [['documento', 'fornecedor', 'numero', 'data', 'pedido', 'valor', 'decidido_por', 'motivo'].map(csvCell).join(';')];
  const paid = new Set<string>();
  for (const e of entries) {
    if (e.outcome !== 'ready' && e.outcome !== 'approved') continue;
    if (e.docKey && paid.has(e.docKey)) continue;
    if (e.docKey) paid.add(e.docKey);
    lines.push([e.sourceName, e.supplier ?? '', e.number ?? '', e.date ?? '', e.po ?? '',
      plainMoney(e.totalCents ?? 0, ','), e.by, e.reason ?? ''].map(csvCell).join(';'));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function exceptionsCsv(entries: LogEntry[]): string {
  const lines = [['documento', 'fornecedor', 'numero', 'data', 'pedido', 'valor', 'causa'].map(csvCell).join(';')];
  for (const e of entries) {
    if (e.outcome !== 'exception') continue;
    lines.push([e.sourceName, e.supplier ?? '', e.number ?? '', e.date ?? '', e.po ?? '',
      e.totalCents === undefined ? '' : plainMoney(e.totalCents, ','), e.cause ? CAUSE_PT[e.cause] : ''].map(csvCell).join(';'));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}


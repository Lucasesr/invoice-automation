// Motor de decisão: confere cada fatura com o pedido de compra e com as anteriores. Só regras fixas.
import { LIMITS } from './limits.ts';
import { keyPart, normalizeNumber } from './text.ts';
import type { Checked, Decision, Invoice, PurchaseOrder } from './types.ts';

/** Chave de duplicidade: fornecedor + número normalizados. Sem chave, não dá para checar duplicidade. */
export function docKey(inv: Invoice): string | undefined {
  if (!inv.supplier || !inv.number) return undefined;
  return `${keyPart(inv.supplier.value)}|${normalizeNumber(inv.number.value)}`;
}

export function poKey(inv: Invoice): string | undefined {
  return inv.po?.value.toUpperCase().replace(/\s+/g, '');
}

export interface CheckOptions {
  /** Chaves já pagas em execuções anteriores (robô): chave -> id da fatura que foi paga. */
  history?: Map<string, string>;
  /** Pedidos já faturados em execuções anteriores: número do pedido -> id da fatura. */
  billed?: Map<string, string>;
  /** Decisões de pessoas, por id de fatura. A aprovada ocupa o pedido; a rejeitada não ocupa nada. */
  overrides?: Map<string, 'approved' | 'rejected'>;
}

/**
 * Decide uma fatura. `seen` guarda as chaves já vistas nesta leva (ou no histórico); `billed`, os pedidos já faturados.
 * Os dois são atualizados. Cada pedido aceita uma fatura: a segunda vai para uma pessoa, mesmo com número novo.
 */
export function decide(inv: Invoice, pos: Map<string, PurchaseOrder>, seen: Map<string, string>, billed: Map<string, string> = new Map(), person?: 'approved' | 'rejected'): Decision {
  const missingNonPo = inv.missing.filter((f) => f !== 'po');
  if (inv.readError || missingNonPo.length) {
    return { status: 'exception', cause: 'unreadable', field: inv.readError ? undefined : missingNonPo[0] };
  }
  const key = docKey(inv);
  if (key) {
    const first = seen.get(key);
    if (first !== undefined && first !== inv.id) return { status: 'exception', cause: 'duplicate', duplicateOf: first };
    if (person !== 'rejected') seen.set(key, inv.id);
  }
  if (inv.missing.includes('po')) return { status: 'exception', cause: 'po_missing', field: 'po' };
  const po = pos.get(poKey(inv) ?? '');
  if (!po) return { status: 'exception', cause: 'po_unknown', field: 'po' };
  if (keyPart(po.supplier) !== keyPart(inv.supplier!.value)) {
    return { status: 'exception', cause: 'supplier_diff', field: 'supplier', expectedText: po.supplier };
  }
  const before = billed.get(po.po);
  if (before !== undefined && before !== inv.id) return { status: 'exception', cause: 'po_billed', field: 'po', duplicateOf: before };
  const found = inv.total!.value;
  if (Math.abs(found - po.totalCents) > LIMITS.toleranceCents) {
    return { status: 'exception', cause: 'amount_diff', field: 'total', expectedCents: po.totalCents, foundCents: found };
  }
  billed.set(po.po, inv.id);
  return { status: 'ready', by: 'robot' };
}

/** Confere uma leva inteira, em ordem. Determinístico: a mesma entrada dá sempre a mesma saída. */
export function checkAll(invoices: Invoice[], pos: Map<string, PurchaseOrder>, opts: CheckOptions = {}): Checked[] {
  const seen = new Map<string, string>(opts.history ?? []);
  const billed = new Map<string, string>(opts.billed ?? []);
  return invoices.map((invoice) => {
    const person = opts.overrides?.get(invoice.id);
    const decision = decide(invoice, pos, seen, billed, person);
    const po = pos.get(poKey(invoice) ?? '');
    if (person === 'approved' && po && !billed.has(po.po)) billed.set(po.po, invoice.id);
    return { invoice, decision };
  });
}

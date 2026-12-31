// Estado da demonstração. Tudo local: nada sai do navegador. Regras no motor compartilhado (../../shared).
import { reactive, computed } from 'vue';
import { readDocument, applyEdits } from '../../shared/parsers.ts';
import { checkAll } from '../../shared/engine.ts';
import { poTable } from '../../shared/po.ts';
import { formatOf, LIMITS } from '../../shared/limits.ts';
import { payablesCsv, type PayableRow } from '../../shared/export.ts';
import type { ExceptionCause, FieldName, Invoice, SourceFormat } from '../../shared/types.ts';
import { en, pt, type MessageKey } from './i18n.ts';

export type Lang = 'pt' | 'en';
export type Palette = 'navy-gold' | 'ice-gold';
export type Stage = '' | 'read' | 'match' | 'decide';
export type RowStatus = 'ready' | 'exception' | 'approved' | 'rejected';

export interface Doc {
  id: string;
  name: string;
  format: SourceFormat;
  origin: 'sample' | 'upload';
  text: string;
  original: string;
  processed: boolean;
  stage: Stage;
  invoices: Invoice[];
  /** Valores corrigidos pela pessoa, por id de fatura. */
  edits: Record<string, Partial<Record<FieldName, string>>>;
  overrides: Record<string, { status: 'approved' | 'rejected'; reason: string }>;
}

export interface Row {
  doc: Doc;
  invoice: Invoice;
  status: RowStatus;
  by: 'robot' | 'person';
  cause?: ExceptionCause;
  field?: FieldName;
  expectedCents?: number;
  foundCents?: number;
  duplicateOf?: string;
  expectedText?: string;
  reason?: string;
}

export interface LogEvent {
  seq: number;
  action: 'process' | 'recheck' | 'approve' | 'reject';
  invoiceId: string;
  name: string;
  status: RowStatus;
  by: 'robot' | 'person';
  cause?: ExceptionCause;
  reason?: string;
}

// Exemplos entram como texto bruto, lido com ?raw. Mesmos arquivos que o robô usa.
const raw = import.meta.glob('../../shared/samples/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

function sampleDocs(): Doc[] {
  return Object.keys(raw).sort().map((p) => {
    const name = p.split('/').pop()!;
    const format = formatOf(name)!;
    return makeDoc(name, format, raw[p]!, 'sample');
  });
}

function makeDoc(name: string, format: SourceFormat, text: string, origin: 'sample' | 'upload'): Doc {
  const id = `${origin}-${Math.random().toString(36).slice(2, 10)}`;
  return {
    id, name, format, origin, text, original: text, processed: false, stage: '',
    invoices: scoped(id, readDocument(name, format, text)), edits: {}, overrides: {},
  };
}

/** Ids de fatura ficam únicos na interface (dois arquivos podem ter o mesmo nome). */
function scoped(docId: string, invoices: Invoice[]): Invoice[] {
  return invoices.map((inv) => ({ ...inv, id: `${docId}|${inv.id}` }));
}

export const state = reactive({
  lang: 'pt' as Lang,
  palette: 'navy-gold' as Palette,
  docs: sampleDocs(),
  events: [] as LogEvent[],
  seq: 0,
  tab: 'inbox' as 'inbox' | 'ready' | 'log',
  selectedId: '' as string,
  selectedInvoiceId: '' as string,
  processing: false,
  progress: { n: 0, total: 0 },
  notice: '' as string,
  noticeKind: 'ok' as 'ok' | 'error',
});

export const dict = computed(() => (state.lang === 'en' ? en : pt));
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  let s: string = dict.value[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

const POS = poTable();

/** Faturas de documentos já processados, com correções aplicadas, e a decisão de cada uma. */
export const rows = computed<Row[]>(() => {
  const processed = state.docs.filter((d) => d.processed);
  const flat: { doc: Doc; invoice: Invoice }[] = [];
  for (const doc of processed) {
    for (const inv of doc.invoices) {
      const edits = doc.edits[inv.id];
      flat.push({ doc, invoice: edits ? applyEdits(inv, edits) : inv });
    }
  }
  const overrides = new Map(processed.flatMap((d) => Object.entries(d.overrides).map(([id, o]) => [id, o.status] as const)));
  const checked = checkAll(flat.map((f) => f.invoice), POS, { overrides });
  return checked.map((c, i) => {
    const { doc, invoice } = flat[i]!;
    const ov = doc.overrides[invoice.id];
    const base: Row = { doc, invoice, status: c.decision.status === 'ready' ? 'ready' : 'exception', by: 'robot' };
    if (c.decision.status === 'exception') {
      Object.assign(base, { cause: c.decision.cause, field: c.decision.field, expectedCents: c.decision.expectedCents, foundCents: c.decision.foundCents, duplicateOf: c.decision.duplicateOf, expectedText: c.decision.expectedText });
    }
    if (ov) return { ...base, status: ov.status, by: 'person', reason: ov.reason };
    return base;
  });
});

/** Nome do documento a partir do id de fatura (para "igual à nota: ..."). */
export function docNameOfId(id: string): string {
  const docId = id.split('|')[0];
  return state.docs.find((d) => d.id === docId)?.name ?? id;
}

export const counts = computed(() => {
  const r = rows.value;
  return {
    docs: r.length,
    auto: r.filter((x) => x.status === 'ready' && x.by === 'robot').length,
    person: r.filter((x) => x.status === 'exception').length,
    decided: r.filter((x) => x.by === 'person' && (x.status === 'approved' || x.status === 'rejected')).length,
    ready: r.filter((x) => x.status === 'ready' || x.status === 'approved').length,
  };
});

export const payables = computed<PayableRow[]>(() => {
  const out: PayableRow[] = [];
  for (const x of rows.value) {
    if (x.status !== 'ready' && x.status !== 'approved') continue;
    const inv = x.invoice;
    if (!inv.total || !inv.supplier || !inv.number) continue;
    out.push({
      document: x.invoice.id, supplier: inv.supplier.value, number: inv.number.value, date: inv.date?.value ?? '',
      po: inv.po?.value ?? '', totalCents: inv.total.value, by: x.by, reason: x.reason,
    });
  }
  return out;
});

export function exportPayables(): { blob: Blob; name: string } {
  const csv = payablesCsv(payables.value, state.lang);
  return { blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }), name: state.lang === 'pt' ? 'contas-a-pagar.csv' : 'payables.csv' };
}

function log(x: Row, action: LogEvent['action'], reason?: string): void {
  const by = action === 'process' ? 'robot' : 'person';
  state.events.push({ seq: ++state.seq, action, invoiceId: x.invoice.id, name: x.doc.name, status: x.status, by, cause: x.cause, reason });
}

function rowsOfDoc(doc: Doc): Row[] {
  return rows.value.filter((r) => r.doc.id === doc.id);
}

const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Processa todos os documentos pendentes, em ordem, com etapas curtas. */
export async function processAll(): Promise<void> {
  const pending = state.docs.filter((d) => !d.processed);
  if (!pending.length || state.processing) return;
  state.processing = true;
  state.progress = { n: 0, total: pending.length };
  for (const doc of pending) {
    state.progress.n++;
    for (const stage of ['read', 'match', 'decide'] as const) {
      doc.stage = stage;
      if (!reduced()) await sleep(60);
    }
    doc.stage = '';
    doc.processed = true;
    for (const x of rowsOfDoc(doc)) log(x, 'process');
  }
  state.processing = false;
  const c = counts.value;
  state.notice = t('processing_done', { ready: c.ready, person: c.person });
  state.noticeKind = 'ok';
}

/** Processa um documento (depois de editar o texto ou corrigir campos). */
export function processOne(doc: Doc): void {
  doc.invoices = scoped(doc.id, readDocument(doc.name, doc.format, doc.text));
  doc.edits = {};
  doc.overrides = {};
  doc.processed = true;
  for (const x of rowsOfDoc(doc)) log(x, 'process');
}

/** Corrige campos e confere de novo. Valores vazios voltam ao lido pelo robô. */
export function recheck(doc: Doc, inv: Invoice, values: Partial<Record<FieldName, string>>): void {
  doc.edits[inv.id] = { ...(doc.edits[inv.id] ?? {}), ...values };
  delete doc.overrides[inv.id];
  const x = rowsOfDoc(doc).find((r) => r.invoice.id === inv.id);
  if (x) log(x, 'recheck');
}

/** Sem fornecedor, número ou valor não há o que pagar: primeiro corrige-se o campo. */
export function payable(inv: Invoice): boolean {
  return !!inv.supplier && !!inv.number && !!inv.total;
}

export function approve(doc: Doc, inv: Invoice, reason: string): void {
  if (!payable(inv)) return;
  doc.overrides[inv.id] = { status: 'approved', reason: reason.trim() };
  const x = rowsOfDoc(doc).find((r) => r.invoice.id === inv.id);
  if (x) log(x, 'approve', reason.trim());
}

export function reject(doc: Doc, inv: Invoice, reason: string): void {
  doc.overrides[inv.id] = { status: 'rejected', reason: reason.trim() };
  const x = rowsOfDoc(doc).find((r) => r.invoice.id === inv.id);
  if (x) log(x, 'reject', reason.trim());
}

/** Editar o texto de um documento: ele volta a "aguardando" até ser processado de novo. */
export function editText(doc: Doc, text: string): void {
  doc.text = text;
  doc.invoices = scoped(doc.id, readDocument(doc.name, doc.format, text));
  doc.edits = {};
  doc.overrides = {};
  doc.processed = false;
}

export async function addFiles(files: File[]): Promise<void> {
  for (const f of files) {
    if (state.docs.length >= LIMITS.maxFiles) { setNotice(t('upload_too_many'), 'error'); return; }
    const format = formatOf(f.name);
    if (!format) { setNotice(t('upload_bad_type'), 'error'); continue; }
    if (f.size > LIMITS.maxBytes) { setNotice(t('upload_too_big'), 'error'); continue; }
    const text = await f.text();
    state.docs.push(makeDoc(f.name, format, text, 'upload'));
    setNotice(t('upload_done', { name: f.name }), 'ok');
  }
}

export function setNotice(msg: string, kind: 'ok' | 'error' = 'ok'): void {
  state.notice = msg;
  state.noticeKind = kind;
}

export function reset(): void {
  state.docs = sampleDocs();
  state.events = [];
  state.seq = 0;
  state.selectedId = '';
  state.selectedInvoiceId = '';
  state.tab = 'inbox';
  state.processing = false;
  state.notice = '';
}

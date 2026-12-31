// Tipos do motor. Valores monetários são inteiros em centavos; datas são ISO (AAAA-MM-DD).

export type SourceFormat = 'xml' | 'csv' | 'txt';

/** Campos que o motor precisa para decidir. */
export type FieldName = 'supplier' | 'number' | 'date' | 'po' | 'total';

/** Um campo extraído, com a linha de origem para destacar no documento. */
export interface Extracted<T> {
  value: T;
  /** Texto exato como apareceu no documento (ex.: "1.284,50"). */
  raw: string;
  /** Linha de 1 a N do arquivo original. */
  line: number;
}

/** Uma nota ou fatura lida de um documento. Um CSV com N linhas gera N invoices. */
export interface Invoice {
  /** Identificador estável: arquivo + linha do CSV, ou só o arquivo. */
  id: string;
  sourceName: string;
  format: SourceFormat;
  supplier?: Extracted<string>;
  number?: Extracted<string>;
  date?: Extracted<string>;
  po?: Extracted<string>;
  total?: Extracted<number>;
  /** Campos que não puderam ser lidos. */
  missing: FieldName[];
  /** Mensagem de leitura, quando o formato inteiro falhou (ex.: XML malformado). */
  readError?: string;
}

export type ExceptionCause =
  | 'duplicate'
  | 'po_missing'
  | 'po_unknown'
  | 'supplier_diff'
  | 'po_billed'
  | 'amount_diff'
  | 'unreadable';

export interface PurchaseOrder {
  po: string;
  supplier: string;
  totalCents: number;
}

export type Decision =
  | { status: 'ready'; by: 'robot' }
  | { status: 'exception'; cause: ExceptionCause; field?: FieldName; expectedCents?: number; foundCents?: number; duplicateOf?: string; expectedText?: string };

export interface Checked {
  invoice: Invoice;
  decision: Decision;
}

/** Entrada de log append-only. Uma linha por decisão. */
export interface LogEntry {
  at: string;
  invoiceId: string;
  sourceName: string;
  docKey: string;
  outcome: 'ready' | 'exception' | 'approved' | 'rejected';
  cause?: ExceptionCause;
  by: 'robot' | 'person';
  reason?: string;
  supplier?: string;
  number?: string;
  date?: string;
  po?: string;
  totalCents?: number;
}

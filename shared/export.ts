// Exportação CSV de contas a pagar. Protege contra injeção de fórmula e cita todo campo de texto.
import { plainMoney } from './money.ts';

export type Lang = 'pt' | 'en';

export interface PayableRow {
  document: string;
  supplier: string;
  number: string;
  date: string;
  po: string;
  totalCents: number;
  by: 'robot' | 'person';
  reason?: string;
}

/** Texto que começa com = + - @ TAB ou CR vira fórmula no Excel/Planilhas: prefixa com apóstrofo. */
export function guardFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function csvCell(value: string): string {
  return `"${guardFormula(value).replace(/"/g, '""')}"`;
}

export function payablesCsv(rows: PayableRow[], lang: Lang): string {
  const sep = lang === 'pt' ? ';' : ',';
  const decimal = lang === 'pt' ? ',' : '.';
  const header = lang === 'pt'
    ? ['documento', 'fornecedor', 'numero', 'data', 'pedido', 'valor', 'decidido_por', 'motivo']
    : ['document', 'supplier', 'number', 'date', 'po', 'amount', 'decided_by', 'reason'];
  const lines = [header.map(csvCell).join(sep)];
  for (const r of rows) {
    lines.push([r.document, r.supplier, r.number, r.date, r.po, plainMoney(r.totalCents, decimal), r.by, r.reason ?? '']
      .map(csvCell).join(sep));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

import { describe, expect, it } from 'vitest';
import { checkAll, docKey } from '../shared/engine.ts';
import { readDocument } from '../shared/parsers.ts';
import { poTable } from '../shared/po.ts';
import { payablesCsv, guardFormula, csvCell, type PayableRow } from '../shared/export.ts';
import type { Invoice } from '../shared/types.ts';

const xml = (number: string, po: string, total: string, supplier = 'Papelaria Horizonte', file = `${number}.xml`) =>
  readDocument(file, 'xml', `<invoice><supplier>${supplier}</supplier><number>${number}</number><date>2026-11-03</date><po>${po}</po><total>${total}</total></invoice>`)[0]!;

const pos = poTable();

describe('decisões', () => {
  it('confere com o pedido: pronta', () => {
    const [c] = checkAll([xml('1', 'PO-2001', '1284.50')], pos);
    expect(c!.decision).toEqual({ status: 'ready', by: 'robot' });
  });
  it('tolerância: diferença de até R$ 1,00 passa, acima não', () => {
    const [ok] = checkAll([xml('1', 'PO-2001', '1285.50')], pos);
    expect(ok!.decision.status).toBe('ready');
    const [bad] = checkAll([xml('2', 'PO-2001', '1285.51')], pos);
    expect(bad!.decision).toMatchObject({ cause: 'amount_diff', expectedCents: 128450, foundCents: 128551 });
  });
  it('pedido inexistente, pedido ausente e campo faltando', () => {
    const [unknown] = checkAll([xml('1', 'PO-9999', '1.00')], pos);
    expect(unknown!.decision).toMatchObject({ cause: 'po_unknown', field: 'po' });
    const [missing] = checkAll([readDocument('x.txt', 'txt', 'Fornecedor: A\nNúmero: 5\nData: 01/01/2026\nValor total: 1,00')[0]!], pos);
    expect(missing!.decision).toMatchObject({ cause: 'po_missing' });
    const [noTotal] = checkAll([readDocument('y.xml', 'xml', '<invoice><supplier>A</supplier><number>1</number><date>2026-01-01</date><po>PO-2001</po></invoice>')[0]!], pos);
    expect(noTotal!.decision).toMatchObject({ cause: 'unreadable', field: 'total' });
  });
  it('duplicata na mesma leva: a primeira ganha, a segunda vira duplicata', () => {
    const a = xml('1021', 'PO-2001', '1284.50', 'Papelaria Horizonte', 'a.xml');
    const b = readDocument('b.txt', 'txt', 'Fornecedor: papelaria  horizonte\nNúmero: 01021\nData: 03/11/2026\nPedido: PO-2001\nValor total: 1.284,50')[0]!;
    const [first, second] = checkAll([a, b], pos);
    expect(first!.decision.status).toBe('ready');
    expect(second!.decision).toMatchObject({ cause: 'duplicate', duplicateOf: 'a.xml' });
  });
  it('fornecedor diferente do dono do pedido vai para uma pessoa', () => {
    const [c] = checkAll([xml('1', 'PO-2001', '1284.50', 'Gráfica Santa Clara')], pos);
    expect(c!.decision).toMatchObject({ cause: 'supplier_diff', expectedText: 'Papelaria Horizonte' });
  });
  it('um pedido aceita uma nota só; a aprovada por uma pessoa ocupa o pedido e a rejeitada não', () => {
    const [a, b] = [xml('1', 'PO-2001', '1284.50'), xml('2', 'PO-2001', '1284.50')];
    expect(checkAll([a, b], pos)[1]!.decision).toMatchObject({ cause: 'po_billed', duplicateOf: '1.xml' });
    const wrong = xml('3', 'PO-2001', '9.00');
    expect(checkAll([wrong, b], pos)[1]!.decision.status).toBe('ready');
    expect(checkAll([wrong, b], pos, { overrides: new Map([[wrong.id, 'approved']]) })[1]!.decision).toMatchObject({ cause: 'po_billed' });
    expect(checkAll([wrong, b], pos, { overrides: new Map([[wrong.id, 'rejected']]) })[1]!.decision.status).toBe('ready');
  });
  it('chave de duplicidade ignora caixa, acento e zeros à esquerda', () => {
    const a = xml('0774', 'PO-1', '1,00', 'Gráfica Santa Clara');
    const b = xml('774', 'PO-1', '1,00', 'grafica santa clara');
    expect(docKey(a)).toBe(docKey(b));
  });
  it('histórico de pagamentos anteriores bloqueia a repetição', () => {
    const inv = xml('9', 'PO-2001', '1284.50');
    const [c] = checkAll([inv], pos, { history: new Map([[docKey(inv)!, 'antigo.xml']]) });
    expect(c!.decision).toMatchObject({ cause: 'duplicate', duplicateOf: 'antigo.xml' });
  });
  it('a mesma leva dá sempre o mesmo resultado (determinística)', () => {
    const invs = [xml('1', 'PO-2001', '1284.50'), xml('2', 'PO-2002', '1.00')];
    expect(checkAll(invs, pos)).toEqual(checkAll(invs, pos));
  });
  it('fatura sem chave (sem fornecedor) não é checada por duplicidade e segue para o pedido', () => {
    const inv: Invoice = { id: 'z', sourceName: 'z', format: 'txt', missing: ['supplier'], total: { value: 100, raw: '1', line: 1 } };
    expect(docKey(inv)).toBeUndefined();
  });
});

describe('exportação CSV', () => {
  const row: PayableRow = { document: 'a.xml', supplier: 'Papelaria', number: '1021', date: '2026-11-03', po: 'PO-2001', totalCents: 128450, by: 'robot' };
  it('usa ponto e vírgula e vírgula decimal em pt, e vírgula com ponto em en', () => {
    const pt = payablesCsv([row], 'pt');
    expect(pt).toContain('"documento";"fornecedor"');
    expect(pt).toContain('"1284,50"');
    const en = payablesCsv([row], 'en');
    expect(en).toContain('"document","supplier"');
    expect(en).toContain('"1284.50"');
    expect(pt.startsWith('\uFEFF')).toBe(true);
  });
  it('protege contra injeção de fórmula', () => {
    expect(guardFormula('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(guardFormula('+1')).toBe("'+1");
    expect(guardFormula('-2')).toBe("'-2");
    expect(guardFormula('@SUM')).toBe("'@SUM");
    expect(guardFormula('\tcmd')).toBe("'\tcmd");
    expect(guardFormula('normal')).toBe('normal');
  });
  it('escapa aspas e cita o campo, mesmo com ponto e vírgula dentro', () => {
    expect(csvCell('diz "oi"; tchau')).toBe('"diz ""oi""; tchau"');
    const csv = payablesCsv([{ ...row, reason: '=2+2' }], 'pt');
    expect(csv).toContain(`"'=2+2"`);
  });
});

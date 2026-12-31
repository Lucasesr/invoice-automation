import { describe, expect, it } from 'vitest';
import { readCsv, readText, readXml, splitCsvLine, applyEdits, readDocument } from '../shared/parsers.ts';

describe('CSV', () => {
  it('cada linha vira uma fatura, com número da linha do arquivo', () => {
    const csv = 'numero;fornecedor;data;pedido;valor\n774;Limpa Forte;05/11/2026;PO-2003;890,00\n\n775;Limpa Forte;05/11/2026;PO-2004;1.240,00\n';
    const invs = readCsv('lote.csv', csv);
    expect(invs.map((i) => i.id)).toEqual(['lote.csv#2', 'lote.csv#4']);
    expect(invs[1]!.total!.value).toBe(124000);
    expect(invs[1]!.total!.line).toBe(4);
  });
  it('aceita vírgula como separador quando o cabeçalho usa vírgula', () => {
    const [inv] = readCsv('a.csv', 'numero,fornecedor,pedido,valor\n10,"Acme, Ltda",PO-1,12.5');
    expect(inv!.supplier!.value).toBe('Acme, Ltda');
    expect(inv!.total!.value).toBe(1250);
  });
  it('aspas: "" dentro de campo e aspas não fechadas', () => {
    expect(splitCsvLine('a;"b ""c"" d";e', ';')).toEqual(['a', 'b "c" d', 'e']);
    expect(splitCsvLine('a;"b', ';')).toBeNull();
    const invs = readCsv('a.csv', 'numero;valor\n1;"10,00\n');
    expect(invs[0]!.readError).toMatch(/aspas/);
  });
  it('cabeçalho sem coluna obrigatória é erro de arquivo inteiro', () => {
    const [inv] = readCsv('a.csv', 'fornecedor;data\nX;01/01/2026');
    expect(inv!.readError).toMatch(/número|numero|number/i);
  });
  it('mais de 200 linhas é recusado', () => {
    const rows = Array.from({ length: 201 }, (_, i) => `${i};X;PO-1;1,00`).join('\n');
    const [inv] = readCsv('a.csv', `numero;fornecedor;pedido;valor\n${rows}`);
    expect(inv!.readError).toMatch(/200/);
  });
});

describe('texto de e-mail', () => {
  it('lê rótulos em português e inglês, sem acento e com acento', () => {
    const txt = 'Assunto: x\nFornecedor: Gráfica Santa Clara\nNúmero: 3321\nData: 03/11/2026\nPedido: PO-2005\nValor total: R$ 2.100,00';
    const [inv] = readText('g.txt', txt);
    expect(inv!.number!.value).toBe('3321');
    expect(inv!.total!.value).toBe(210000);
    expect(inv!.missing).toEqual([]);
    const [en] = readText('e.txt', 'Supplier: ACME\nNumber: 9\nDate: 2026-01-02\nPO: PO-1\nTotal: 1.00');
    expect(en!.total!.value).toBe(100);
  });
  it('sem nenhum campo conhecido é ilegível', () => {
    const [inv] = readText('x.txt', 'Olá, tudo bem?');
    expect(inv!.readError).toMatch(/nenhum campo/);
  });
});

describe('XML de fatura', () => {
  it('campo com valor inválido vai para faltando', () => {
    const [inv] = readXml('n.xml', '<invoice><supplier>A</supplier><number>1</number><date>2026-02-30</date><po>PO-1</po><total>1.234</total></invoice>');
    expect(inv!.missing.sort()).toEqual(['date', 'total']);
  });
  it('aceita ponto decimal no XML', () => {
    const [inv] = readXml('n.xml', '<invoice><supplier>A</supplier><number>1</number><date>2026-02-01</date><po>PO-1</po><total>1284.50</total></invoice>');
    expect(inv!.total!.value).toBe(128450);
    expect(inv!.total!.raw).toBe('1284.50');
  });
});

describe('edições da pessoa', () => {
  it('reaplica correções com as mesmas regras de leitura', () => {
    const [inv] = readText('x.txt', 'Fornecedor: A\nNúmero: 1\nData: 01/01/2026\nPedido: PO-1\nValor total: 10,00');
    const fixed = applyEdits(inv!, { total: '12,50', po: 'po-2' });
    expect(fixed.total!.value).toBe(1250);
    expect(fixed.po!.value).toBe('po-2');
    const broken = applyEdits(inv!, { total: 'dez' });
    expect(broken.missing).toContain('total');
  });
  it('readDocument despacha pelo formato', () => {
    expect(readDocument('a.csv', 'csv', 'numero;valor\n1;2,00')[0]!.format).toBe('csv');
  });
});

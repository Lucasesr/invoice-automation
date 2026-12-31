import { describe, expect, it } from 'vitest';
import { parseXml, XmlError } from '../shared/xml.ts';
import { readDocument } from '../shared/parsers.ts';

const ok = `<?xml version="1.0"?>\n<invoice>\n  <supplier>Vale &amp; Cia</supplier>\n  <total>10.00</total>\n</invoice>`;

describe('leitor XML seguro', () => {
  it('lê elementos, decodifica entidades padrão e guarda a linha', () => {
    const root = parseXml(ok);
    expect(root.name).toBe('invoice');
    expect(root.children[0]!.text).toBe('Vale & Cia');
    expect(root.children[1]!.line).toBe(4);
  });
  it('rejeita DTD e ENTITY (ataque de entidade externa)', () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE invoice [<!ENTITY x SYSTEM "file:///etc/passwd">]><invoice><supplier>&x;</supplier></invoice>`;
    expect(() => parseXml(xxe)).toThrow(XmlError);
    expect(() => parseXml('<!DOCTYPE a><a/>')).toThrow(/DTD/);
  });
  it('rejeita entidade desconhecida e & solto', () => {
    expect(() => parseXml('<invoice><supplier>&nbsp;</supplier></invoice>')).toThrow(XmlError);
    expect(() => parseXml('<invoice><supplier>A & B</supplier></invoice>')).toThrow(XmlError);
  });
  it('rejeita XML malformado, atributos, fechamento errado e profundidade', () => {
    expect(() => parseXml('<invoice><total>1</invoice>')).toThrow(XmlError);
    expect(() => parseXml('<invoice id="1"></invoice>')).toThrow(XmlError);
    expect(() => parseXml('<a></a><b></b>')).toThrow(/raiz/);
    expect(() => parseXml('<a><b><c><d></d></c></b></a>', 3)).toThrow(/aninhado/);
  });
  it('converte falha de leitura em documento ilegível, sem lançar', () => {
    const [inv] = readDocument('x.xml', 'xml', '<invoice><total>');
    expect(inv!.readError).toBeTruthy();
    expect(inv!.missing.length).toBeGreaterThan(0);
  });
  it('documento XML que não é <invoice> é ilegível', () => {
    const [inv] = readDocument('x.xml', 'xml', '<nota></nota>');
    expect(inv!.readError).toMatch(/invoice/);
  });
});

describe('limites de entrada', () => {
  it('arquivo acima de 256 KB não é lido', () => {
    const big = 'a'.repeat(256 * 1024 + 1);
    const [inv] = readDocument('big.txt', 'txt', big);
    expect(inv!.readError).toMatch(/256 KB/);
  });
  it('texto com byte nulo é tratado como binário', () => {
    const [inv] = readDocument('b.csv', 'csv', 'a\u0000b');
    expect(inv!.readError).toMatch(/binário/);
  });
});

// Leitor XML pequeno e seguro, sem dependências, igual no navegador e no Node.
// Aceita só o necessário para o formato simples de fatura: elementos com texto, sem atributos, sem DTD,
// sem entidades externas e sem CDATA. Qualquer outra coisa é erro, nunca é "ignorada em silêncio".

export interface XmlNode {
  name: string;
  text: string;
  children: XmlNode[];
  line: number;
}

export class XmlError extends Error {}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(raw: string, line: number): string {
  // Uma passada só: o texto decodificado nunca é decodificado de novo.
  return raw.replace(/&([^;\s&]{1,10});|&/g, (match: string, ent: string | undefined) => {
    if (ent === undefined) throw new XmlError(`"&" solto na linha ${line}`);
    if (ENTITIES[ent] !== undefined) return ENTITIES[ent]!;
    const num = /^#(x[0-9a-fA-F]+|\d+)$/.exec(ent);
    if (num) {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      if (code > 0 && code <= 0x10ffff) return String.fromCodePoint(code);
    }
    throw new XmlError(`entidade não aceita na linha ${line}`);
  });
}

export function parseXml(source: string, maxDepth = 8): XmlNode {
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
  if (/<!\s*(DOCTYPE|ENTITY)/i.test(source)) throw new XmlError('DTD e entidades não são aceitos');
  const lineAt = (idx: number) => source.slice(0, idx).split('\n').length;
  const token = /<\?xml[^>]*\?>|<!--[\s\S]*?-->|<(\/?)([A-Za-z_][\w.-]*)\s*(\/?)>|([^<]+)/y;
  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;
  let pos = 0;
  let sawDeclaration = false;
  while (pos < source.length) {
    token.lastIndex = pos;
    const m = token.exec(source);
    if (!m) {
      const line = lineAt(pos);
      throw new XmlError(`trecho inválido na linha ${line}`);
    }
    const start = pos;
    pos = token.lastIndex;
    if (m[0].startsWith('<?xml')) {
      if (sawDeclaration || root || start !== 0) throw new XmlError('declaração XML fora do início');
      sawDeclaration = true;
    } else if (m[0].startsWith('<!--')) {
      continue;
    } else if (m[4] !== undefined) {
      const text = m[4];
      if (!stack.length) {
        if (text.trim()) throw new XmlError('texto fora do elemento raiz');
        continue;
      }
      const top = stack[stack.length - 1]!;
      top.text += decode(text, lineAt(start));
    } else {
      const closing = m[1] === '/';
      const name = m[2]!;
      const selfClosing = m[3] === '/';
      const line = lineAt(start);
      if (closing) {
        const top = stack.pop();
        if (!top || top.name !== name) throw new XmlError(`fechamento inesperado </${name}> na linha ${line}`);
        continue;
      }
      if (root && !stack.length) throw new XmlError('mais de um elemento raiz');
      if (stack.length + 1 > maxDepth) throw new XmlError('documento muito aninhado');
      const node: XmlNode = { name, text: '', children: [], line };
      if (stack.length) stack[stack.length - 1]!.children.push(node);
      else root = node;
      if (!selfClosing) stack.push(node);
    }
  }
  if (stack.length) throw new XmlError(`elemento <${stack[stack.length - 1]!.name}> não fechado`);
  if (!root) throw new XmlError('documento vazio');
  return root;
}

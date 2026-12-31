// Dinheiro em centavos inteiros. Aceita "1.284,50", "1284.50", "1,284.50", "R$ 2.100,00", "1234,5".
// Ambiguidade (ponto com exatamente 3 casas: "1.234") não é adivinhada: vira erro e o documento vai para uma pessoa.

const DIGITS = /^\d+$/;

export function parseMoney(input: string): { ok: true; cents: number } | { ok: false; error: string } {
  let s = input.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!s) return { ok: false, error: 'vazio' };
  if (!/^[\d.,-]+$/.test(s)) return { ok: false, error: 'caracteres inválidos' };
  let negative = false;
  if (s.startsWith('-')) { negative = true; s = s.slice(1); }
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let intPart: string;
  let fracPart = '';
  if (lastComma >= 0 && lastDot >= 0) {
    // Os dois separadores: o último é o decimal, o outro é milhar.
    const dec = lastComma > lastDot ? ',' : '.';
    const thou = dec === ',' ? '.' : ',';
    if (s.split(dec).length !== 2) return { ok: false, error: 'separadores inconsistentes' };
    intPart = s.slice(0, s.lastIndexOf(dec)).split(thou).join('');
    fracPart = s.slice(s.lastIndexOf(dec) + 1);
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.';
    const parts = s.split(sep);
    if (parts.length > 2) {
      // Só milhares ("1.284.500"): sem centavos.
      if (parts.slice(1).some((p) => p.length !== 3)) return { ok: false, error: 'milhar inválido' };
      intPart = parts.join('');
    } else {
      const [a, b] = parts as [string, string];
      if (b.length === 3 && sep === '.') return { ok: false, error: 'ambíguo: ponto com três casas' };
      if (b.length === 3 && sep === ',') intPart = a + b; // "1,234" sem centavos: milhar
      else { intPart = a; fracPart = b; }
    }
  } else {
    intPart = s;
  }
  if (!DIGITS.test(intPart || '0') || (fracPart && !DIGITS.test(fracPart))) return { ok: false, error: 'número inválido' };
  if (fracPart.length > 2) return { ok: false, error: 'mais de duas casas decimais' };
  const cents = Number(intPart || '0') * 100 + Number((fracPart + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return { ok: false, error: 'valor grande demais' };
  return { ok: true, cents: negative ? -cents : cents };
}

/** Formata centavos para exibição. locale 'pt-BR' ou 'en-US'. Só para mostrar, nunca para comparar. */
export function formatMoney(cents: number, locale: 'pt-BR' | 'en-US'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: locale === 'pt-BR' ? 'BRL' : 'USD' }).format(cents / 100);
}

/** Número puro com duas casas e o separador do idioma (para CSV). */
export function plainMoney(cents: number, decimal: ',' | '.'): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString();
  return `${sign}${whole}${decimal}${String(abs % 100).padStart(2, '0')}`;
}

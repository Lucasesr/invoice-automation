// Datas viajam como ISO (AAAA-MM-DD). Aceita DD/MM/AAAA e AAAA-MM-DD; o resto é erro.

export function parseDate(input: string): { ok: true; iso: string } | { ok: false } {
  const s = input.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  let y: number, mo: number, d: number;
  if (m) { y = +m[1]!; mo = +m[2]!; d = +m[3]!; }
  else {
    m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
    if (!m) return { ok: false };
    d = +m[1]!; mo = +m[2]!; y = +m[3]!;
  }
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return { ok: false };
  return { ok: true, iso: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
}

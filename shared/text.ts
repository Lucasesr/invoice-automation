// Normalização para comparar rótulos e nomes: sem acento, minúsculo, só letras e dígitos.
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function keyPart(s: string): string {
  return fold(s).replace(/[^a-z0-9]/g, '');
}

/** Número de documento: sem zeros à esquerda, sem pontuação, maiúsculo. "NF-0774" e "774" viram "774". */
export function normalizeNumber(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+(?=\d)/, '');
}

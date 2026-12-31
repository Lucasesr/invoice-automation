// Limites de entrada. Valem para o upload no navegador e para o robô.
export const LIMITS = {
  maxBytes: 256 * 1024,
  maxRowsPerCsv: 200,
  maxDepth: 8,
  maxFiles: 50,
  allowedExtensions: ['xml', 'csv', 'txt'] as const,
  /** Tolerância de valor em centavos (R$ 1,00). Diferença maior que isso vira exceção. */
  toleranceCents: 100,
  reasonMinLength: 3,
};

export function formatOf(name: string): 'xml' | 'csv' | 'txt' | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return (LIMITS.allowedExtensions as readonly string[]).includes(ext) ? (ext as 'xml' | 'csv' | 'txt') : null;
}

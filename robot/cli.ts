// pnpm robot <pasta-de-entrada> <pasta-de-saida>
// Lê XML, CSV e TXT da entrada (não recursivo). Grava ready.csv, exceptions.csv e log.jsonl na saída.
// Não apaga nem move arquivos de entrada. Rodar de novo com os mesmos arquivos não muda nada.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, appendFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { runBatch, parseLog } from '../shared/robot.ts';
import { LIMITS, formatOf } from '../shared/limits.ts';

function main(argv: string[]): number {
  const [input, output] = argv;
  if (!input || !output) {
    console.error('uso: pnpm robot <pasta-de-entrada> <pasta-de-saida>');
    return 2;
  }
  const inDir = path.resolve(input);
  const outDir = path.resolve(output);
  if (!existsSync(inDir) || !statSync(inDir).isDirectory()) { console.error(`entrada não é uma pasta: ${inDir}`); return 2; }
  if (inDir === outDir) { console.error('a saída não pode ser a mesma pasta da entrada'); return 2; }
  mkdirSync(outDir, { recursive: true });

  const files = readdirSync(inDir, { withFileTypes: true })
    .filter((d) => d.isFile() && formatOf(d.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((d) => {
      const full = path.join(inDir, d.name);
      const size = statSync(full).size;
      // Arquivo acima do limite não é lido: vira documento ilegível com o motivo.
      return { name: d.name, text: size > LIMITS.maxBytes ? 'x'.repeat(LIMITS.maxBytes + 1) : readFileSync(full, 'utf8') };
    });

  const logPath = path.join(outDir, 'log.jsonl');
  const existing = existsSync(logPath) ? readFileSync(logPath, 'utf8') : '';
  const result = runBatch(files, existing, new Date().toISOString());

  if (result.added.length) appendFileSync(logPath, result.added.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf8');
  writeFileSync(path.join(outDir, 'ready.csv'), result.readyCsv, 'utf8');
  writeFileSync(path.join(outDir, 'exceptions.csv'), result.exceptionsCsv, 'utf8');

  const all = parseLog(readFileSync(logPath, 'utf8').length ? readFileSync(logPath, 'utf8') : '');
  const ready = all.filter((e) => e.outcome === 'ready').length;
  const exc = all.filter((e) => e.outcome === 'exception').length;
  console.log(`arquivos lidos: ${files.length}${result.skipped.length ? `, ignorados: ${result.skipped.join(', ')}` : ''}`);
  console.log(`novas decisões nesta execução: ${result.added.length}`);
  console.log(`no log: ${ready} prontas para pagar, ${exc} para uma pessoa`);
  console.log(`saída em ${outDir}`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));

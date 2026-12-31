import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBatch, parseLog } from '../shared/robot.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const samplesDir = path.join(root, 'shared', 'samples');
const samples = readdirSync(samplesDir).map((name) => ({ name, text: readFileSync(path.join(samplesDir, name), 'utf8') }));
const T = '2026-12-31T00:00:00.000Z';

describe('robô: lógica pura', () => {
  it('amostras: 8 prontas e 6 para uma pessoa, com as causas certas', () => {
    const r = runBatch(samples, '', T);
    expect(r.added.filter((e) => e.outcome === 'ready')).toHaveLength(8);
    expect(r.added.filter((e) => e.outcome === 'exception').map((e) => e.cause).sort())
      .toEqual(['amount_diff', 'duplicate', 'po_billed', 'po_missing', 'po_unknown', 'unreadable']);
  });

  it('idempotente: rodar de novo com os mesmos arquivos não grava nada', () => {
    const first = runBatch(samples, '', T);
    const logText = first.entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const second = runBatch(samples, logText, T);
    expect(second.added).toEqual([]);
    expect(second.readyCsv).toBe(first.readyCsv);
    expect(second.exceptionsCsv).toBe(first.exceptionsCsv);
  });

  it('documento já pago em execução anterior, com outro nome, vira duplicata e não é paga de novo', () => {
    const first = runBatch(samples.filter((s) => s.name === '01-nota-papelaria.xml'), '', T);
    expect(first.added[0]!.outcome).toBe('ready');
    const logText = first.entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const reenviada = { name: 'nova-entrega.xml', text: samples.find((s) => s.name === '01-nota-papelaria.xml')!.text };
    const again = runBatch([reenviada], logText, T);
    expect(again.added[0]).toMatchObject({ outcome: 'exception', cause: 'duplicate' });
    expect(again.readyCsv.trim().split('\r\n').length).toBe(2); // cabeçalho + 1 pagamento
  });

  it('pedido já pago em execução anterior não é pago de novo por uma nota com outro número', () => {
    const first = runBatch(samples.filter((s) => s.name === '01-nota-papelaria.xml'), '', T);
    const logText = first.entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const outra = { name: 'outra.xml', text: samples.find((s) => s.name === '01-nota-papelaria.xml')!.text.replace('1021', '5555') };
    expect(runBatch([outra], logText, T).added[0]).toMatchObject({ outcome: 'exception', cause: 'po_billed' });
  });

  it('ignora arquivos de tipo não aceito e reporta', () => {
    const r = runBatch([{ name: 'foto.png', text: 'x' }, ...samples.slice(0, 1)], '', T);
    expect(r.skipped).toEqual(['foto.png']);
    expect(parseLog(JSON.stringify(r.entries[0]))).toHaveLength(1);
  });
});

describe('robô: CLI', () => {
  it('lê a entrada, grava as três saídas, não mexe na entrada e é idempotente', () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'inv-robot-'));
    try {
    const input = path.join(tmp, 'entrada');
    const output = path.join(tmp, 'saida');
    mkdirSync(input);
    for (const s of samples) writeFileSync(path.join(input, s.name), s.text);
    const before = readdirSync(input).map((n) => [n, statSync(path.join(input, n)).size, readFileSync(path.join(input, n), 'utf8')]);
    const run = () => execFileSync(path.join(root, 'node_modules', '.bin', 'tsx'), [path.join(root, 'robot', 'cli.ts'), input, output], { encoding: 'utf8' });
    const out1 = run();
    expect(out1).toContain('8 prontas para pagar, 6 para uma pessoa');
    for (const f of ['ready.csv', 'exceptions.csv', 'log.jsonl']) expect(existsSync(path.join(output, f))).toBe(true);
    const ready1 = readFileSync(path.join(output, 'ready.csv'), 'utf8');
    const log1 = readFileSync(path.join(output, 'log.jsonl'), 'utf8');
    const out2 = run();
    expect(out2).toContain('novas decisões nesta execução: 0');
    expect(readFileSync(path.join(output, 'ready.csv'), 'utf8')).toBe(ready1);
    expect(readFileSync(path.join(output, 'log.jsonl'), 'utf8')).toBe(log1);
    const after = readdirSync(input).map((n) => [n, statSync(path.join(input, n)).size, readFileSync(path.join(input, n), 'utf8')]);
    expect(after).toEqual(before);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('recusa saída igual à entrada', () => {
    expect(() => execFileSync(path.join(root, 'node_modules', '.bin', 'tsx'), [path.join(root, 'robot', 'cli.ts'), samplesDir, samplesDir], { stdio: 'pipe' })).toThrow();
  });
});

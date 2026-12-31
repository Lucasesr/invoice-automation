import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE = '/demos/invoice-automation/';
const PT = `${BASE}?lang=pt&palette=navy-gold`;
const EN = `${BASE}?lang=en&palette=navy-gold`;

// Erros de página, 404 e erros de console derrubam o teste.
test.beforeEach(async ({ page }) => {
  const problems: string[] = [];
  (page as unknown as { __p: string[] }).__p = problems;
  page.on('response', (r) => { if (r.status() === 404) problems.push(`404 ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
});
test.afterEach(async ({ page }) => {
  const problems = (page as unknown as { __p: string[] }).__p;
  expect(problems, problems.join('\n')).toEqual([]);
});

const counts = (page: Page) => ({
  docs: page.locator('[data-count=docs]'),
  auto: page.locator('[data-count=auto]'),
  person: page.locator('[data-count=person]'),
  decided: page.locator('[data-count=decided]'),
});
const docButton = (page: Page, name: string) => page.locator(`button.doc[data-doc="${name}"]`);

async function processAll(page: Page) {
  await page.getByRole('button', { name: 'Processar documentos' }).click();
  await expect(page.getByRole('status')).toContainText('Concluído', { timeout: 20_000 });
}

test('fluxo principal em pt: processa, aprova com motivo e registra', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(PT);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contas a pagar');
  await expect(page.getByText('Demonstração com dados fictícios')).toBeVisible();
  await processAll(page);
  await expect(counts(page).docs).toHaveText('14');
  await expect(counts(page).auto).toHaveText('8');
  await expect(counts(page).person).toHaveText('6');

  await docButton(page, '04-email-grafica.txt').click();
  const card = page.locator('article[data-cause="amount_diff"]');
  await expect(card).toContainText('Precisa de uma pessoa');
  await expect(card.locator('table.compare')).toContainText('R$ 2.150,00');
  await card.getByText('Aprovar mesmo assim').click();
  await card.locator('textarea').fill('Valor combinado por telefone com o fornecedor');
  await card.getByRole('button', { name: 'Aprovar com motivo' }).click();
  await expect(card).toHaveAttribute('data-status', 'approved');
  await expect(counts(page).decided).toHaveText('1');
  await expect(card).toBeFocused();

  await page.getByRole('tab', { name: /Registro/ }).click();
  await expect(page.locator('ol.log')).toContainText('Pessoa: aprovada');
  await expect(page.locator('ol.log')).toContainText('Valor combinado por telefone');
});

test('aprovação sem motivo é bloqueada com erro acessível', async ({ page }) => {
  await page.goto(PT);
  await processAll(page);
  await docButton(page, '04-email-grafica.txt').click();
  const card = page.locator('article[data-cause="amount_diff"]');
  await card.getByText('Aprovar mesmo assim').click();
  await card.getByRole('button', { name: 'Aprovar com motivo' }).click();
  await expect(card.getByRole('alert')).toContainText('pelo menos 3 caracteres');
  await expect(card).toHaveAttribute('data-status', 'exception');
});

test('corrigir campo e conferir de novo (CSV, linha sem pedido conhecido)', async ({ page }) => {
  await page.goto(PT);
  await processAll(page);
  await docButton(page, '03-lote-novembro.csv').click();
  const card = page.locator('article', { hasText: 'Número 776' });
  await expect(card).toContainText('não existe na tabela de pedidos');
  await card.getByText('Corrigir campos').click();
  await card.locator('input[name=po]').fill('PO-2010');
  await card.getByRole('button', { name: 'Conferir de novo' }).click();
  await expect(card).toHaveAttribute('data-status', 'ready');
  await expect(counts(page).person).toHaveText('5');
  await expect(page.getByRole('status')).toContainText('Conferido de novo: Pronta');
});

test('pedido cobrado duas vezes: mostra qual nota já o usou', async ({ page }) => {
  await page.goto(PT);
  await processAll(page);
  await docButton(page, '06-nota-limpa-forte.xml').click();
  const card = page.locator('article[data-cause="po_billed"]');
  await expect(card).toContainText('já foi cobrado em outra nota');
  await expect(card.locator('table.compare')).toContainText('PO-2004 já usado em 03-lote-novembro.csv');
});

test('nota sem valor não pode ser aprovada até ser corrigida, e então entra na lista', async ({ page }) => {
  await page.goto(PT);
  await processAll(page);
  await docButton(page, '08-nota-consultoria.xml').click();
  const card = page.locator('article', { hasText: 'Número 2290' });
  await expect(card.locator('summary')).toHaveText(['Corrigir campos', 'Rejeitar']);
  await card.locator('summary', { hasText: 'Rejeitar' }).click();
  await expect(card.locator('[data-blocked]')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Aprovar com motivo' })).toHaveCount(0);
  await card.locator('summary', { hasText: 'Corrigir campos' }).click();
  await card.locator('input[name=total]').fill('1.500,00');
  await card.getByRole('button', { name: 'Conferir de novo' }).click();
  await expect(card).toHaveAttribute('data-status', 'ready');
  await page.getByRole('tab', { name: /Prontas para pagar/ }).click();
  await expect(page.locator('main')).toContainText('2290');
});

test('o próprio arquivo é lido e processado no navegador', async ({ page }) => {
  await page.goto(PT);
  await processAll(page);
  await page.locator('input[type=file]').setInputFiles({
    name: 'minha-nota.xml',
    mimeType: 'text/xml',
    buffer: Buffer.from('<invoice><supplier>Papelaria Horizonte</supplier><number>1099</number><date>2026-12-01</date><po>PO-2013</po><total>310.00</total></invoice>'),
  });
  await expect(docButton(page, 'minha-nota.xml')).toBeVisible();
  await page.getByRole('button', { name: 'Processar documentos' }).click();
  await expect(counts(page).docs).toHaveText('15');
  await docButton(page, 'minha-nota.xml').click();
  await expect(page.locator('article[data-status=ready]')).toContainText('Pronta');
});

test('arquivo não aceito e arquivo grande são recusados com aviso', async ({ page }) => {
  await page.goto(PT);
  await page.locator('input[type=file]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.getByRole('status')).toContainText('Tipo não aceito');
  await page.locator('input[type=file]').setInputFiles({ name: 'grande.txt', mimeType: 'text/plain', buffer: Buffer.alloc(256 * 1024 + 10, 97) });
  await expect(page.getByRole('status')).toContainText('256 KB');
  await expect(counts(page).docs).toHaveText("0");
});

test('recomeçar volta à demonstração', async ({ page }) => {
  await page.goto(PT);
  await processAll(page);
  await page.getByRole('button', { name: 'Recomeçar' }).click();
  await expect(counts(page).docs).toHaveText('0');
  await expect(counts(page).auto).toHaveText('0');
  await expect(docButton(page, '01-nota-papelaria.xml')).toHaveAttribute('data-status', 'pending');
});

test('exporta contas a pagar em CSV com ponto e vírgula', async ({ page }) => {
  await page.goto(PT);
  await processAll(page);
  await page.getByRole('tab', { name: /Prontas para pagar/ }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()]);
  expect(download.suggestedFilename()).toBe('contas-a-pagar.csv');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  expect(text.startsWith('\uFEFF"documento";"fornecedor"')).toBe(true);
  expect(text).toContain('"1284,50"');
  expect(text.replace('\uFEFF', '').split('\r\n').filter((l) => l.startsWith('"')).length).toBe(9); // cabeçalho + 8 prontas
});

test('fluxo em inglês', async ({ page }) => {
  await page.goto(EN);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accounts payable');
  await page.getByRole('button', { name: 'Process documents' }).click();
  await expect(page.getByRole('status')).toContainText('Done:', { timeout: 20_000 });
  await expect(page.getByRole('link', { name: 'I want something like this' })).toHaveAttribute('href', '/en/#contact');
  await expect(page.getByRole('link', { name: 'Back to portfolio' }).first()).toHaveAttribute('href', '/en/');
});

test('links: voltar ao portfólio e "Quero algo parecido" em pt', async ({ page }) => {
  await page.goto(PT);
  await expect(page.getByRole('link', { name: 'Voltar ao portfólio' }).first()).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'Quero algo parecido' })).toHaveAttribute('href', '/#contact');
});

test('teclado: abas e botões alcançáveis, sem overflow em 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(PT);
  await processAll(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const small = await page.locator('button, a, input[type=file]').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 44 && !e.classList.contains('sr')).length);
  expect(small).toBe(0);
  await page.getByRole('tab', { name: /Registro/ }).click();
  await expect(page.getByRole('heading', { name: 'Registro de decisões' })).toBeVisible();
});

test('360 px: decisão e campos continuam legíveis e sem rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(EN);
  await page.getByRole('button', { name: 'Process documents' }).click();
  await expect(page.getByRole('status')).toContainText('Done:', { timeout: 20_000 });
  await docButton(page, '04-email-grafica.txt').click();
  await expect(page.locator('article[data-cause="amount_diff"]')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const palette of ['navy-gold', 'ice-gold']) {
  test(`acessível (axe) no tema ${palette}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(`${BASE}?lang=pt&palette=${palette}`);
    await processAll(page);
    await docButton(page, '04-email-grafica.txt').click();
    await page.locator('article[data-cause="amount_diff"]').getByText('Aprovar mesmo assim').click();
    const res = await new AxeBuilder({ page }).analyze();
    expect(res.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
}

test('axe na aba de prontas e registro (pt)', async ({ page }) => {
  await page.goto(PT);
  await processAll(page);
  await page.getByRole('tab', { name: /Prontas para pagar/ }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByRole('tab', { name: /Registro/ }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
});

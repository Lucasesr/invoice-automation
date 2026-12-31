# Contas a pagar · demonstração de automação de processos

> **Código para avaliação.** Pode ser lido e executado localmente, só para avaliar o trabalho do autor. Não é permitido usar em outros projetos, distribuir ou vender. Veja [LICENSE](LICENSE).
>
> _Source available for evaluation only: you may read it and run it locally. See [LICENSE](LICENSE)._

**Demonstração no ar:** https://lucaseduardo.com/demos/invoice-automation/ · **Portfólio:** https://lucaseduardo.com

Um robô lê documentos de fornecedores (XML, CSV e e-mail em texto), confere cada um com o pedido de compra e deixa
para uma pessoa só o que não bate: duplicata, valor diferente do pedido, pedido ausente ou desconhecido, documento ilegível.

> Demonstração com dados fictícios. Fornecedores, números, pedidos e valores são inventados. O formato XML é um
> esquema simples criado para o exemplo: **não é NF-e nem CT-e**. Nenhum CNPJ aparece na demonstração.
> **Nenhuma IA:** regras fixas. O mesmo documento dá sempre o mesmo resultado.

## Como rodar

Pré-requisitos: Node 22.13+, pnpm 10.

```bash
# Interface estática, sem rede, em dist-web/
./build-web.sh

# Testes unitários (parsers, valores, tolerância, duplicatas, exportação, robô)
pnpm install --frozen-lockfile && pnpm test
pnpm typecheck

# Ponta a ponta no build estático (Playwright + axe), porta 4761
pnpm test:e2e

# Interface em desenvolvimento, porta 4760
pnpm dev:web      # abra http://127.0.0.1:4760/demos/invoice-automation/?lang=pt

# Robô em lote
pnpm robot shared/samples ./robot-out
```

`pnpm robot <entrada> <saída>` lê os arquivos XML, CSV e TXT da pasta de entrada (sem recursão) e grava
`ready.csv` (prontas para pagar), `exceptions.csv` (para uma pessoa) e `log.jsonl` (uma linha por decisão).
Não apaga nem move a entrada. Rodar de novo com os mesmos arquivos não paga nada duas vezes e não muda as saídas.

## Experimente (na interface)

1. Clique em **Processar documentos** (pt) ou **Process documents** (en).
2. Abra a nota **04** (`04-email-grafica.txt`): o valor é R$ 2.100,00 e o pedido PO-2005 é R$ 2.150,00. Ela aparece como "Precisa de uma pessoa".
3. Em **Aprovar mesmo assim**, escreva um motivo de pelo menos 3 caracteres e clique em **Aprovar com motivo** (en: **Approve with reason**).
4. Veja o registro na aba **Registro** (en: **Log**) e a nota em **Prontas para pagar** (en: **Ready to pay**).

Para corrigir um campo: abra **Corrigir campos** numa nota da linha 776 do lote (`03-lote-novembro.csv`), troque o pedido para
`PO-2010` e clique em **Conferir de novo** (en: **Check again**).

## Arquitetura

```
shared/      motor puro, sem DOM e sem Node: leitura, valores, datas, decisão, exportação, robô (lógica)
  samples/   dez documentos fictícios, lidos como texto puro (os mesmos do robô e da interface)
robot/       CLI em Node: lê a pasta, chama o motor e grava as saídas
web/         Vue 3 + TypeScript + Vite. Estado em src/store.ts; textos em src/i18n.ts
test/        Vitest: parsers, XML, dinheiro, datas, motor, exportação, robô (lógica e CLI)
web/e2e/     Playwright + axe: fluxo, correção, arquivo próprio, recomeçar, exportação, 360 px, dois temas
```

- **Um motor, duas portas de entrada.** A interface e o robô chamam as mesmas funções de `shared/`
  (`readDocument`, `checkAll`, `payablesCsv`, `runBatch`). O que a tela mostra é o que o robô grava.
- **Entrada.** Cada leitor é uma função de texto para faturas. Campo inválido vira "faltando", e o documento
  inteiro malformado vira "ilegível" com o motivo. Nada é lançado para a interface.
- **Decisão em ordem fixa:** ilegível → duplicata (fornecedor + número normalizados) → sem pedido → pedido
  desconhecido → fornecedor diferente do dono do pedido → pedido já cobrado em outra nota → valor fora da tolerância (R$ 1,00) → pronta.
- **Estado da interface.** Cada documento guarda o texto, as correções de campo, as decisões de pessoas e se já foi
  processado. Os resultados são calculados a partir desse estado (`computed`), então contagens, abas e CSV
  sempre refletem o que está na tela.

## Decisões

1. **Leitor XML próprio, sem DOMParser.** Um leitor de ~90 linhas, igual no navegador e no Node. Ele aceita só
   elementos com texto: sem atributos, sem CDATA, sem DTD e sem entidades além das cinco padrão e numéricas. Qualquer
   outra coisa é erro. *Trade-off:* não cobre XML completo, mas um arquivo de fornecedor malicioso não consegue
   carregar entidade externa (XXE), e o mesmo código roda no robô sem navegador.
2. **Valores em centavos inteiros, com o formato decidido pelo texto.** `1.284,50`, `1284.50`, `R$ 2.100,00` e
   `3000.5` viram centavos. O caso ambíguo `1.234` (ponto com três casas) não é adivinhado: vira erro e o documento
   vai para uma pessoa. *Trade-off:* algumas notas legítimas caem na revisão, em vez de receber um valor errado.
3. **Log append-only, e idempotência pela fatura e pela chave.** O robô não decide de novo uma fatura já registrada
   (mesmo id), e uma fatura nova com a mesma chave de uma já paga vira duplicata. *Trade-off:* o log cresce sem
   limite, o que é aceitável para lotes de centenas de linhas.
4. **Exportação protegida.** Todo campo de texto é citado, aspas são duplicadas, e valores que começam com `= + - @`
   ou tab ganham apóstrofo (injeção de fórmula). Em pt o separador é `;` e a vírgula decimal; em en, `,` e ponto.
   *Trade-off:* uma descrição que começa com `-` aparece com apóstrofo na planilha.
5. **Arquivo do visitante nunca sai do navegador.** Leitura com `File.text()`, limite de 256 KB, até 50 documentos, e
   `.xml`, `.csv` ou `.txt`. Nada é enviado: não há servidor nesta demonstração. Textos aparecem com `{{ }}`; não há `v-html`.

## Bibliotecas

| Biblioteca | Uso |
|---|---|
| Vue 3 | Interface (componentes, `computed` para contagens e linhas) |
| Vite 8 | Build estático e servidor de desenvolvimento |
| TypeScript 5.9 (strict) + vue-tsc | Tipos do motor e dos componentes |
| Vitest 4 | Testes unitários do motor, dos leitores e do robô |
| tsx | Executa o robô (`robot/cli.ts`) sem passo de build |
| @playwright/test + @axe-core/playwright | Testes ponta a ponta e acessibilidade (WCAG AA) |
| @fontsource-variable (Manrope, JetBrains Mono) | Fontes servidas localmente (licença SIL OFL 1.1) |

## Seletores para roteiro

- Botões: `Processar documentos` / `Process documents`; `Recomeçar` / `Start over`; `Enviar arquivo` / `Upload file`.
- Documentos: `button.doc[data-doc="04-email-grafica.txt"]`. O status vem em `data-status`.
- Notas: `article[data-status]` e `article[data-cause]`; contagens: `[data-count=docs|auto|person|decided]`.
- Abas: `[role=tab][data-tab=inbox|ready|log]`. Aviso ao vivo: `[role=status]`.

## O que é simulado

- Os pedidos de compra vêm de uma tabela fixa em `shared/po.ts`. Não há consulta a sistema de compras.
- Não há pagamento, banco, e-mail real nem integração com nenhum sistema.
- Os documentos são exemplos de texto, não arquivos de um fornecedor real.

## Limitações conhecidas

- Não há comparação de itens nem de impostos: só total, pedido, número, data e fornecedor.
- O robô não corrige campos; ele só decide e registra. As correções são feitas na interface.
- A duplicidade usa fornecedor + número. Duas notas do mesmo número de fornecedores com nomes muito diferentes não são ligadas.
- Idioma: pt e en. Não há espanhol.

## Privacidade

Nenhum dado pessoal, nenhum CNPJ e nenhum arquivo real. E-mails dos exemplos são `@example.com`.

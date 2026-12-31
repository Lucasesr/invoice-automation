<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue';
import SourceView from './components/SourceView.vue';
import {
  state, dict, t, rows, counts, payables, exportPayables, processAll, processOne, editText, recheck,
  approve, payable, reject, addFiles, reset, setNotice, docNameOfId, type Doc, type Row, type RowStatus,
} from './store';
import type { MessageKey } from './i18n';
import type { FieldName, Invoice } from '../../shared/types.ts';
import { formatMoney } from '../../shared/money.ts';
import { LIMITS } from '../../shared/limits.ts';

const fileInput = ref<HTMLInputElement | null>(null);
const dragging = ref(false);
const reasonByInv = reactive<Record<string, string>>({});
const reasonError = reactive<Record<string, boolean>>({});
const rejectReason = reactive<Record<string, string>>({});
const drafts = reactive<Record<string, Partial<Record<FieldName, string>>>>({});
const detailHeading = ref<HTMLElement | null>(null);

const locale = computed(() => (state.lang === 'en' ? 'en-US' : 'pt-BR'));
const selectedDoc = computed<Doc | undefined>(() => state.docs.find((d) => d.id === state.selectedId));
const money = (c: number) => formatMoney(c, locale.value as 'pt-BR' | 'en-US');
const fieldLabel: Record<FieldName, MessageKey> = { supplier: 'field_supplier', number: 'field_number', date: 'field_date', po: 'field_po', total: 'field_total' };
const FIELDS: FieldName[] = ['supplier', 'number', 'date', 'po', 'total'];
const causeKey: Record<string, MessageKey> = {
  duplicate: 'cause_duplicate', po_missing: 'cause_po_missing', po_unknown: 'cause_po_unknown', supplier_diff: 'cause_supplier_diff', po_billed: 'cause_po_billed', amount_diff: 'cause_amount_diff', unreadable: 'cause_unreadable',
};

const rowsByDoc = (doc: Doc): Row[] => rows.value.filter((r) => r.doc.id === doc.id);
const statusOfDoc = (doc: Doc): RowStatus | 'pending' => {
  if (!doc.processed) return 'pending';
  const rs = rowsByDoc(doc);
  if (rs.some((r) => r.status === 'exception')) return 'exception';
  if (rs.every((r) => r.status === 'approved')) return 'approved';
  if (rs.every((r) => r.status === 'rejected')) return 'rejected';
  return 'ready';
};
const statusLabel = (s: RowStatus | 'pending') => t(`status_${s}` as MessageKey);
const stageLabel = (s: string) => (s ? t(`stage_${s}` as MessageKey) : '');

function selectDoc(doc: Doc) {
  state.selectedId = doc.id;
  nextTick(() => detailHeading.value?.focus());
}

function causeText(r: Row): string {
  if (r.status === 'approved') return t('cause_approved');
  if (r.status === 'rejected') return t('cause_rejected');
  if (r.status === 'ready') return t('cause_ready');
  return t(causeKey[r.cause ?? 'unreadable']);
}

function fieldRaw(inv: Invoice, f: FieldName): string {
  if (f === 'supplier') return inv.supplier?.raw ?? '';
  if (f === 'number') return inv.number?.raw ?? '';
  if (f === 'date') return inv.date?.raw ?? '';
  if (f === 'po') return inv.po?.raw ?? '';
  return inv.total?.raw ?? '';
}

function draftFor(r: Row): Partial<Record<FieldName, string>> {
  const key = r.invoice.id;
  if (!drafts[key]) drafts[key] = Object.fromEntries(FIELDS.map((f) => [f, fieldRaw(r.invoice, f)])) as Partial<Record<FieldName, string>>;
  return drafts[key]!;
}

function invoiceTitle(inv: Invoice): string {
  if (inv.number) return `${t('field_number')} ${inv.number.value}${inv.supplier ? ' · ' + inv.supplier.value : ''}`;
  return inv.sourceName;
}

function expectedText(r: Row): string {
  if (r.cause === 'amount_diff' && r.expectedCents !== undefined) return money(r.expectedCents);
  if (r.cause === 'supplier_diff') return r.expectedText ?? '';
  if (r.cause === 'po_billed') return t('compare_po_free');
  if (r.cause === 'duplicate') return t('compare_dup_of', { name: docNameOfId(r.duplicateOf ?? '') });
  if (r.cause === 'po_unknown' || r.cause === 'po_missing') return t('compare_none');
  return '';
}
function foundText(r: Row): string {
  if (r.cause === 'supplier_diff') return r.invoice.supplier?.value ?? '';
  if (r.cause === 'po_billed') return t('compare_billed_by', { po: r.invoice.po?.value ?? '', name: docNameOfId(r.duplicateOf ?? '') });
  if (r.cause === 'amount_diff' && r.foundCents !== undefined) return money(r.foundCents);
  if (r.cause === 'po_unknown' || r.cause === 'po_missing') return r.invoice.po?.value || t('compare_none');
  if (r.cause === 'unreadable') return t('compare_missing', { field: t(fieldLabel[r.field ?? 'total']) });
  return r.invoice.total ? money(r.invoice.total.value) : '';
}
function showCompare(r: Row): boolean {
  return r.status === 'exception' && (r.cause === 'amount_diff' || r.cause === 'supplier_diff' || r.cause === 'po_billed' || r.cause === 'duplicate' || r.cause === 'po_unknown' || r.cause === 'po_missing' || r.cause === 'unreadable');
}

function applyRecheck(doc: Doc, r: Row) {
  const d = drafts[r.invoice.id] ?? {};
  const changed: Partial<Record<FieldName, string>> = {};
  for (const f of FIELDS) if (d[f] !== undefined && d[f] !== fieldRaw(r.invoice, f)) changed[f] = d[f];
  recheck(doc, r.invoice, changed);
  delete drafts[r.invoice.id];
  const after = rows.value.find((x) => x.invoice.id === r.invoice.id);
  setNotice(t('rechecked', { status: after ? statusLabel(after.status) : '' }));
  focusCard(r.invoice.id);
}

function doApprove(doc: Doc, r: Row) {
  const reason = (reasonByInv[r.invoice.id] ?? '').trim();
  if (reason.length < LIMITS.reasonMinLength) { reasonError[r.invoice.id] = true; return; }
  reasonError[r.invoice.id] = false;
  approve(doc, r.invoice, reason);
  setNotice(t('decided_approved'));
  focusCard(r.invoice.id);
}
function doReject(doc: Doc, r: Row) {
  reject(doc, r.invoice, rejectReason[r.invoice.id] ?? '');
  setNotice(t('decided_rejected'));
  focusCard(r.invoice.id);
}
function focusCard(id: string) {
  nextTick(() => document.getElementById(`card-${id}`)?.focus());
}

function onFiles(list: FileList | null) {
  if (!list || !list.length) return;
  void addFiles(Array.from(list));
}
function onDrop(e: DragEvent) {
  e.preventDefault();
  dragging.value = false;
  onFiles(e.dataTransfer?.files ?? null);
}

/** Texto editado pela pessoa: só vale depois de "Processar este documento". */
const sourceDraft = reactive<Record<string, string>>({});
function sourceText(doc: Doc): string {
  if (sourceDraft[doc.id] === undefined) sourceDraft[doc.id] = doc.text;
  return sourceDraft[doc.id]!;
}
function applySource(doc: Doc) {
  editText(doc, sourceText(doc));
  processOne(doc);
  setNotice(t('processing_done', { ready: counts.value.ready, person: counts.value.person }));
}

function downloadCsv() {
  const { blob, name } = exportPayables();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setLang(lang: 'pt' | 'en') {
  state.lang = lang;
  document.documentElement.lang = lang === 'en' ? 'en' : 'pt-BR';
  const q = new URLSearchParams(location.search);
  q.set('lang', lang);
  history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
}
function setPalette(p: 'navy-gold' | 'ice-gold') {
  state.palette = p;
  document.documentElement.dataset.palette = p;
  try { localStorage.setItem('portfolio:palette', p); } catch { /* modo privado */ }
  const q = new URLSearchParams(location.search);
  q.set('palette', p);
  history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
}

function markFor(doc: Doc): { line: number; raw: string }[] {
  const out: { line: number; raw: string }[] = [];
  for (const r of rowsByDoc(doc)) {
    for (const f of FIELDS) {
      const v = r.invoice[f];
      if (v) out.push({ line: v.line, raw: v.raw });
    }
  }
  return out;
}

const eventText = (e: (typeof state.events)[number]) => {
  if (e.action === 'process') return e.status === 'ready' ? t('log_robot_ready') : t('log_robot_exception');
  if (e.action === 'recheck') return t('log_person_rechecked');
  if (e.action === 'approve') return t('log_person_approved');
  return t('log_person_rejected');
};
const eventCause = (e: (typeof state.events)[number]) => (e.cause ? t(causeKey[e.cause]) : '');

const tabs = computed(() => [
  { id: 'inbox' as const, label: t('tab_inbox'), n: state.docs.length },
  { id: 'ready' as const, label: t('tab_ready'), n: counts.value.ready },
  { id: 'log' as const, label: t('tab_log'), n: state.events.length },
]);

const progressText = computed(() => t('processing_progress', { n: state.progress.n, total: state.progress.total }));
</script>

<template>
  <a class="skip" href="#main">{{ state.lang === 'en' ? 'Skip to content' : 'Pular para o conteúdo' }}</a>
  <header class="top">
    <a class="brand" :href="dict.back_href">
      <svg class="mark" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="4" /><path d="M3 13h5M18 13h5M13 3v5M13 18v5" /></svg>
      <span>{{ dict.brand }}</span>
    </a>
    <span class="tagline">{{ dict.tagline }}</span>
    <nav class="controls" :aria-label="dict.palette_label">
      <div class="seg" role="group" :aria-label="dict.lang_title">
        <button type="button" :aria-pressed="state.lang === 'pt'" @click="setLang('pt')">PT</button>
        <button type="button" :aria-pressed="state.lang === 'en'" @click="setLang('en')">EN</button>
      </div>
      <div class="seg" role="group" :aria-label="dict.palette_title">
        <button type="button" :aria-pressed="state.palette === 'navy-gold'" @click="setPalette('navy-gold')">{{ dict.palette_dark }}</button>
        <button type="button" :aria-pressed="state.palette === 'ice-gold'" @click="setPalette('ice-gold')">{{ dict.palette_light }}</button>
      </div>
      <a class="back" :href="dict.back_href">{{ dict.back }}</a>
      <a class="cta" :href="dict.cta_href">{{ dict.cta }}</a>
    </nav>
  </header>

  <main id="main" class="main">
    <p class="notice"><span class="demo-tag">demo</span>{{ dict.notice }}</p>
    <section class="intro" aria-labelledby="title">
      <h1 id="title">{{ dict.title }}</h1>
      <p class="lead">{{ dict.lead }}</p>
      <div class="actions">
        <button type="button" class="btn primary" :disabled="state.processing || !state.docs.some((d) => !d.processed)" @click="processAll">{{ dict.process }}</button>
        <button type="button" class="btn" @click="fileInput?.click()">{{ dict.upload }}</button>
        <input ref="fileInput" type="file" class="sr" tabindex="-1" aria-hidden="true" multiple accept=".xml,.csv,.txt" @change="onFiles(($event.target as HTMLInputElement).files)" />
        <button type="button" class="btn ghost" @click="reset">{{ dict.reset }}</button>
      </div>
      <p class="hint small muted">{{ dict.upload_hint }}</p>
      <p class="live" role="status" aria-live="polite">
        <span v-if="state.processing">{{ progressText }}</span>
        <span v-else-if="state.notice" :class="{ err: state.noticeKind === 'error' }">{{ state.notice }}</span>
      </p>
    </section>

    <dl class="counts" :aria-label="dict.counts_docs">
      <div><dt>{{ dict.counts_docs }}</dt><dd data-count="docs">{{ counts.docs }}</dd></div>
      <div><dt>{{ dict.counts_auto }}</dt><dd data-count="auto">{{ counts.auto }}</dd></div>
      <div class="person"><dt>{{ dict.counts_person }}</dt><dd data-count="person">{{ counts.person }}</dd></div>
      <div><dt>{{ dict.counts_decided }}</dt><dd data-count="decided">{{ counts.decided }}</dd></div>
    </dl>

    <div class="tabs" role="tablist" :aria-label="dict.title">
      <button v-for="tb in tabs" :id="`tab-${tb.id}`" :key="tb.id" type="button" role="tab" class="tab"
        :aria-selected="state.tab === tb.id" :aria-controls="`panel-${tb.id}`" :tabindex="state.tab === tb.id ? 0 : -1"
        :data-tab="tb.id" @click="state.tab = tb.id">{{ tb.label }} <span class="tab-n">{{ tb.n }}</span></button>
    </div>

    <!-- Caixa de entrada -->
    <section v-if="state.tab === 'inbox'" id="panel-inbox" role="tabpanel" aria-labelledby="tab-inbox" class="inbox"
      :class="{ dragging }" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop="onDrop">
      <div v-if="dragging" class="drop-hint" aria-hidden="true">{{ dict.drop_here }}</div>
      <ul class="docs" :aria-label="dict.inbox_list">
        <li v-for="doc in state.docs" :key="doc.id">
          <button type="button" class="doc" :aria-current="state.selectedId === doc.id ? 'true' : undefined" :data-doc="doc.name" :data-status="statusOfDoc(doc)" @click="selectDoc(doc)">
            <span class="doc-name">{{ doc.name }}</span>
            <span class="doc-meta">
              <span class="badge">{{ doc.origin === 'sample' ? dict.sample_badge : dict.upload_badge }}</span>
              <span class="chip" :data-status="statusOfDoc(doc)">
                {{ doc.stage ? stageLabel(doc.stage) : statusLabel(statusOfDoc(doc)) }}
              </span>
            </span>
          </button>
        </li>
        <li v-if="!state.docs.length" class="empty muted">{{ dict.empty_inbox }}</li>
      </ul>

      <div class="detail" aria-live="off">
        <div v-if="!selectedDoc" class="detail-empty muted">
          <p>{{ dict.detail_empty }}</p>
          <div class="try" :aria-label="dict.try_title">
            <h2 class="try-title">{{ dict.try_title }}</h2>
            <p>{{ dict.try_1 }}</p><p>{{ dict.try_2 }}</p><p>{{ dict.try_3 }}</p>
          </div>
        </div>

        <template v-else>
          <h2 ref="detailHeading" tabindex="-1" class="detail-title">{{ selectedDoc.name }}</h2>
          <p v-if="!selectedDoc.processed" class="muted">{{ dict.detail_pending }}</p>
          <button v-if="!selectedDoc.processed" type="button" class="btn small-btn" @click="applySource(selectedDoc)">{{ dict.process_one }}</button>

          <article v-for="(r, i) in rowsByDoc(selectedDoc)" :id="`card-${r.invoice.id}`" :key="r.invoice.id" class="card" tabindex="-1"
            :data-status="r.status" :data-cause="r.cause ?? ''" :aria-label="invoiceTitle(r.invoice)">
            <div class="card-head">
              <h3>{{ invoiceTitle(r.invoice) }}</h3>
              <span class="chip" :data-status="r.status">{{ statusLabel(r.status) }}</span>
            </div>
            <p class="cause"><strong>{{ dict.cause_title }}:</strong> {{ causeText(r) }}</p>
            <p v-if="r.reason" class="small muted">{{ r.reason }}</p>

            <table v-if="showCompare(r)" class="compare">
              <caption class="sr">{{ dict.compare_title }}</caption>
              <thead><tr><th scope="col">{{ dict.compare_expected }}</th><th scope="col">{{ dict.compare_found }}</th></tr></thead>
              <tbody><tr><td>{{ expectedText(r) }}</td><td>{{ foundText(r) }}</td></tr></tbody>
            </table>

            <template v-if="r.status === 'exception'">
              <details class="fold">
                <summary>{{ dict.fix_title }}</summary>
                <p class="small muted">{{ dict.fix_hint }}</p>
                <form class="form-grid" @submit.prevent="applyRecheck(selectedDoc, r)">
                  <label v-for="f in FIELDS" :key="f">
                    <span>{{ t(fieldLabel[f]) }}</span>
                    <input class="field" :name="f" :value="draftFor(r)[f] ?? ''" @input="draftFor(r)[f] = ($event.target as HTMLInputElement).value" />
                  </label>
                  <button type="submit" class="btn primary small-btn">{{ dict.fix_apply }}</button>
                </form>
              </details>

              <details class="fold">
                <summary>{{ payable(r.invoice) ? dict.approve_title : dict.reject_submit }}</summary>
                <p v-if="!payable(r.invoice)" class="small" data-blocked>{{ dict.approve_blocked }}</p>
                <label v-if="payable(r.invoice)" class="stack">
                  <span>{{ dict.approve_reason }}</span>
                  <span class="small muted">{{ dict.approve_reason_hint }}</span>
                  <textarea class="field" rows="2" :aria-invalid="!!reasonError[r.invoice.id]" :aria-describedby="`err-${r.invoice.id}`"
                    :value="reasonByInv[r.invoice.id] ?? ''" @input="reasonByInv[r.invoice.id] = ($event.target as HTMLTextAreaElement).value"></textarea>
                </label>
                <p :id="`err-${r.invoice.id}`" class="err small" role="alert" v-if="reasonError[r.invoice.id]">{{ dict.approve_reason_error }}</p>
                <div class="row-actions">
                  <button v-if="payable(r.invoice)" type="button" class="btn primary small-btn" @click="doApprove(selectedDoc, r)">{{ dict.approve_submit }}</button>
                  <label class="stack-inline small">
                    <span class="sr">{{ dict.reject_reason }}</span>
                    <input class="field small" :value="rejectReason[r.invoice.id] ?? ''" :placeholder="dict.reject_reason" @input="rejectReason[r.invoice.id] = ($event.target as HTMLInputElement).value" />
                  </label>
                  <button type="button" class="btn small-btn danger" @click="doReject(selectedDoc, r)">{{ dict.reject_submit }}</button>
                </div>
              </details>
            </template>
          </article>

          <details class="fold source" open>
            <summary>{{ dict.source_title }}</summary>
            <p class="small muted">{{ dict.source_fields }}</p>
            <SourceView :text="selectedDoc.text" :marks="markFor(selectedDoc)" />
            <details class="fold">
              <summary>{{ dict.source_edit }}</summary>
              <label class="stack">
                <span>{{ dict.source_edit_label }}</span>
                <span class="small muted">{{ dict.source_edit_hint }}</span>
                <textarea class="field mono" rows="10" :value="sourceText(selectedDoc)" @input="sourceDraft[selectedDoc.id] = ($event.target as HTMLTextAreaElement).value"></textarea>
              </label>
              <button type="button" class="btn small-btn" @click="applySource(selectedDoc)">{{ dict.source_edit_apply }}</button>
            </details>
          </details>
        </template>
      </div>
    </section>

    <!-- Prontas para pagar -->
    <section v-else-if="state.tab === 'ready'" id="panel-ready" role="tabpanel" aria-labelledby="tab-ready" class="panel">
      <h2>{{ dict.ready_title }}</h2>
      <p class="lead small">{{ dict.ready_lead }}</p>
      <p v-if="!payables.length" class="muted">{{ dict.ready_empty }}</p>
      <template v-else>
        <div class="table-wrap">
          <table class="grid">
            <thead><tr>
              <th scope="col">{{ dict.col_doc }}</th><th scope="col">{{ dict.col_supplier }}</th><th scope="col">{{ dict.col_number }}</th>
              <th scope="col">{{ dict.col_po }}</th><th scope="col" class="num">{{ dict.col_total }}</th><th scope="col">{{ dict.col_by }}</th>
            </tr></thead>
            <tbody>
              <tr v-for="p in payables" :key="p.document">
                <td>{{ docNameOfId(p.document) }}</td>
                <td>{{ p.supplier }}</td><td>{{ p.number }}</td><td>{{ p.po }}</td>
                <td class="num">{{ money(p.totalCents) }}</td>
                <td>{{ p.by === 'robot' ? dict.by_robot : dict.by_person }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="actions">
          <button type="button" class="btn primary" @click="downloadCsv">{{ dict.export_csv }}</button>
          <span class="small muted">{{ dict.export_hint }}</span>
        </div>
      </template>
    </section>

    <!-- Registro -->
    <section v-else id="panel-log" role="tabpanel" aria-labelledby="tab-log" class="panel">
      <h2>{{ dict.log_title }}</h2>
      <p class="lead small">{{ dict.log_lead }}</p>
      <p v-if="!state.events.length" class="muted">{{ dict.log_empty }}</p>
      <ol v-else class="log">
        <li v-for="e in [...state.events].reverse()" :key="e.seq" :data-action="e.action" :data-status="e.status">
          <span class="mono small">#{{ e.seq }}</span>
          <strong>{{ e.name }}</strong>
          <span>{{ eventText(e) }}</span>
          <span v-if="eventCause(e)" class="small muted">{{ eventCause(e) }}</span>
          <span v-if="e.reason" class="small">“{{ e.reason }}”</span>
        </li>
      </ol>
    </section>

    <p class="no-ai">{{ dict.no_ai }}</p>
  </main>
  <footer class="foot small muted">{{ dict.footer }}</footer>
</template>

<script setup lang="ts">
import { computed } from 'vue';

// Mostra o texto original com os valores lidos destacados. Só texto: nada de v-html.
const props = defineProps<{ text: string; marks: { line: number; raw: string }[] }>();

interface Seg { text: string; hit: boolean }
const lines = computed(() => {
  const all = props.text.split('\n');
  return all.map((content, i) => {
    const lineNo = i + 1;
    const ranges: { s: number; e: number }[] = [];
    for (const m of props.marks) {
      if (m.line !== lineNo || !m.raw) continue;
      const idx = content.indexOf(m.raw);
      if (idx >= 0) ranges.push({ s: idx, e: idx + m.raw.length });
    }
    ranges.sort((a, b) => a.s - b.s);
    const segs: Seg[] = [];
    let pos = 0;
    for (const r of ranges) {
      if (r.s < pos) continue;
      if (r.s > pos) segs.push({ text: content.slice(pos, r.s), hit: false });
      segs.push({ text: content.slice(r.s, r.e), hit: true });
      pos = r.e;
    }
    if (pos < content.length || !segs.length) segs.push({ text: content.slice(pos), hit: false });
    return { lineNo, segs };
  });
});
</script>

<template>
  <pre class="src" tabindex="0"><code><span v-for="l in lines" :key="l.lineNo" class="src-line"><span class="src-no" aria-hidden="true">{{ l.lineNo }}</span><span class="src-text"><template v-for="(s, i) in l.segs" :key="i"><mark v-if="s.hit">{{ s.text }}</mark><template v-else>{{ s.text }}</template></template></span>
</span></code></pre>
</template>

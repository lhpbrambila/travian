/* Travian Idle — estatísticas e gráficos (funções puras) */
(function (root) {
  const TI = (root.TI = root.TI || {});
  const INTERVAL = 5 * 60000; // uma amostra a cada 5 min
  const MAX_SAMPLES = 288; // 24 horas

  const DEFAULTS = { built: 0, trained: 0, battlesWon: 0, battlesLost: 0, defended: 0, breached: 0, lootGained: 0, lootLost: 0, troopsLost: 0, defLost: 0, caravansSent: 0, swaps: 0, offersDone: 0, eventsSeen: 0, spies: 0, expeditions: 0, expWon: 0, reinforced: 0, researched: 0, gifts: 0, pacts: 0, relics: 0, markets: 0, bought: 0 };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmt(n) {
    n = Math.round(n);
    return Math.abs(n) >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace('.', ',') + 'k' : String(n);
  }
  function hhmm(t) {
    const d = new Date(t);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function niceMax(v) {
    if (v <= 0) return 10;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }

  TI.stats = {
    INTERVAL,
    MAX_SAMPLES,
    defaults: () => ({ ...DEFAULTS }),
    ensure(s) {
      const out = { ...DEFAULTS };
      if (s && typeof s === 'object') for (const k in DEFAULTS) out[k] = Math.max(0, Number(s[k]) || 0);
      return out;
    },
    // Acrescenta a amostra se já passou o intervalo; mantém só as últimas 24 h
    pushSample(history, sample) {
      const h = Array.isArray(history) ? history : [];
      const last = h[h.length - 1];
      if (last && sample.t - last.t < INTERVAL) return h;
      const next = h.concat([sample]);
      return next.length > MAX_SAMPLES ? next.slice(next.length - MAX_SAMPLES) : next;
    },
    // Gráfico de linhas em SVG. series: [{name,color,values}], times: [ms]
    lineChart(times, series, opts) {
      const o = opts || {};
      const W = 600, H = o.height || 210, L = 46, R = 12, T = 12, B = 26;
      if (!times || times.length < 2) {
        return `<div class="text-xs text-stone-500 p-4 text-center rounded-xl bg-stone-50 border border-dashed border-stone-300">Coletando dados… o gráfico aparece após alguns minutos de jogo.</div>`;
      }
      const t0 = times[0], t1 = times[times.length - 1];
      const maxV = niceMax(Math.max(1, ...series.flatMap((s) => s.values)) * 1.05);
      const minV = o.allowNegative ? Math.min(0, ...series.flatMap((s) => s.values)) : 0;
      const range = Math.max(1, maxV - minV);
      const X = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
      const Y = (v) => T + (1 - (v - minV) / range) * (H - T - B);
      let g = '';
      for (let i = 0; i <= 4; i++) {
        const v = minV + (range * i) / 4;
        const y = Y(v);
        g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#d6d3d1" stroke-width="1" ${i === 0 ? '' : 'stroke-dasharray="3 3"'}/><text x="${L - 6}" y="${y + 3}" text-anchor="end" font-size="9" fill="#78716c">${fmt(v)}</text>`;
      }
      g += `<text x="${L}" y="${H - 8}" font-size="9" fill="#78716c">${hhmm(t0)}</text><text x="${W - R}" y="${H - 8}" text-anchor="end" font-size="9" fill="#78716c">${hhmm(t1)}</text>`;
      let lines = '';
      for (const s of series) {
        const pts = s.values.map((v, i) => `${X(times[i]).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
        lines += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
        const lv = s.values[s.values.length - 1];
        lines += `<circle cx="${X(t1).toFixed(1)}" cy="${Y(lv).toFixed(1)}" r="3" fill="${s.color}"/>`;
      }
      const legend = series.map((s) => `<span style="display:inline-flex;align-items:center;gap:4px;margin-right:10px"><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${s.color}"></i>${esc(s.name)}: <b>${fmt(s.values[s.values.length - 1])}</b></span>`).join('');
      return `<div style="max-width:760px;margin:0 auto"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(o.label || 'Gráfico')}" style="display:block">${g}${lines}</svg><div style="font-size:11px;color:#57534e;margin-top:4px">${legend}</div></div>`;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

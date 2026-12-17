/* Travian Idle — eventos aleatórios (funções puras) */
(function (root) {
  const TI = (root.TI = root.TI || {});
  const MIN = 60000;

  // kind: bad | good | neutral. prod: variação por recurso; construct: multiplicador do tempo de obra;
  // market: multiplicador na taxa de troca; gift: evento instantâneo.
  const TYPES = {
    storm: { name: 'Tempestade', kind: 'bad', dur: [20, 40], weight: 3, prod: { wood: -0.3, clay: -0.3, iron: -0.3, crop: -0.3 }, desc: 'Chuvas e ventos fortes: toda a produção cai 30%.' },
    drought: { name: 'Seca', kind: 'bad', dur: [25, 45], weight: 2, prod: { crop: -0.5 }, desc: 'Falta de chuva: a produção de cereal cai 50%.' },
    harvest: { name: 'Colheita Farta', kind: 'good', dur: [25, 45], weight: 3, prod: { crop: 0.5 }, desc: 'Safra abundante: a produção de cereal sobe 50%.' },
    bounty: { name: 'Ventos Favoráveis', kind: 'good', dur: [20, 35], weight: 2, prod: { wood: 0.25, clay: 0.25, iron: 0.25, crop: 0.25 }, desc: 'Bom tempo e moral alto: toda a produção sobe 25%.' },
    festival: { name: 'Festival da Cidade', kind: 'good', dur: [30, 50], weight: 3, construct: 0.75, desc: 'O povo trabalha em festa: obras novas e em andamento ficam 25% mais rápidas.' },
    merchants: { name: 'Caravana de Mercadores Raros', kind: 'good', dur: [15, 25], weight: 2, market: 1.3, desc: 'Mercadores raros na estrada: trocas e ofertas rendem 30% a mais.' },
    gift: { name: 'Viajante Generoso', kind: 'good', dur: [0, 0], weight: 2, gift: true, desc: 'Um viajante deixou suprimentos na aldeia.' },
  };

  function pick(rng) {
    const keys = Object.keys(TYPES);
    const total = keys.reduce((s, k) => s + TYPES[k].weight, 0);
    let r = rng() * total;
    for (const k of keys) {
      r -= TYPES[k].weight;
      if (r <= 0) return k;
    }
    return keys[0];
  }

  TI.events = {
    TYPES,
    // próximo sorteio: entre 40 e 110 minutos
    nextDelay(rng) {
      return (300 + rng() * 540) * MIN; // eventos raros: a cada 5 a 14 horas
    },
    spawn(now, rng) {
      const type = pick(rng);
      const t = TYPES[type];
      const dur = t.gift ? 0 : Math.round((t.dur[0] + rng() * (t.dur[1] - t.dur[0])) * MIN);
      return { id: `ev_${now}`, type, startsAt: now, endsAt: now + dur };
    },
    isActive(ev, now) {
      return !!ev && !TYPES[ev.type].gift && now >= ev.startsAt && now < ev.endsAt;
    },
    // Multiplicador médio de produção do recurso no intervalo [t0, t1]
    prodMult(ev, t0, t1, res) {
      if (!ev || !TYPES[ev.type] || !TYPES[ev.type].prod) return 1;
      const delta = TYPES[ev.type].prod[res];
      if (!delta || t1 <= t0) return 1;
      const overlap = Math.max(0, Math.min(t1, ev.endsAt) - Math.max(t0, ev.startsAt));
      return 1 + delta * (overlap / (t1 - t0));
    },
    // Multiplicador instantâneo (para exibir produção/h e tempos de obra)
    prodMultNow(ev, now) {
      const o = { wood: 1, clay: 1, iron: 1, crop: 1 };
      if (!this.isActive(ev, now)) return o;
      const p = TYPES[ev.type].prod || {};
      for (const r in o) o[r] = 1 + (p[r] || 0);
      return o;
    },
    constructMult(ev, now) {
      return this.isActive(ev, now) && TYPES[ev.type].construct ? TYPES[ev.type].construct : 1;
    },
    marketBonus(ev, now) {
      return this.isActive(ev, now) && TYPES[ev.type].market ? TYPES[ev.type].market : 1;
    },
    // Tamanho do presente: 12% do armazém (mín. 120) de cada recurso
    giftAmount(cap) {
      return { wood: Math.max(120, Math.round(cap.warehouse * 0.12)), clay: Math.max(120, Math.round(cap.warehouse * 0.12)), iron: Math.max(120, Math.round(cap.warehouse * 0.12)), crop: Math.max(120, Math.round(cap.granary * 0.12)) };
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

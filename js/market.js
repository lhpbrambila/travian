/* Travian Idle — mercado dinâmico (funções puras) */
(function (root) {
  const TI = (root.TI = root.TI || {});
  const H = 3600000;
  const RES = ['wood', 'clay', 'iron', 'crop'];
  const BASE_FEE = 0.75; // 25% de taxa dos mercadores
  const SLOT_MS = 20 * 60000; // ofertas das aldeias vizinhas renovam a cada 20 min
  const OFFER_TTL = 3 * H;

  const WAVE = {
    wood: { p: 3.1 * H, ph: 0.1 },
    clay: { p: 4.3 * H, ph: 0.45 },
    iron: { p: 2.7 * H, ph: 0.7 },
    crop: { p: 5.3 * H, ph: 0.25 },
  };
  const NAMES = ['Vila do Rio Claro', 'Aldeia do Vale Alto', 'Povoado Pedra Negra', 'Vila Três Carvalhos', 'Aldeia do Moinho', 'Povoado das Brumas', 'Vila Campo Dourado', 'Aldeia Lago Sereno'];

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Índice de preço: ~0.73 a ~1.27 (1.0 = preço base)
  function priceIndex(res, now) {
    const w = WAVE[res];
    return 1 + 0.22 * Math.sin(2 * Math.PI * (now / w.p + w.ph)) + 0.05 * Math.sin(2 * Math.PI * (now / (17 * H) + w.ph * 3));
  }

  TI.market = {
    RES,
    BASE_FEE,
    OFFER_TTL,
    SLOT_MS,
    mulberry32,
    priceIndex,
    // variação nos próximos 15 min: 1 sobe, -1 desce, 0 estável
    trend(res, now) {
      const d = priceIndex(res, now + 15 * 60000) - priceIndex(res, now);
      return Math.abs(d) < 0.004 ? 0 : d > 0 ? 1 : -1;
    },
    // Quanto se recebe ao trocar `amt` de `from` por `to`
    swapReceived(from, to, amt, now, bonus) {
      return Math.floor(amt * BASE_FEE * (priceIndex(from, now) / priceIndex(to, now)) * (bonus || 1));
    },
    slotOf(now) {
      return Math.floor(now / SLOT_MS);
    },
    // Ofertas das aldeias vizinhas (determinísticas por janela de 20 min).
    // A vizinha DÁ `give` e quer receber `want` do jogador.
    npcOffers(now, bonus) {
      const slot = Math.floor(now / SLOT_MS);
      const rng = mulberry32(slot * 7919 + 13);
      const out = [];
      for (let i = 0; i < 5; i++) {
        const g = RES[Math.floor(rng() * 4)];
        let w = RES[Math.floor(rng() * 4)];
        if (w === g) w = RES[(RES.indexOf(g) + 1 + Math.floor(rng() * 3)) % 4];
        const amt = (4 + Math.floor(rng() * 25)) * 50; // 200 a 1.400
        const t0 = slot * SLOT_MS; // preço fixo durante a rodada: o que aparece é o que vale ao aceitar
        const fairWant = (amt * priceIndex(g, t0)) / priceIndex(w, t0);
        // spread: de -12% (barganha) a +30% (caro). A caravana rara melhora tudo.
        const spread = -0.12 + rng() * 0.42;
        const want = Math.max(10, Math.round((fairWant * (1 + spread)) / (bonus || 1) / 10) * 10);
        out.push({ id: `o${slot}_${i}`, slot, who: NAMES[Math.floor(rng() * NAMES.length)], give: { res: g, amt }, want: { res: w, amt: want } });
      }
      return out;
    },
    // Vantagem do jogador numa oferta de vizinha: +X% = ganha mais do que valeria
    offerEdge(o, now) {
      const gain = o.give.amt * priceIndex(o.give.res, now);
      const cost = o.want.amt * priceIndex(o.want.res, now);
      return gain / Math.max(1, cost) - 1;
    },
    // Oferta própria (jogador dá `give`, quer `want`): quão ambiciosa é? (1 = justo)
    askRatio(give, want, now) {
      const fairWant = (give.amt * priceIndex(give.res, now)) / priceIndex(want.res, now);
      return want.amt / Math.max(1, fairWant);
    },
    // Decide quando (ou se) uma vizinha aceita a oferta própria
    fillDelay(ratio, rng) {
      if (ratio <= 0.9) return (2 + rng() * 4) * 60000;
      if (ratio <= 1.0) return (5 + rng() * 15) * 60000;
      if (ratio <= 1.1) return (20 + rng() * 40) * 60000;
      if (ratio <= 1.25) return rng() < 0.5 ? (60 + rng() * 90) * 60000 : null;
      return null; // ambicioso demais: ninguém aceita
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

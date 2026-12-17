/* Travian Idle — aventuras e expedições (funções puras, testáveis em Node) */
(function (root) {
  const TI = (root.TI = root.TI || {});
  const SLOT_MS = 3 * 3600000; // a lista de aventuras muda a cada 3 h
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  const TYPES = {
    ruins: { name: 'Ruínas Antigas', icon: 'nav_center', focus: { wood: 0.25, clay: 0.25, iron: 0.25, crop: 0.25 }, scroll: 0.25, risk: 1.0, mult: 1.0, blurb: 'Escombros de um templo cheios de tesouros espalhados.' },
    caravan: { name: 'Caravana Perdida', icon: 'nav_market', focus: { wood: 0.15, clay: 0.15, iron: 0.2, crop: 0.5 }, scroll: 0.1, risk: 0.7, mult: 1.0, blurb: 'Carroças abandonadas na estrada, com muita comida.' },
    bandits: { name: 'Covil de Bandidos', icon: 'catapult', focus: { wood: 0.1, clay: 0.1, iron: 0.6, crop: 0.2 }, scroll: 0.1, risk: 1.4, mult: 1.25, blurb: 'Perigoso, mas o butim em ferro compensa.' },
    shrine: { name: 'Santuário Esquecido', icon: 'nav_alliance', focus: { wood: 0.25, clay: 0.25, iron: 0.25, crop: 0.25 }, scroll: 0.7, risk: 0.8, mult: 0.5, blurb: 'Pouco ouro, mas costuma guardar pergaminhos antigos.' },
    hunt: { name: 'Grande Caçada', icon: 'crop', focus: { wood: 0.3, clay: 0.1, iron: 0.05, crop: 0.55 }, scroll: 0.05, risk: 0.9, mult: 1.0, blurb: 'Peles, madeira e carne em abundância.' },
  };
  const TYPE_ORDER = Object.keys(TYPES);
  const TIERS = [
    { req: 90, reward: 600, tag: 'Fácil' },
    { req: 260, reward: 1500, tag: 'Moderada' },
    { req: 620, reward: 3200, tag: 'Difícil' },
    { req: 1300, reward: 6000, tag: 'Perigosa' },
    { req: 2500, reward: 10000, tag: 'Lendária' },
  ];
  const TIER_W = [34, 30, 20, 11, 5];

  function hash(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function rngOf(str) {
    let a = hash(str);
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const slotOf = (ms) => Math.floor(ms / SLOT_MS);

  function options(seed, slot) {
    const rng = rngOf(`${String(seed).trim().toUpperCase()}|ADV|${slot}`);
    const out = [];
    const used = new Set();
    for (let i = 0; i < 3; i++) {
      let r = rng() * 100;
      let tier = 1;
      for (let k = 0; k < TIER_W.length; k++) {
        r -= TIER_W[k];
        if (r <= 0) { tier = k + 1; break; }
      }
      let type = TYPE_ORDER[Math.floor(rng() * TYPE_ORDER.length)];
      for (let g = 0; g < 4 && used.has(type); g++) type = TYPE_ORDER[Math.floor(rng() * TYPE_ORDER.length)];
      used.add(type);
      const T = TIERS[tier - 1];
      out.push({
        id: `${slot}_${i}`,
        slot,
        idx: i,
        type,
        tier,
        durationMin: Math.round(15 + tier * 20 + rng() * 10),
        req: Math.round(T.req * (0.9 + rng() * 0.2)),
        total: Math.round(T.reward * TYPES[type].mult),
      });
    }
    return out;
  }

  // Força de um grupo: média de ataque e defesa, com as pesquisas aplicadas
  function power(troops, cfg, atkMult, defMult) {
    let p = 0;
    for (const u in troops) {
      const c = cfg[u];
      if (!c || u === 'settler') continue;
      p += (Number(troops[u]) || 0) * (c.atk * (atkMult || 1) + c.def * (defMult || 1)) / 2;
    }
    return Math.round(p);
  }

  const successChance = (ratio) => clamp((ratio - 0.4) / 1.0, 0.08, 0.97);
  const maxActive = (barLvl) => 1 + (barLvl >= 4 ? 1 : 0) + (barLvl >= 8 ? 1 : 0);
  const minPower = (opt) => Math.ceil(opt.req * 0.5);

  // mult: { adv, loss } da pesquisa; speedMult acelera a duração
  function durationMs(opt, speedMult) {
    return Math.max(60000, Math.round((opt.durationMin * 60000) / Math.max(0.5, speedMult || 1)));
  }

  function resolve(opt, pow, mult, rnd) {
    const ratio = pow / Math.max(1, opt.req);
    const T = TYPES[opt.type];
    const success = rnd() < successChance(ratio);
    let lossRate = success ? clamp((0.035 * opt.tier * T.risk) / Math.max(0.6, ratio), 0, 0.4) : 0.3 + 0.2 * rnd();
    lossRate = clamp(lossRate * ((mult && mult.loss) || 1), 0, 0.9);
    const factor = (success ? 1 : 0.15) * (0.85 + rnd() * 0.3) * ((mult && mult.adv) || 1);
    const rewards = {};
    for (const r of ['wood', 'clay', 'iron', 'crop']) rewards[r] = Math.round(opt.total * T.focus[r] * factor);
    let scrolls = 0;
    if (success && rnd() < T.scroll) scrolls = 1 + (opt.tier >= 4 && rnd() < 0.4 ? 1 : 0);
    return { success, ratio, lossRate, rewards, scrolls };
  }

  TI.adv = { SLOT_MS, TYPES, TIERS, slotOf, options, power, successChance, maxActive, minPower, durationMs, resolve };
})(typeof window !== 'undefined' ? window : globalThis);

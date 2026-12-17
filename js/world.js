/* Travian Idle — mundo vivo: senhores NPC com personalidade, alianças simuladas,
   diplomacia, espionagem, ranking e oásis (funções puras, testáveis em Node) */
(function (root) {
  const TI = (root.TI = root.TI || {});

  function hashSeed(str) {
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
    let a = hashSeed(str);
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------------- Personalidades ----------------
  const PERS = {
    warlord: { id: 'warlord', label: 'Belicoso', icon: 'catapult', def: 1.25, loot: 1.0, spyDef: 1.2, regen: 1, baseRel: -30, raidW: 1, atk: 1.15, rate: 16, blurb: 'Guerreiro agressivo: defesa alta e gosta de atacar vizinhos hostis.' },
    merchant: { id: 'merchant', label: 'Mercador', icon: 'nav_market', def: 0.8, loot: 1.4, spyDef: 0.8, regen: 1, baseRel: 15, raidW: 0, atk: 0.8, rate: 12, blurb: 'Defesa fraca e armazéns cheios. Adora presentes e nunca ataca.' },
    turtle: { id: 'turtle', label: 'Defensivo', icon: 'nav_alliance', def: 1.6, loot: 0.9, spyDef: 1.0, regen: 0.5, baseRel: 0, raidW: 0, atk: 0.8, rate: 10, blurb: 'Fortaleza: defesa muito alta e recupera tropas rápido. Não ataca.' },
    sly: { id: 'sly', label: 'Ardiloso', icon: 'scout', def: 1.0, loot: 1.1, spyDef: 2.0, regen: 1, baseRel: -5, raidW: 0.35, atk: 0.9, rate: 13, blurb: 'Espiões dele pegam os seus: informação imprecisa. Ataca só às vezes.' },
  };
  const PERS_ORDER = ['warlord', 'sly', 'merchant', 'turtle'];

  // ---------------- Alianças NPC ----------------
  const ALLIANCES = [
    { id: 'ldn', tag: 'LDN', name: 'Legião do Norte', tone: 'Guerreira', color: '#dc2626' },
    { id: 'cfe', tag: 'CFE', name: 'Corvos de Ferro', tone: 'Astuta', color: '#6b7280' },
    { id: 'mdd', tag: 'MDD', name: 'Mercadores do Delta', tone: 'Comerciante', color: '#d97706' },
    { id: 'gdc', tag: 'GDC', name: 'Guardiões do Cedro', tone: 'Defensiva', color: '#059669' },
  ];

  const FIRST = ['Brenno', 'Hadrian', 'Ulrich', 'Sigrun', 'Tarquin', 'Marga', 'Odovak', 'Livia', 'Cato', 'Freya', 'Dagomar', 'Aelia', 'Rurik', 'Selene', 'Gaius', 'Thora', 'Vortigern', 'Isolde', 'Lucan', 'Bjorn', 'Cassia', 'Ragnar', 'Nerea', 'Ambrosius'];
  const FIRST2 = ['Alaric', 'Brigid', 'Corvus', 'Drusa', 'Eadric', 'Fulvia', 'Gunnar', 'Helga', 'Ivar', 'Julia', 'Kaelen', 'Lothar', 'Mirela', 'Nestor', 'Orla', 'Pelagius', 'Quirin', 'Rowena', 'Soren', 'Tullia', 'Uther', 'Valeria', 'Wulfric', 'Xenia', 'Yngvar', 'Zenobia', 'Aldous', 'Britta', 'Cyrus', 'Dalia', 'Egil', 'Fabia', 'Godric', 'Hilda', 'Ignis', 'Jorund', 'Kyra', 'Leif', 'Maren', 'Nolan'];
  const EPI = {
    warlord: ['o Saqueador', 'Punho de Ferro', 'o Implacável', 'Mão Sangrenta'],
    merchant: ['o Mercador', 'Língua de Ouro', 'o Negociante', 'Bolsa Cheia'],
    turtle: ['o Guardião', 'Escudo Eterno', 'a Sentinela', 'Muralha Viva'],
    sly: ['a Raposa', 'o Sombrio', 'Olho de Corvo', 'o Astuto'],
  };
  const HOME_ALLIANCE = { warlord: 0, sly: 1, merchant: 2, turtle: 3 };

  const poolCache = {};
  function lords(seed) {
    const key = String(seed || '').trim().toUpperCase();
    if (poolCache[key]) return poolCache[key];
    const rng = rngOf(key + '|LORDS');
    const names = FIRST.slice();
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
    const out = names.map((nm, i) => {
      const pers = PERS_ORDER[i % 4];
      const epi = EPI[pers][Math.floor(rng() * EPI[pers].length)];
      const ai = rng() < 0.25 ? Math.floor(rng() * ALLIANCES.length) : HOME_ALLIANCE[pers];
      return {
        id: 'L' + String(i).padStart(2, '0'),
        name: `${nm} ${epi}`,
        short: nm,
        pers,
        allianceId: ALLIANCES[ai].id,
        base: Math.round(25 + rng() * 95),
        rate: +(PERS[pers].rate * (0.8 + rng() * 0.5)).toFixed(2),
        villages: 1 + Math.floor(rng() * 4),
      };
    });
    // senhores extras (mundo maior): mantêm os 24 primeiros idênticos aos saves antigos
    const names2 = FIRST2.slice();
    for (let i = names2.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [names2[i], names2[j]] = [names2[j], names2[i]];
    }
    names2.forEach((nm, k) => {
      const i = out.length;
      const pers = PERS_ORDER[(k + 1) % 4];
      const epi = EPI[pers][Math.floor(rng() * EPI[pers].length)];
      const ai = rng() < 0.25 ? Math.floor(rng() * ALLIANCES.length) : HOME_ALLIANCE[pers];
      out.push({
        id: 'L' + String(i).padStart(2, '0'),
        name: `${nm} ${epi}`,
        short: nm,
        pers,
        allianceId: ALLIANCES[ai].id,
        base: Math.round(25 + rng() * 95),
        rate: +(PERS[pers].rate * (0.8 + rng() * 0.5)).toFixed(2),
        villages: 1 + Math.floor(rng() * 4),
      });
    });
    poolCache[key] = out;
    return out;
  }
  function lordById(seed, id) {
    return lords(seed).find((l) => l.id === id) || null;
  }
  // ---------------- Territórios: o mapa é dividido em blocos de 12x12, cada um com um senhor dono ----------------
  const CELL = 12;
  const NCELL = Math.floor(150 / CELL) + 1; // 13 blocos por lado
  const cellIdx = (v) => clamp(Math.floor((v + 75) / CELL), 0, NCELL - 1);
  const terrCache = {};
  function territories(seed) {
    const key = String(seed || '').trim().toUpperCase();
    if (terrCache[key]) return terrCache[key];
    const pool = lords(seed);
    const rng = rngOf(key + '|TERR');
    const order = [];
    for (let i = 0; i < NCELL * NCELL; i++) order.push(i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const owner = new Array(NCELL * NCELL);
    order.forEach((cell, k) => (owner[cell] = pool[k % pool.length]));
    terrCache[key] = owner;
    return owner;
  }
  function territoryLord(seed, x, y) {
    return territories(seed)[cellIdx(y) * NCELL + cellIdx(x)];
  }
  // Algumas aldeias bárbaras do mapa têm um senhor de verdade (dono do território onde ficam)
  function tileLord(seed, x, y) {
    const r = rngOf(`${String(seed).trim().toUpperCase()}|LORDTILE|${x}|${y}`);
    if (r() >= 0.55) return null;
    return territoryLord(seed, x, y);
  }

  // ---------------- Distância: quanto mais longe, maior o butim ----------------
  const DIST_FREE = 5, DIST_RATE = 0.04, DIST_CAP = 1.5;
  function distMult(dist) {
    return 1 + Math.min(DIST_CAP, DIST_RATE * Math.max(0, dist - DIST_FREE));
  }

  // ---------------- Pontos de interesse raros (ruínas, fortalezas, mercados do deserto) ----------------
  const POI_CELL = 25;
  const POI_KINDS = {
    ruin: { id: 'ruin', name: 'Ruínas Antigas', label: 'Ruína', color: '#a78bfa', once: true },
    fortress: { id: 'fortress', name: 'Fortaleza Bárbara', label: 'Fortaleza', color: '#ef4444', respawnH: 72 },
    market: { id: 'market', name: 'Mercado do Deserto', label: 'Mercado', color: '#fbbf24', windowH: 6 },
  };
  const RELIC_PCT = 2; // % de produção por relíquia
  const poiCache = {};
  // baseAt(x,y) devolve o tipo-base do tile; só vales livres viram pontos de interesse
  function buildPois(seed, baseAt) {
    const key = String(seed || '').trim().toUpperCase();
    if (poiCache[key]) return poiCache[key];
    const map = new Map();
    const n = Math.ceil(151 / POI_CELL);
    for (let cy = 0; cy < n; cy++) {
      for (let cx = 0; cx < n; cx++) {
        const r = rngOf(`${key}|POI|${cx}|${cy}`);
        if (r() >= 0.6) continue;
        const kr = r();
        const kind = kr < 0.42 ? 'ruin' : kr < 0.78 ? 'fortress' : 'market';
        for (let tries = 0; tries < 40; tries++) {
          const x = -75 + cx * POI_CELL + Math.floor(r() * POI_CELL);
          const y = -75 + cy * POI_CELL + Math.floor(r() * POI_CELL);
          if (x > 75 || y > 75) continue;
          if (Math.hypot(x, y) < 8) continue;
          if (baseAt(x, y) !== 'valley') continue;
          map.set(`${x},${y}`, poiData(key, kind, x, y));
          break;
        }
      }
    }
    poiCache[key] = map;
    return map;
  }
  function poiData(key, kind, x, y) {
    const r = rngOf(`${key}|POID|${x}|${y}`);
    const dist = Math.hypot(x, y);
    const level = clamp(Math.floor(dist / 6) + 2 + Math.floor(r() * 3), 3, 18);
    const K = POI_KINDS[kind];
    const j = () => 0.9 + r() * 0.25;
    const out = { kind, level, name: K.name, label: K.label, x, y };
    if (kind === 'ruin') {
      out.defense = Math.round((120 + level * 70) * j());
      const base = 500 + level * 110;
      out.loot = { wood: Math.round(base * j()), clay: Math.round(base * j()), iron: Math.round(base * j()), crop: Math.round(base * j()) };
      out.relic = 1;
      out.name = `Ruínas Antigas Nv.${level}`;
    } else if (kind === 'fortress') {
      out.defense = Math.round((300 + level * 120) * j());
      const base = 1000 + level * 250;
      out.loot = { wood: Math.round(base * j()), clay: Math.round(base * j()), iron: Math.round(base * 1.1 * j()), crop: Math.round(base * 0.9 * j()) };
      out.name = `Fortaleza Bárbara Nv.${level}`;
    } else {
      out.defense = 0;
      out.loot = { wood: 0, clay: 0, iron: 0, crop: 0 };
    }
    return out;
  }
  function poiCooldownLeft(poi, rec, now) {
    if (!poi || !rec) return 0;
    if (poi.kind === 'ruin') return rec.doneAt ? Infinity : 0;
    if (poi.kind === 'fortress') return rec.lastAt ? Math.max(0, rec.lastAt + POI_KINDS.fortress.respawnH * 3600000 - now) : 0;
    return 0;
  }
  const relicPct = (n) => RELIC_PCT * Math.max(0, Number(n) || 0);

  const allianceById = (id) => ALLIANCES.find((a) => a.id === id) || null;

  // ---------------- Tempo e pontos ----------------
  const DAY = 86400000;
  function worldDays(state, now) {
    const start = state && state.peaceEndsAt > 0 ? state.peaceEndsAt - 21 * DAY : now;
    return clamp((now - start) / DAY, 0, 150);
  }
  function lordPoints(lord, days) {
    return Math.round(lord.base + lord.rate * Math.pow(days, 0.95));
  }
  function playerPoints(state) {
    let lv = 0;
    for (const v of state.villages || []) {
      for (const f of v.fields || []) lv += f.level || 0;
      for (const s of v.slots || []) if (s && s.buildingType) lv += s.level || 0;
    }
    const oases = (state.villages || []).reduce((n, v) => n + (v.oases || []).length, 0);
    const st = state.stats || {};
    const techLv = Object.values(state.tech || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    return Math.round(lv + 25 * Math.max(0, (state.villages || []).length - 1) + 3 * (st.battlesWon || 0) + 12 * oases + 6 * techLv + 4 * (st.expWon || 0) + Math.floor((st.trained || 0) / 10));
  }
  function ranking(state, now) {
    const days = worldDays(state, now);
    const rows = lords(state.worldSeed).map((l) => ({ id: l.id, name: l.name, points: lordPoints(l, days), allianceId: l.allianceId, pers: l.pers, villages: l.villages, you: false }));
    const mine = state.alliance ? `[${state.alliance.tag}]` : '';
    rows.push({ id: 'you', name: 'Você', points: playerPoints(state), allianceTag: mine, pers: null, villages: (state.villages || []).length, you: true });
    rows.sort((a, b) => b.points - a.points || (a.you ? -1 : 1));
    rows.forEach((r, i) => (r.rank = i + 1));
    return rows;
  }
  function allianceStrength(seed, allianceId, days) {
    return lords(seed).filter((l) => l.allianceId === allianceId).reduce((s, l) => s + lordPoints(l, days), 0);
  }
  function allianceRanking(state, now) {
    const days = worldDays(state, now);
    const rows = ALLIANCES.map((a) => ({
      id: a.id, tag: a.tag, name: a.name, you: false,
      members: lords(state.worldSeed).filter((l) => l.allianceId === a.id).length,
      points: allianceStrength(state.worldSeed, a.id, days),
    }));
    if (state.alliance) {
      const memberPts = (state.alliance.members || []).reduce((s, m) => s + Math.round((Number(m.power) || 0) / 6), 0);
      rows.push({ id: 'mine', tag: state.alliance.tag, name: state.alliance.name, you: true, members: 1 + (state.alliance.members || []).length, points: playerPoints(state) + memberPts });
    }
    rows.sort((a, b) => b.points - a.points);
    rows.forEach((r, i) => (r.rank = i + 1));
    return rows;
  }

  // ---------------- Relações e diplomacia ----------------
  function relation(state, lord) {
    const base = PERS[lord.pers].baseRel;
    const d = Number(state.relations && state.relations[lord.id]) || 0;
    return clamp(Math.round(base + d), -100, 100);
  }
  function relLabel(v) {
    if (v >= 60) return { t: 'Aliado', c: 'text-emerald-700' };
    if (v >= 25) return { t: 'Amistoso', c: 'text-emerald-600' };
    if (v > -15) return { t: 'Neutro', c: 'text-stone-600' };
    if (v > -45) return { t: 'Desconfiado', c: 'text-amber-700' };
    return { t: 'Hostil', c: 'text-red-700' };
  }
  const stanceOf = (state, allianceId) => (state.diplomacy && state.diplomacy[allianceId] && state.diplomacy[allianceId].status) || 'neutral';
  const pactCost = (state) => {
    const n = Object.values(state.diplomacy || {}).filter((d) => d && d.status === 'pact').length;
    return 400 * (1 + n);
  };
  const PEACE_COST = 300;
  const WAR_RAID_MULT = 1.2;
  const WAR_LOOT_MULT = 1.25;
  // Pontos de relação ganhos ao presentear (soma dos recursos)
  function giftGain(total, pers) {
    const g = Math.floor(total / 100) * (pers === 'merchant' ? 1.5 : 1);
    return clamp(Math.round(g), 0, 25);
  }
  // Pode atacar este alvo? (pacto bloqueia)
  function attackBlocked(state, lord) {
    if (!lord) return null;
    if (stanceOf(state, lord.allianceId) === 'pact') return `Pacto de não agressão com [${allianceById(lord.allianceId).tag}].`;
    return null;
  }
  // Ajuda militar dos pactos quando você é atacado
  function allyAid(state, now, defPow) {
    const days = worldDays(state, now);
    let aid = 0;
    const names = [];
    for (const a of ALLIANCES) {
      if (stanceOf(state, a.id) !== 'pact') continue;
      aid += allianceStrength(state.worldSeed, a.id, days) * 0.12;
      names.push(a.tag);
    }
    return { power: Math.round(Math.min(aid, defPow * 0.6 + 60)), names };
  }
  function tribute(state, allianceId, now) {
    const s = allianceStrength(state.worldSeed, allianceId, worldDays(state, now));
    const each = clamp(Math.round(50 + s * 0.04), 50, 400);
    return { wood: each, clay: each, iron: each, crop: each };
  }

  // Escolhe quem ataca você: senhores vizinhos hostis (ou bárbaros genéricos se não houver)
  function pickRaider(state, vx, vy, now, rnd, tileAt, radius) {
    const R = radius || 14;
    const cands = [];
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = vx + dx, y = vy + dy;
        const d = Math.hypot(dx, dy);
        if (d < 1 || d > R) continue;
        const t = tileAt(x, y);
        if (!t || t.type !== 'barbarian' || !t.lord) continue;
        const L = t.lord;
        const st = stanceOf(state, L.allianceId);
        if (st === 'pact') continue;
        const rel = relation(state, L);
        if (rel >= 25) continue;
        let w = PERS[L.pers].raidW;
        if (rel <= -45) w += 0.8;
        if (st === 'war') w += 1.2;
        if (w <= 0) continue;
        cands.push({ lord: L, x, y, w: w / (1 + d / 6), war: st === 'war' });
      }
    }
    if (!cands.length) return null;
    const tot = cands.reduce((s, c) => s + c.w, 0);
    let r = rnd() * tot;
    for (const c of cands) {
      r -= c.w;
      if (r <= 0) return c;
    }
    return cands[cands.length - 1];
  }

  // ---------------- Espionagem ----------------
  function counterIntel(tile) {
    if (!tile) return 3;
    if (tile.type === 'oasis' && tile.oasis) return 1 + tile.oasis.wildlifeLevel * 0.5;
    const lvl = tile.barbarian ? tile.barbarian.level : 3;
    const base = 2 + lvl * 0.7;
    return base * (tile.lord ? PERS[tile.lord.pers].spyDef : 1);
  }
  // n espiões contra uma defesa de espionagem; espMult vem da pesquisa
  function spy(n, counter, espMult, rnd) {
    const att = Math.max(0.1, n * (espMult || 1));
    const p = att / (att + counter);
    const ok = rnd() < Math.min(0.97, 0.15 + 0.85 * p);
    const dieP = ok ? (1 - p) * 0.6 : 0.55 + 0.4 * (1 - p);
    let lost = 0;
    for (let i = 0; i < n; i++) if (rnd() < dieP) lost++;
    if (!ok && lost === 0) lost = 1;
    return { ok, lost: Math.min(n, lost), p, accuracy: clamp(p, 0.2, 0.98) };
  }
  // Defesa reportada com ruído conforme a precisão
  function noisy(value, accuracy, sly, rnd) {
    const amp = (1 - accuracy) * 0.4 * (sly ? 1.5 : 1);
    return Math.max(0, Math.round(value * (1 + (rnd() * 2 - 1) * amp)));
  }
  const INTEL_FRESH_MS = 2 * 3600000;
  const intelFresh = (it, now) => !!it && now - it.at < INTEL_FRESH_MS;

  // ---------------- Oásis ----------------
  const ANIMALS = [
    { upto: 2, text: 'Ratos do deserto e corvos' },
    { upto: 4, text: 'Cobras e hienas' },
    { upto: 7, text: 'Lobos e javalis' },
    { upto: 10, text: 'Leões e tigres' },
    { upto: 99, text: 'Elefantes e crocodilos' },
  ];
  const animalsOf = (lvl) => (ANIMALS.find((a) => lvl <= a.upto) || ANIMALS[ANIMALS.length - 1]).text;
  // Vagas de oásis por aldeia conforme a Residência
  const oasisSlots = (resLvl) => 1 + (resLvl >= 3 ? 1 : 0) + (resLvl >= 6 ? 1 : 0) + (resLvl >= 10 ? 1 : 0);
  const oasisBonuses = (o) => {
    const b = { wood: 0, clay: 0, iron: 0, crop: 0 };
    if (!o) return b;
    b[o.resource] += o.percent;
    if (o.res2) b[o.res2] += o.percent2;
    return b;
  };

  TI.world = {
    PERS, PERS_ORDER, ALLIANCES, hashSeed, rngOf,
    lords, lordById, tileLord, allianceById,
    worldDays, lordPoints, playerPoints, ranking, allianceRanking, allianceStrength,
    relation, relLabel, stanceOf, pactCost, PEACE_COST, WAR_RAID_MULT, WAR_LOOT_MULT, giftGain, attackBlocked, allyAid, tribute,
    CELL, NCELL, territories, territoryLord, distMult, DIST_FREE, DIST_RATE, DIST_CAP,
    POI_KINDS, POI_CELL, RELIC_PCT, buildPois, poiData, poiCooldownLeft, relicPct,
    pickRaider, counterIntel, spy, noisy, intelFresh, INTEL_FRESH_MS,
    animalsOf, oasisSlots, oasisBonuses,
  };
})(typeof window !== 'undefined' ? window : globalThis);

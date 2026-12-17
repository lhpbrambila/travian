// ========================================================================
// TRAVIAN IDLE V1.10.0 — ARTE DAS CONSTRUÇÕES + BIOMAS + CORREÇÃO COLONIZADORES + ÍCONES SVG + CLOUD SAVE
// ========================================================================
(function () {
  // Credenciais do Supabase configuradas:
  const SUPABASE_URL = 'https://eoydtyvtumsbnbgyyswx.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_iuh7jr1qlkVu-94enO-8Gg_0SUA85Ve';

  const STORAGE_KEY = 'travian_idle_v1_3_ghpages_save';
  const SESSION_KEY = 'travian_idle_v1_3_sb_session';
  const DEFAULT_SEED = 'TERRA-MEDIA-01';
  const PEACE_PERIOD_MS = 21 * 24 * 60 * 60 * 1000;
  const MAP_MIN = -75;
  const MAP_MAX = 75;
  const VIEWPORT_SIZE = 7;
  const MAX_FIELD_LEVEL = 10;
  const MAX_BUILDING_LEVEL = 10;
  const TI = window.TI;
  let curTech = TI.research.mults({}); // multiplicadores da pesquisa (atualizados a cada simulação)
  let curEvent = null; // evento global ativo (afeta tempo de obra e produção exibida)
  // Fila de obras: 2 vagas + 1 a cada 4 níveis do Edifício Principal (Nv.4: 3 vagas, Nv.8: 4 vagas)
  function queueLimit(v) {
    let mb = 0;
    for (const s of (v && v.slots) || []) if (s && s.buildingType === 'main_building') mb = Math.max(mb, s.level || 0);
    return 2 + Math.min(2, Math.floor(mb / 4));
  }
  const BASE_STORAGE = 800;
  const merchantsBusy = (st, villageId) =>
    (st.tradeCaravans || []).reduce(
      (s, c) => s + (c.fromVillageId === villageId ? (c.cargo.wood || 0) + (c.cargo.clay || 0) + (c.cargo.iron || 0) + (c.cargo.crop || 0) : 0),
      0
    ) +
    ((st.market && st.market.offers) || []).reduce((s, o) => s + (o.villageId === villageId ? o.give.amt : 0), 0);
  const MERCHANT_EXCHANGE_RATE = 0.75; // 200 por 150

  const FIELD_PROD_TABLE = [5, 12, 22, 38, 62, 96, 145, 215, 310, 440, 620];
  const STORAGE_BONUS_TABLE = [0, 1200, 2200, 3800, 6200, 9600, 14500, 21500, 31000, 44000, 62000];

  const FIELD_CONFIG = {
    wood: {
      label: 'Madeira',
      fieldName: 'Bosque',
      iconName: 'wood',
      baseCost: { wood: 40, clay: 100, iron: 50, crop: 60 },
      baseTime: 15,
      costMult: 1.65,
      timeMult: 1.68,
      badge: 'bg-emerald-950/80 text-emerald-200 border-emerald-700',
      tile: 'from-emerald-700 to-emerald-900 border-emerald-400',
      text: 'text-emerald-700',
      light: 'text-emerald-400',
      bar: 'bg-emerald-600',
    },
    clay: {
      label: 'Barro',
      fieldName: 'Poço de Barro',
      iconName: 'clay',
      baseCost: { wood: 80, clay: 40, iron: 80, crop: 50 },
      baseTime: 15,
      costMult: 1.65,
      timeMult: 1.68,
      badge: 'bg-orange-950/80 text-orange-200 border-orange-700',
      tile: 'from-orange-700 to-amber-900 border-orange-400',
      text: 'text-orange-700',
      light: 'text-orange-400',
      bar: 'bg-orange-600',
    },
    iron: {
      label: 'Ferro',
      fieldName: 'Mina de Ferro',
      iconName: 'iron',
      baseCost: { wood: 100, clay: 80, iron: 30, crop: 60 },
      baseTime: 18,
      costMult: 1.65,
      timeMult: 1.68,
      badge: 'bg-slate-800/90 text-slate-200 border-slate-600',
      tile: 'from-slate-600 to-slate-800 border-slate-300',
      text: 'text-slate-700',
      light: 'text-slate-300',
      bar: 'bg-slate-500',
    },
    crop: {
      label: 'Cereal',
      fieldName: 'Campo de Cereal',
      iconName: 'crop',
      baseCost: { wood: 70, clay: 90, iron: 70, crop: 20 },
      baseTime: 12,
      costMult: 1.65,
      timeMult: 1.64,
      badge: 'bg-amber-950/80 text-amber-200 border-amber-700',
      tile: 'from-amber-500 to-yellow-700 border-amber-300',
      text: 'text-amber-700',
      light: 'text-amber-300',
      bar: 'bg-amber-500',
    },
  };

  const BUILDING_CONFIG = {
    main_building: {
      name: 'Edifício Principal',
      tagline: 'Reduz tempo de obras e amplia a fila',
      desc: 'Sede administrativa da aldeia. Cada nível acima do 1 reduz em 4% o tempo de obras. A cada 4 níveis abre uma vaga extra na fila de construção (Nv.4: 3 vagas • Nv.8: 4 vagas).',
      baseCost: { wood: 70, clay: 40, iron: 60, crop: 20 },
      baseTime: 20,
      allowMultiple: false,
      reqs: [],
      grad: 'from-amber-700 to-stone-900 border-amber-400',
    },
    warehouse: {
      name: 'Armazém',
      tagline: 'Armazena Madeira, Barro e Ferro',
      desc: 'Aumenta a capacidade máxima de estoque dos três recursos brutos.',
      baseCost: { wood: 130, clay: 160, iron: 90, crop: 40 },
      baseTime: 22,
      allowMultiple: true,
      reqs: [{ b: 'main_building', lvl: 1, label: 'Edifício Principal Nv. 1' }],
      grad: 'from-emerald-700 to-stone-900 border-emerald-400',
    },
    granary: {
      name: 'Celeiro',
      tagline: 'Armazena Cereal',
      desc: 'Aumenta a capacidade máxima de armazenamento de cereal da aldeia.',
      baseCost: { wood: 80, clay: 100, iron: 70, crop: 20 },
      baseTime: 20,
      allowMultiple: true,
      reqs: [{ b: 'main_building', lvl: 1, label: 'Edifício Principal Nv. 1' }],
      grad: 'from-yellow-600 to-amber-900 border-yellow-300',
    },
    marketplace: {
      name: 'Mercado',
      tagline: 'Libera caravanas entre aldeias',
      desc: 'Permite enviar recursos entre suas aldeias (750 de carga por nível) e negociar com mercadores e vizinhas: trocas com preços que oscilam, ofertas próprias e o limite de carga em trânsito.',
      baseCost: { wood: 140, clay: 120, iron: 140, crop: 60 },
      baseTime: 26,
      allowMultiple: false,
      reqs: [
        { b: 'main_building', lvl: 3, label: 'Edifício Principal Nv. 3' },
        { b: 'warehouse', lvl: 1, label: 'Armazém Nv. 1' },
        { b: 'granary', lvl: 1, label: 'Celeiro Nv. 1' },
      ],
      grad: 'from-cyan-700 to-slate-900 border-cyan-400',
    },
    embassy: {
      name: 'Embaixada',
      tagline: 'Libera Aliança e bônus globais',
      desc: 'Permite fundar sua Aliança, recrutar comandantes aliados (1 por nível, até o Nv.5) e evoluir bônus permanentes de produção, ataque e comércio. A partir do Nv.6, cada nível reforça em +5% todos os bônus da Aliança (Nv.10: +25%).',
      baseCost: { wood: 180, clay: 150, iron: 130, crop: 70 },
      baseTime: 30,
      allowMultiple: false,
      reqs: [{ b: 'main_building', lvl: 2, label: 'Edifício Principal Nv. 2' }],
      grad: 'from-sky-700 to-indigo-950 border-sky-400',
    },
    barracks: {
      name: 'Quartel',
      tagline: 'Treina tropas e armas de cerco',
      desc: 'Permite recrutar Infantaria, Lanceiros, Guarda Pretoriana (Nv.3), Cavalaria, Espiões e Catapultas (Nv.5). Cada nível acima do 1 reduz em 3% o tempo de treino das tropas (Nv.10: -27%).',
      baseCost: { wood: 210, clay: 140, iron: 260, crop: 120 },
      baseTime: 32,
      allowMultiple: false,
      reqs: [
        { b: 'main_building', lvl: 3, label: 'Edifício Principal Nv. 3' },
        { f: 'crop', lvl: 2, label: 'Campo de Cereal Nv. 2' },
      ],
      grad: 'from-red-700 to-stone-900 border-red-400',
    },
    cranny: {
      name: 'Esconderijo',
      tagline: 'Protege recursos contra saques',
      desc: 'Oculta recursos de cada tipo contra ataques inimigos.',
      baseCost: { wood: 40, clay: 50, iron: 30, crop: 10 },
      baseTime: 16,
      allowMultiple: true,
      reqs: [{ b: 'main_building', lvl: 1, label: 'Edifício Principal Nv. 1' }],
      grad: 'from-indigo-700 to-slate-900 border-indigo-400',
    },
    city_wall: {
      name: 'Muralha',
      tagline: 'Protege contra invasores',
      desc: 'Contorna os campos de recursos da aldeia. Cada nível aumenta em 5% a defesa total, soma +10 de defesa base e reduz em 4% as perdas de recursos num saque (Nv.10: +50% defesa, +100 base, -40% perdas).',
      baseCost: { wood: 120, clay: 200, iron: 80, crop: 30 },
      baseTime: 28,
      allowMultiple: false,
      reqs: [{ b: 'main_building', lvl: 3, label: 'Edifício Principal Nv. 3' }],
      grad: 'from-stone-500 to-stone-900 border-stone-300',
    },
    residence: {
      name: 'Residência',
      tagline: 'Libera Colonizadores (Nv.5+)',
      desc: 'Permite recrutar Colonizadores (Nv.5) para fundar novas aldeias. A partir do Nv.6, cada nível reduz em 10% o tempo de treino dos Colonizadores (Nv.10: -50%). Define também as vagas de oásis da aldeia: 1 base, 2 no Nv.3, 3 no Nv.6 e 4 no Nv.10.',
      baseCost: { wood: 580, clay: 460, iron: 350, crop: 180 },
      baseTime: 45,
      allowMultiple: false,
      reqs: [{ b: 'main_building', lvl: 5, label: 'Edifício Principal Nv. 5' }],
      grad: 'from-purple-700 to-stone-900 border-purple-400',
    },
    academy: {
      name: 'Academia',
      tagline: 'Pesquisa melhorias militares',
      desc: 'Centro de estudos: libera a árvore de pesquisa (Armamento, Armadura, Logística, Pilhagem, Espionagem, Medicina e Cartografia). O nível da pesquisa não passa do nível da Academia, e cada nível acima do 1 reduz em 4% o tempo de pesquisa (até -50%). Veja na aba Quartel > Pesquisa.',
      baseCost: { wood: 420, clay: 360, iron: 440, crop: 160 },
      baseTime: 40,
      allowMultiple: false,
      reqs: [
        { b: 'main_building', lvl: 4, label: 'Edifício Principal Nv. 4' },
        { b: 'barracks', lvl: 2, label: 'Quartel Nv. 2' },
      ],
      grad: 'from-violet-700 to-stone-900 border-violet-400',
    },
  };

  const BUILDING_ORDER = [
    'main_building',
    'warehouse',
    'granary',
    'marketplace',
    'embassy',
    'barracks',
    'cranny',
    'residence',
    'academy',
  ];

  const UNIT_CONFIG = {
    legionnaire: {
      name: 'Infantaria Leve',
      role: 'Ataque & Saque',
      iconName: 'legionnaire',
      badgeBg: 'bg-amber-100 border-amber-300 text-amber-900',
      cost: { wood: 120, clay: 100, iron: 150, crop: 30 },
      trainSec: 18,
      atk: 45,
      def: 30,
      speed: 14,
      carry: 60,
      upkeep: 1,
      reqBuilding: 'barracks',
      reqLvl: 1,
    },
    spearman: {
      name: 'Lanceiro',
      role: 'Defesa Pesada',
      iconName: 'spearman',
      badgeBg: 'bg-sky-100 border-sky-300 text-sky-900',
      cost: { wood: 100, clay: 130, iron: 55, crop: 30 },
      trainSec: 16,
      atk: 15,
      def: 65,
      speed: 12,
      carry: 35,
      upkeep: 1,
      reqBuilding: 'barracks',
      reqLvl: 1,
    },
    praetorian: {
      name: 'Guarda Pretoriana',
      role: 'Elite Equilibrada',
      iconName: 'praetorian',
      badgeBg: 'bg-indigo-100 border-indigo-300 text-indigo-900',
      cost: { wood: 220, clay: 240, iron: 310, crop: 70 },
      trainSec: 28,
      atk: 85,
      def: 95,
      speed: 13,
      carry: 75,
      upkeep: 2,
      reqBuilding: 'barracks',
      reqLvl: 3,
    },
    equites: {
      name: 'Cavalaria Rápida',
      role: 'Assalto Veloz',
      iconName: 'equites',
      badgeBg: 'bg-emerald-100 border-emerald-300 text-emerald-900',
      cost: { wood: 320, clay: 280, iron: 360, crop: 100 },
      trainSec: 36,
      atk: 125,
      def: 50,
      speed: 28,
      carry: 140,
      upkeep: 3,
      reqBuilding: 'barracks',
      reqLvl: 1,
    },
    scout: {
      name: 'Espião',
      role: 'Reconhecimento',
      iconName: 'scout',
      badgeBg: 'bg-stone-200 border-stone-400 text-stone-800',
      cost: { wood: 90, clay: 80, iron: 40, crop: 20 },
      trainSec: 12,
      atk: 2,
      def: 10,
      speed: 38,
      carry: 10,
      upkeep: 1,
      reqBuilding: 'barracks',
      reqLvl: 1,
    },
    catapult: {
      name: 'Catapulta de Cerco',
      role: 'Demolição & Elite',
      iconName: 'catapult',
      badgeBg: 'bg-red-100 border-red-300 text-red-900',
      cost: { wood: 650, clay: 520, iron: 780, crop: 210 },
      trainSec: 55,
      atk: 310,
      def: 35,
      speed: 8,
      carry: 180,
      upkeep: 5,
      reqBuilding: 'barracks',
      reqLvl: 5,
    },
    settler: {
      name: 'Colonizador',
      role: 'Fundar Aldeia (3x)',
      iconName: 'settler',
      badgeBg: 'bg-purple-100 border-purple-300 text-purple-900',
      cost: { wood: 1400, clay: 1400, iron: 1400, crop: 1200 },
      trainSec: 60,
      atk: 0,
      def: 40,
      speed: 10,
      carry: 250,
      upkeep: 2,
      reqBuilding: 'residence',
      reqLvl: 5,
    },
  };

  const UNIT_ORDER = [
    'legionnaire',
    'spearman',
    'praetorian',
    'equites',
    'scout',
    'catapult',
    'settler',
  ];

  const ALLIANCE_NPCS = [
    { id: 'npc_1', name: 'Legado Marcus', role: 'Estrategista', power: 420 },
    { id: 'npc_2', name: 'Centuriã Helena', role: 'Comandante de Cavalaria', power: 680 },
    { id: 'npc_3', name: 'Tribuno Cassius', role: 'Mestre de Suprimentos', power: 950 },
    { id: 'npc_4', name: 'Prefeita Valéria', role: 'Engenheira de Cerco', power: 1320 },
    { id: 'npc_5', name: 'Cônsul Aurelius', role: 'Guardião da Fronteira', power: 1750 },
  ];

  const FIELD_POSITIONS = [
    { id: 1, type: 'wood', x: 35, y: 11 },
    { id: 2, type: 'crop', x: 54, y: 10 },
    { id: 3, type: 'wood', x: 71, y: 17 },
    { id: 4, type: 'iron', x: 84, y: 31 },
    { id: 5, type: 'clay', x: 88, y: 49 },
    { id: 6, type: 'clay', x: 83, y: 68 },
    { id: 7, type: 'iron', x: 70, y: 82 },
    { id: 8, type: 'crop', x: 52, y: 88 },
    { id: 9, type: 'crop', x: 33, y: 85 },
    { id: 10, type: 'wood', x: 18, y: 74 },
    { id: 11, type: 'clay', x: 11, y: 57 },
    { id: 12, type: 'crop', x: 13, y: 37 },
    { id: 13, type: 'iron', x: 22, y: 21 },
    { id: 14, type: 'crop', x: 43, y: 27 },
    { id: 15, type: 'clay', x: 64, y: 33 },
    { id: 16, type: 'wood', x: 65, y: 63 },
    { id: 17, type: 'iron', x: 38, y: 69 },
    { id: 18, type: 'crop', x: 28, y: 48 },
  ];

  const TRIBES = [
    'Acampamento Teutão',
    'Aldeia Gaulesa Rebelde',
    'Forte dos Saqueadores',
    'Guarnição Nômade',
    'Posto Avançado Bárbaro',
  ];

  // ======================================================================
  // BIBLIOTECA DE ÍCONES VETORIAIS SVG TEMÁTICOS (ZERO EMOJIS DE SISTEMA)
  // ======================================================================
  function svgIcon(name, cls = 'w-4 h-4') {
    const paths = {
      wood: '<path d="M12 2L6 10h4l-3 6h10l-3-6h4L12 2z"/><path d="M12 16v6M9 22h6"/>',
      clay: '<path d="M4 17l4-8 4 5 4-6 4 9H4z"/><path d="M3 20h18"/>',
      iron: '<polygon points="12 3 20 8 20 16 12 21 4 16 4 8 12 3"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="4" y1="8" x2="20" y2="8"/>',
      crop: '<path d="M12 22V7"/><path d="M12 11c-3 0-5-2-5-5 3 0 5 2 5 5z"/><path d="M12 11c3 0 5-2 5-5-3 0-5 2-5 5z"/><path d="M12 16c-3 0-5-2-5-5 3 0 5 2 5 5z"/><path d="M12 16c3 0 5-2 5-5-3 0-5 2-5 5z"/>',
      legionnaire: '<path d="M14.5 3.5l6 6-11 11H3.5v-6l11-11z"/><path d="M13 5l6 6"/><path d="M3 21l4-4"/>',
      spearman: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="12" y1="7" x2="12" y2="17"/>',
      praetorian: '<path d="M6 12a6 6 0 0112 0v5H6v-5z"/><path d="M12 2v4"/><path d="M9 3h6"/><path d="M9 17v3h6v-3"/>',
      equites: '<path d="M19 7l-3-3-5 2-3 5-3 2v4h4l2-2 4 1 3-4 1-5z"/><circle cx="15" cy="7" r="1"/>',
      scout: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
      catapult: '<circle cx="7" cy="18" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M4 18h16"/><path d="M15 18L7 6"/><circle cx="6" cy="5" r="2"/><path d="M11 18v-5l4 5"/>',
      settler: '<path d="M5 3v18"/><path d="M5 4h11l-2 4 2 4H5"/>',
      nav_fields: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      nav_center: '<path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/><path d="M9 21v-6h6v6"/>',
      nav_barracks: '<path d="M14.5 3.5l6 6-11 11H3.5v-6l11-11z"/><path d="M3.5 3.5l6 6 11 11h-6l-11-11z"/>',
      nav_market: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-2 5h4l-2-5z"/><path d="M19 7l-2 5h4l-2-5z"/><path d="M8 21h8"/>',
      nav_alliance: '<path d="M12 2l8 4v6c0 5.5-3.8 9.8-8 11-4.2-1.2-8-5.5-8-11V6l8-4z"/>',
      nav_map: '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>',
      nav_progress: '<path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 01-10 0V4z"/><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3"/>',
      bell: '<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/>',
      star: '<polygon points="12 2 15 9 22 9.5 16.5 14 18.5 21 12 17 5.5 21 7.5 14 2 9.5 9 9 12 2"/>',
      offline: '<path d="M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0"/><line x1="3" y1="3" x2="21" y2="21"/>',
      nav_reports: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
      map_village: '<path d="M4 20h16"/><path d="M6 20V8l3-2 3 2 3-2 3 2v12"/><path d="M10 20v-5h4v5"/>',
      map_barbarian: '<path d="M12 3c-4 0-7 3-7 7 0 2.5 1.3 4.6 3 5.8V19h8v-3.2c1.7-1.2 3-3.3 3-5.8 0-4-3-7-7-7z"/><circle cx="9.5" cy="10" r="1"/><circle cx="14.5" cy="10" r="1"/>',
      map_oasis: '<path d="M4 18c2-1 4-1 6 0s4 1 6 0 4-1 4 0"/><path d="M12 17V8"/><path d="M12 8c-3-2-6-1-7 1"/><path d="M12 8c3-2 6-1 7 1"/><path d="M12 8c-2-3-5-3-6-1"/><path d="M12 8c2-3 5-3 6-1"/>',
      map_valley: '<path d="M3 18l6-9 4 6 3-4 5 7H3z"/>',
      caravan: '<rect x="3" y="6" width="13" height="9" rx="1.5"/><path d="M16 10h4l2 3v2h-6v-5z"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="18.5" cy="17.5" r="2"/>',
      swap: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 014-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 01-4 4H3"/>',
      cloud: '<path d="M17.5 19H9a7 7 0 116.71-9h1.79a4.5 4.5 0 110 9z"/>',
      sync: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>',
      alert: '<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      peace: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 12l6.3 6.3"/><path d="M12 12l-6.3 6.3"/>',
      sound_on: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 010 7.07"/><path d="M19.07 4.93a10 10 0 010 14.14"/>',
      sound_off: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
      save: '<path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
      locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>',
      arrow_up: '<polyline points="18 15 12 9 6 15"/>',
      arrow_down: '<polyline points="6 9 12 15 18 9"/>',
      arrow_left: '<polyline points="15 18 9 12 15 6"/>',
      arrow_right: '<polyline points="9 18 15 12 9 6"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      cross: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
      upload: '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      download: '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    };
    const d = paths[name] || '<circle cx="12" cy="12" r="8"/>';
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}" aria-hidden="true">${d}</svg>`;
  }

  // ======================================================================
  // CLIENTE REST NATIVO DO SUPABASE (PRESERVADO 100%)
  // ======================================================================
  const isSupabaseConfigured =
    SUPABASE_URL.startsWith('https://') &&
    !SUPABASE_URL.includes('COLE_AQUI') &&
    SUPABASE_ANON_KEY.length > 15;

  let cloud = {
    user: null,
    accessToken: null,
    refreshToken: null,
    status: isSupabaseConfigured ? 'disconnected' : 'unconfigured',
    lastSyncedAt: null,
    lastError: '',
    dirty: false,
  };

  function saveSessionToStorage() {
    try {
      if (cloud.user && cloud.accessToken) {
        localStorage.setItem(
          SESSION_KEY,
          JSON.stringify({
            user: cloud.user,
            accessToken: cloud.accessToken,
            refreshToken: cloud.refreshToken,
          })
        );
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (_) {}
  }

  async function sbRestFetch(path, options = {}) {
    const headers = {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }
    const res = await fetch(`${SUPABASE_URL}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (_) {}
    if (!res.ok) {
      const msg =
        (json && (json.msg || json.message || json.error_description || json.error)) ||
        `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return json;
  }

  async function refreshCloudSession() {
    if (!cloud.refreshToken) return false;
    try {
      const data = await sbRestFetch('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: { refresh_token: cloud.refreshToken },
      });
      if (data && data.access_token && data.user) {
        cloud.user = data.user;
        cloud.accessToken = data.access_token;
        cloud.refreshToken = data.refresh_token || cloud.refreshToken;
        saveSessionToStorage();
        return true;
      }
    } catch (_) {}
    return false;
  }

  // ======================================================================
  // HELPERS DE INICIALIZAÇÃO E MIGRAÇÃO SEGURA DO SAVE (24 SLOTS)
  // ======================================================================
  function makeFields(dist) {
    if (!dist) {
      return FIELD_POSITIONS.map((p) => ({ id: p.id, type: p.type, level: 0 }));
    }
    const types = [];
    for (let i = 0; i < (dist.wood || 4); i++) types.push('wood');
    for (let i = 0; i < (dist.clay || 4); i++) types.push('clay');
    for (let i = 0; i < (dist.iron || 4); i++) types.push('iron');
    for (let i = 0; i < (dist.crop || 6); i++) types.push('crop');
    while (types.length < 18) types.push('crop');
    return FIELD_POSITIONS.map((p, idx) => ({
      id: p.id,
      type: types[idx] || p.type,
      level: 0,
    }));
  }

  // Terreno especial #25: a Muralha, que envolve a aldeia (fora dos 24 terrenos comuns)
  const WALL_SLOT_ID = 25;

  function makeSlots() {
    return Array.from({ length: 25 }, (_, idx) => ({
      id: idx + 1,
      buildingType: idx === 0 ? 'main_building' : idx === 24 ? 'city_wall' : null,
      level: idx === 0 ? 1 : 0,
    }));
  }

  function normalizeSlots(rawSlots) {
    const list = Array.isArray(rawSlots) ? rawSlots : [];
    // Saves da v1.4.8 podem ter a Muralha num terreno comum: ela passa para o anel da aldeia
    const legacyWallLvl = list
      .filter((s) => s && s.id <= 24 && s.buildingType === 'city_wall')
      .reduce((m, s) => Math.max(m, Number(s.level) || 0), 0);
    return Array.from({ length: 25 }, (_, idx) => {
      const id = idx + 1;
      const found = list.find((s) => s && s.id === id) || (idx < 24 ? list[idx] : null);
      if (id === WALL_SLOT_ID) {
        return { id, buildingType: 'city_wall', level: Math.max(legacyWallLvl, found ? Number(found.level) || 0 : 0) };
      }
      if (found && found.buildingType === 'city_wall') return { id, buildingType: null, level: 0 };
      if (found) {
        return {
          id,
          buildingType: found.buildingType || null,
          level: Number(found.level) || 0,
        };
      }
      return {
        id,
        buildingType: idx === 0 ? 'main_building' : null,
        level: idx === 0 ? 1 : 0,
      };
    });
  }

  function makeTroops(partial) {
    const p = partial || {};
    return {
      legionnaire: Number(p.legionnaire) || 0,
      spearman: Number(p.spearman) || 0,
      praetorian: Number(p.praetorian) || 0,
      equites: Number(p.equites) || 0,
      scout: Number(p.scout) || 0,
      catapult: Number(p.catapult) || 0,
      settler: Number(p.settler) || 0,
    };
  }

  function getAllianceBonuses(alliance) {
    if (!alliance) {
      return { prodPct: 0, atkPct: 0, merchantPct: 0 };
    }
    const lvl = Math.max(1, Number(alliance.level) || 1);
    const boost = 1 + 0.05 * Math.max(0, Math.min(5, (Number(alliance.embLvl) || 0) - 5));
    const r1 = (x) => Math.round(x * 10) / 10;
    return {
      prodPct: r1(lvl * 4 * boost),
      atkPct: r1(lvl * 5 * boost),
      merchantPct: r1(lvl * 10 * boost),
    };
  }

  function getAllianceNextXp(level) {
    return Math.round(1500 * Math.pow(1.65, Math.max(0, level - 1)));
  }

  function multiplyCost(cost, count) {
    const n = Math.max(1, Math.floor(Number(count) || 1));
    return {
      wood: cost.wood * n,
      clay: cost.clay * n,
      iron: cost.iron * n,
      crop: cost.crop * n,
    };
  }

  function getMaxAffordableUnits(res, cost) {
    const byW = cost.wood > 0 ? Math.floor(res.wood / cost.wood) : 9999;
    const byC = cost.clay > 0 ? Math.floor(res.clay / cost.clay) : 9999;
    const byI = cost.iron > 0 ? Math.floor(res.iron / cost.iron) : 9999;
    const byF = cost.crop > 0 ? Math.floor(res.crop / cost.crop) : 9999;
    return Math.max(0, Math.min(byW, byC, byI, byF));
  }

  // ======================================================================
  // MOTOR DE ÁUDIO SINTETIZADO (WEB AUDIO API)
  // ======================================================================
  const sfx = (() => {
    let ctx = null;
    return {
      play(enabled, kind) {
        if (!enabled) return;
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          if (!ctx) ctx = new AudioCtx();
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          const now = ctx.currentTime;
          const notes =
            kind === 'alert'
              ? [587.33, 440, 587.33]
              : kind === 'defeat'
              ? [293.66, 220]
              : [392, 523.25, 659.25];
          notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = kind === 'alert' ? 'square' : 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.11);
            gain.gain.setValueAtTime(0.06, now + idx * 0.11);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.18);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.11);
            osc.stop(now + idx * 0.11 + 0.2);
          });
        } catch (_) {}
      },
    };
  })();

  // ======================================================================
  // GERADOR DETERMINÍSTICO DE MAPA (FNV-1a + MULBERRY32)
  // ======================================================================
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ======================================================================
  // BIOMAS (V1.6.0): regiões coerentes do mapa, derivadas só da seed e das coordenadas.
  // Efeitos: produção da aldeia, defesa da aldeia e força/saque dos inimigos no terreno.
  // ======================================================================
  const RES_PT = { wood: 'Madeira', clay: 'Barro', iron: 'Ferro', crop: 'Cereal' };
  const BIOMES = {
    plains: {
      id: 'plains', label: 'Planície', prod: { crop: 10 }, def: 0, foeDef: 1, foeLoot: 1,
      hue: 98, hv: 22, sat: 38, lig: 30, mini: '#7cb342',
      scene: { g: ['#9ccc65', '#6fa84a', '#4f8a3a'], tuft: '#3f7d2c', dots: ['#fde68a', '#fecaca', '#ffffff', '#bfdbfe'], extra: null },
    },
    forest: {
      id: 'forest', label: 'Floresta', prod: { wood: 15, iron: -5 }, def: 5, foeDef: 1.05, foeLoot: 1,
      hue: 128, hv: 14, sat: 38, lig: 22, mini: '#1b5e2a',
      scene: { g: ['#6faa5a', '#4d8a42', '#366b33'], tuft: '#1f5a2a', dots: ['#fde68a', '#bbf7d0', '#ffffff'], extra: 'tree' },
    },
    hills: {
      id: 'hills', label: 'Colinas', prod: { clay: 15, wood: -5 }, def: 5, foeDef: 1, foeLoot: 1.05,
      hue: 76, hv: 16, sat: 40, lig: 33, mini: '#b5a642',
      scene: { g: ['#b5c96b', '#8fae52', '#6d9040'], tuft: '#5d7a2e', dots: ['#fde68a', '#fbcfe8', '#ffffff'], extra: 'mound' },
    },
    mountain: {
      id: 'mountain', label: 'Montanha', prod: { iron: 15, crop: -10 }, def: 10, foeDef: 1.15, foeLoot: 1.15,
      hue: 215, hv: 10, sat: 10, lig: 36, mini: '#7d8590',
      scene: { g: ['#a8b3a0', '#85957f', '#66765f'], tuft: '#5b6b57', dots: ['#e5e7eb', '#cbd5e1', '#9ca3af'], extra: 'rock' },
    },
    swamp: {
      id: 'swamp', label: 'Pântano', prod: { clay: 10, crop: -5 }, def: -5, foeDef: 1.1, foeLoot: 1.2,
      hue: 165, hv: 14, sat: 30, lig: 25, mini: '#3e6a5e',
      scene: { g: ['#8fa67a', '#6a8662', '#4b6a4f'], tuft: '#365a3f', dots: ['#bae6fd', '#d9f99d', '#ffffff'], extra: 'puddle' },
    },
    desert: {
      id: 'desert', label: 'Deserto', prod: { iron: 10, wood: -10, crop: -5 }, def: 0, foeDef: 0.9, foeLoot: 1.1,
      hue: 38, hv: 8, sat: 52, lig: 50, mini: '#cfae6a',
      scene: { g: ['#e6cf93', '#d2b573', '#b89654'], tuft: '#a67c3a', dots: ['#fde68a', '#fcd9a0', '#f5e1b0'], extra: 'dune' },
    },
  };
  const BIOME_FRIENDLY = ['plains', 'forest', 'hills'];

  function biomeHash(ix, iy, s) {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(s | 0, 2147483647)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function biomeNoise(x, y, sc, s) {
    const gx = x / sc;
    const gy = y / sc;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    let fx = gx - ix;
    let fy = gy - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = biomeHash(ix, iy, s);
    const b = biomeHash(ix + 1, iy, s);
    const c = biomeHash(ix, iy + 1, s);
    const d = biomeHash(ix + 1, iy + 1, s);
    const t = a + (b - a) * fx;
    return t + (c + (d - c) * fx - t) * fy;
  }

  let biomeCacheSeed = null;
  let biomeSeedNum = 0;
  const biomeCache = new Map();

  function biomeAt(worldSeed, x, y) {
    const seed = String(worldSeed || '').trim().toUpperCase();
    if (seed !== biomeCacheSeed) {
      biomeCache.clear();
      biomeCacheSeed = seed;
      biomeSeedNum = hashSeed(seed) | 0;
    }
    const k = (x + 400) * 1000 + (y + 400);
    let id = biomeCache.get(k);
    if (!id) {
      const s = biomeSeedNum;
      const e = 0.65 * biomeNoise(x, y, 18, s + 11) + 0.35 * biomeNoise(x, y, 8, s + 112);
      const m = 0.65 * biomeNoise(x, y, 18, s + 977) + 0.35 * biomeNoise(x, y, 8, s + 1078);
      id = e >= 0.7 ? 'mountain' : e >= 0.6 ? 'hills' : m < 0.32 ? 'desert' : m >= 0.68 ? 'swamp' : m >= 0.54 ? 'forest' : 'plains';
      biomeCache.set(k, id);
    }
    return id;
  }

  function biomeOfVillage(village, worldSeed) {
    const seed = worldSeed || (typeof state === 'object' && state && state.worldSeed) || DEFAULT_SEED;
    return BIOMES[biomeAt(seed, village.x, village.y)];
  }

  const poiMaps = {};
  function poiMapOf(worldSeed) {
    const k = String(worldSeed).trim().toUpperCase();
    return poiMaps[k] || (poiMaps[k] = TI.world.buildPois(worldSeed, (x, y) => generateTileBase(worldSeed, x, y).type));
  }

  function generateTile(worldSeed, x, y) {
    let t = generateTileBase(worldSeed, x, y);
    const b = BIOMES[biomeAt(worldSeed, x, y)];
    if (t.type === 'valley') {
      const P = poiMapOf(worldSeed).get(`${x},${y}`);
      if (P) t = { x, y, type: 'poi', poi: { ...P, loot: { ...P.loot } } };
    }
    t.biome = b.id;
    if (t.type === 'barbarian' && t.barbarian) {
      const br = t.barbarian;
      br.defense = Math.round(br.defense * b.foeDef);
      for (const k of ['wood', 'clay', 'iron', 'crop']) br.loot[k] = Math.round(br.loot[k] * b.foeLoot);
      const lord = TI.world.tileLord(worldSeed, x, y);
      if (lord) {
        const P = TI.world.PERS[lord.pers];
        t.lord = lord;
        br.defense = Math.round(br.defense * P.def);
        for (const k of ['wood', 'clay', 'iron', 'crop']) br.loot[k] = Math.round(br.loot[k] * P.loot);
        br.name = `${lord.name} Nv.${br.level}`;
      }
    } else if (t.type === 'oasis' && t.oasis) {
      t.oasis.defMult = b.foeDef;
    }
    return t;
  }

  function generateTileBase(worldSeed, x, y) {
    const rng = mulberry32(hashSeed(`${worldSeed.trim().toUpperCase()}|${x}|${y}`));
    const roll = rng();
    const dist = Math.hypot(x, y);

    if (roll < 0.18) {
      const rRoll = rng();
      const resource =
        rRoll < 0.25 ? 'wood' : rRoll < 0.5 ? 'clay' : rRoll < 0.75 ? 'iron' : 'crop';
      const percent = rng() < 0.28 ? 50 : 25;
      const wildlifeLevel = Math.min(12, Math.max(1, Math.floor(dist / 7) + 1));
      const oasisObj = {
        x,
        y,
        type: 'oasis',
        oasis: {
          resource,
          percent,
          label: `+${percent}% ${FIELD_CONFIG[resource].label}`,
          wildlifeLevel,
        },
      };
      const dualRoll = rng();
      if (dualRoll < 0.14) {
        const others = ['wood', 'clay', 'iron', 'crop'].filter((r) => r !== resource);
        const res2 = others[Math.floor(rng() * others.length)];
        oasisObj.oasis.res2 = res2;
        oasisObj.oasis.percent2 = 25;
        oasisObj.oasis.label = `+${percent}% ${FIELD_CONFIG[resource].label} e +25% ${FIELD_CONFIG[res2].label}`;
        oasisObj.oasis.wildlifeLevel = Math.min(14, wildlifeLevel + 2);
      }
      return oasisObj;
    }

    if (roll < 0.27) {
      const level = Math.min(15, Math.max(1, Math.floor(dist / 6) + Math.floor(rng() * 2) + 1));
      const mult = 0.75 + level * 0.48;
      const tribe = TRIBES[Math.floor(rng() * TRIBES.length)];
      return {
        x,
        y,
        type: 'barbarian',
        barbarian: {
          name: `${tribe} Nv.${level}`,
          level,
          defense: Math.round((85 + level * 68) * (0.9 + rng() * 0.25)),
          loot: {
            wood: Math.round((190 + rng() * 230) * mult),
            clay: Math.round((190 + rng() * 230) * mult),
            iron: Math.round((170 + rng() * 210) * mult),
            crop: Math.round((210 + rng() * 260) * mult),
          },
        },
      };
    }

    const vRoll = rng();
    let distCfg = { wood: 4, clay: 4, iron: 4, crop: 6, label: '4-4-4-6', rare: false };
    if (vRoll < 0.05) distCfg = { wood: 1, clay: 1, iron: 1, crop: 15, label: '15-Cereais', rare: true };
    else if (vRoll < 0.16) distCfg = { wood: 3, clay: 3, iron: 3, crop: 9, label: '9-Cereais', rare: true };
    else if (vRoll < 0.34) distCfg = { wood: 5, clay: 4, iron: 3, crop: 6, label: '5-4-3-6', rare: false };
    else if (vRoll < 0.52) distCfg = { wood: 3, clay: 5, iron: 4, crop: 6, label: '3-5-4-6', rare: false };
    else if (vRoll < 0.7) distCfg = { wood: 4, clay: 3, iron: 5, crop: 6, label: '4-3-5-6', rare: false };

    return { x, y, type: 'valley', valley: distCfg };
  }

  function getSpawnCoords(seed) {
    const rng = mulberry32(hashSeed(`${seed.trim().toUpperCase()}|PLAYER_SPAWN`));
    const x0 = Math.floor(rng() * 111) - 55;
    const y0 = Math.floor(rng() * 111) - 55;
    // a capital nasce em Planície, Floresta ou Colinas (o ponto sorteado, ou o mais próximo que seja)
    for (let r = 0; r <= 14; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = x0 + dx;
          const y = y0 + dy;
          if (Math.abs(x) > 70 || Math.abs(y) > 70) continue;
          if (BIOME_FRIENDLY.includes(biomeAt(seed, x, y))) return { x, y };
        }
      }
    }
    return { x: x0, y: y0 };
  }

  function createVillage(id, name, x, y, dist) {
    return {
      id,
      name,
      x,
      y,
      oases: [],
      garrison: [],
      renamed: false,
      resources: { wood: 750, clay: 750, iron: 750, crop: 750 },
      fields: makeFields(dist),
      slots: makeSlots(),
      queue: [],
      troops: makeTroops(),
      training: [],
    };
  }

  function createInitialState(seed = DEFAULT_SEED, capName = 'Roma (Capital)') {
    const cleanSeed = (seed || DEFAULT_SEED).trim().toUpperCase();
    const spawn = getSpawnCoords(cleanSeed);
    const v1 = createVillage('v_1', (capName || 'Roma (Capital)').trim(), spawn.x, spawn.y);
    const now = Date.now();
    return {
      worldSeed: cleanSeed,
      peaceEndsAt: now + PEACE_PERIOD_MS,
      activeVillageId: v1.id,
      villages: [v1],
      barbarianStates: {},
      incomingAttacks: [],
      nextRaidCheckAt: now + PEACE_PERIOD_MS + 90000,
      marches: [],
      tradeCaravans: [],
      alliance: null,
      reports: [],
      stats: TI.stats.defaults(),
      history: [],
      missionsClaimed: {},
      event: null,
      nextEventAt: now + 3 * 3600000,
      market: { taken: {}, offers: [] },
      alertState: {},
      tech: {},
      research: null,
      expeditions: [],
      advTaken: {},
      pois: {},
      relics: 0,
      markets: {},
      scrolls: 0,
      intel: {},
      relations: {},
      diplomacy: {},
      soundEnabled: true,
      progressAt: 0,
      lastUpdated: now,
    };
  }

  // ======================================================================
  // V1.5.0 — HELPERS: escape de HTML, fila efetiva, migração e conflito de saves
  // ======================================================================
  let pushInFlight = false;
  let pushTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  // Maior nível alvo já enfileirado para um campo ou terreno
  function queuedTargetLevel(v, kind, targetId) {
    let lvl = 0;
    for (const q of v.queue || []) {
      if (q.kind === kind && q.targetId === targetId) lvl = Math.max(lvl, Number(q.targetLevel) || 0);
    }
    return lvl;
  }

  function effectiveFieldLevel(v, f) {
    return Math.max(f.level || 0, queuedTargetLevel(v, 'field', f.id));
  }

  // Terreno considerando as obras já na fila (tipo e nível "efetivos")
  function effectiveSlot(v, s) {
    let type = s.buildingType || null;
    let level = s.level || 0;
    for (const q of v.queue || []) {
      if (q.kind === 'building' && q.targetId === s.id) {
        if (!type && q.bType) type = q.bType;
        level = Math.max(level, Number(q.targetLevel) || 0);
      }
    }
    return { id: s.id, buildingType: type, level, builtLevel: s.level || 0 };
  }

  function progressScore(st) {
    if (!st || !Array.isArray(st.villages)) return 0;
    let total = 0;
    for (const vl of st.villages) {
      for (const f of vl.fields || []) total += Number(f.level) || 0;
      for (const sl of vl.slots || []) total += sl && sl.buildingType ? Number(sl.level) || 0 : 0;
    }
    return total + Math.max(0, st.villages.length - 1) * 50;
  }

  // Normaliza qualquer save (local, nuvem, importado) para o formato atual
  function migrateState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.villages) || raw.villages.length === 0) return null;
    const now = Date.now();
    const n = (x, d) => (Number.isFinite(Number(x)) ? Number(x) : d);
    const s = { ...raw };
    s.worldSeed = String(s.worldSeed || DEFAULT_SEED).trim().toUpperCase();
    if (typeof s.peaceEndsAt !== 'number') s.peaceEndsAt = 0;
    s.lastUpdated = Math.min(now, n(s.lastUpdated, now));
    s.nextRaidCheckAt = n(s.nextRaidCheckAt, s.lastUpdated + 120000);
    s.progressAt = n(s.progressAt, 0);
    s.soundEnabled = s.soundEnabled !== false;
    s.barbarianStates = s.barbarianStates && typeof s.barbarianStates === 'object' ? s.barbarianStates : {};
    s.incomingAttacks = Array.isArray(s.incomingAttacks) ? s.incomingAttacks : [];
    s.tradeCaravans = Array.isArray(s.tradeCaravans) ? s.tradeCaravans : [];
    s.reports = Array.isArray(s.reports) ? s.reports : [];
    s.stats = TI.stats.ensure(s.stats);
    s.history = (Array.isArray(s.history) ? s.history : []).filter((h) => h && Number.isFinite(Number(h.t)) && h.p && typeof h.p === 'object').slice(-TI.stats.MAX_SAMPLES);
    s.missionsClaimed = s.missionsClaimed && typeof s.missionsClaimed === 'object' ? s.missionsClaimed : {};
    s.event = s.event && TI.events.TYPES[s.event.type] && Number(s.event.endsAt) > now ? s.event : null;
    s.nextEventAt = n(s.nextEventAt, now + 35 * 60000);
    s.market = {
      taken: s.market && s.market.taken && typeof s.market.taken === 'object' ? s.market.taken : {},
      offers: (s.market && Array.isArray(s.market.offers) ? s.market.offers : []).filter((o) => o && o.give && o.want && TI.market.RES.includes(o.give.res) && TI.market.RES.includes(o.want.res)),
    };
    s.alertState = s.alertState && typeof s.alertState === 'object' ? s.alertState : {};
    s.tech = {};
    for (const id of TI.research.ORDER) s.tech[id] = TI.research.level(raw.tech, id);
    s.research = raw.research && TI.research.TECHS[raw.research.id] && Number(raw.research.endsAt) > 0 ? { id: raw.research.id, level: Math.floor(n(raw.research.level, 1)), startedAt: n(raw.research.startedAt, now), endsAt: n(raw.research.endsAt, now) } : null;
    s.expeditions = (Array.isArray(raw.expeditions) ? raw.expeditions : []).filter((e) => e && e.opt && TI.adv.TYPES[e.opt.type] && Number(e.endsAt) > 0).map((e) => ({ ...e, troops: makeTroops(e.troops), power: n(e.power, 0) }));
    s.advTaken = raw.advTaken && typeof raw.advTaken === 'object' ? raw.advTaken : {};
    s.scrolls = Math.max(0, Math.floor(n(raw.scrolls, 0)));
    s.pois = raw.pois && typeof raw.pois === 'object' ? raw.pois : {};
    s.relics = Math.max(0, Math.floor(n(raw.relics, 0)));
    s.markets = raw.markets && typeof raw.markets === 'object' ? raw.markets : {};
    s.intel = raw.intel && typeof raw.intel === 'object' ? raw.intel : {};
    s.relations = raw.relations && typeof raw.relations === 'object' ? raw.relations : {};
    s.diplomacy = {};
    for (const a of TI.world.ALLIANCES) {
      const d = raw.diplomacy && raw.diplomacy[a.id];
      if (d && (d.status === 'pact' || d.status === 'war')) s.diplomacy[a.id] = { status: d.status, since: n(d.since, now), nextTributeAt: n(d.nextTributeAt, now + 8 * 3600000) };
    }
    s.marches = (Array.isArray(s.marches) ? s.marches : [])
      .filter((m) => m && typeof m === 'object')
      .map((m) => ({ ...m, troops: makeTroops(m.troops), loot: { wood: 0, clay: 0, iron: 0, crop: 0, ...(m.loot || {}) } }));
    if (s.alliance && typeof s.alliance === 'object') {
      s.alliance = { ...s.alliance, members: Array.isArray(s.alliance.members) ? s.alliance.members : [] };
    } else {
      s.alliance = null;
    }
    s.villages = s.villages.map((v0, i) => {
      const v = v0 || {};
      const r = v.resources || {};
      const rawFields = Array.isArray(v.fields) ? v.fields : [];
      const defaults = makeFields();
      return {
        ...v,
        id: v.id || 'v_' + (i + 1),
        name: String(v.name || 'Aldeia ' + (i + 1)),
        x: n(v.x, 0),
        y: n(v.y, 0),
        oases: Array.isArray(v.oases) ? v.oases : [],
        garrison: (Array.isArray(v.garrison) ? v.garrison : []).filter((g) => g && g.fromId).map((g, gi) => ({ id: g.id || 'g_' + i + '_' + gi, fromId: g.fromId, fromName: String(g.fromName || 'Aldeia'), troops: makeTroops(g.troops) })),
        renamed: !!v.renamed,
        resources: { wood: Math.max(0, n(r.wood, 0)), clay: Math.max(0, n(r.clay, 0)), iron: Math.max(0, n(r.iron, 0)), crop: Math.max(0, n(r.crop, 0)) },
        fields: defaults.map((d) => {
          const f = rawFields.find((x) => x && x.id === d.id);
          return {
            id: d.id,
            type: f && FIELD_CONFIG[f.type] ? f.type : d.type,
            level: Math.max(0, Math.min(MAX_FIELD_LEVEL, Math.floor(n(f && f.level, 0)))),
          };
        }),
        slots: normalizeSlots(v.slots),
        queue: (Array.isArray(v.queue) ? v.queue : [])
          .filter((q) => q && typeof q.endsAt === 'number' && (q.kind === 'field' || (q.kind === 'building' && BUILDING_CONFIG[q.bType])))
          .map((q) => (q.kind === 'building' && q.bType === 'city_wall' ? { ...q, targetId: WALL_SLOT_ID } : q)),
        troops: makeTroops(v.troops),
        training: (Array.isArray(v.training) ? v.training : []).filter((t) => t && UNIT_CONFIG[t.unitType] && n(t.count, 0) > 0),
      };
    });
    if (!s.villages.some((vl) => vl.id === s.activeVillageId)) s.activeVillageId = s.villages[0].id;
    s.timeScale = 1;
    return s;
  }

  // Decide qual save usar quando existe um local e um da nuvem
  function decideSaveSource(cloudState, force) {
    const lScore = progressScore(state);
    const cScore = progressScore(cloudState);
    if (force || lScore === 0) return 'cloud';
    const lAt = Number(state.progressAt) || 0;
    const cAt = Number(cloudState.progressAt) || 0;
    let pick;
    if (cAt !== lAt) pick = cAt > lAt ? 'cloud' : 'local';
    else pick = cScore >= lScore ? 'cloud' : 'local';
    const pickedScore = pick === 'cloud' ? cScore : lScore;
    const otherScore = pick === 'cloud' ? lScore : cScore;
    if (pickedScore < otherScore) {
      const fmt = (t) => (t ? new Date(t).toLocaleString('pt-BR') : 'sem data');
      const useCloud = window.confirm(
        'Conflito entre saves:\n• Nuvem: ' + cScore + ' pts (última ação: ' + fmt(cAt) + ')\n• Este aparelho: ' + lScore + ' pts (última ação: ' + fmt(lAt) + ')\n\nOK = usar o save da NUVEM (o local vira backup).\nCancelar = manter ESTE APARELHO e enviá-lo para a nuvem.'
      );
      return useCloud ? 'cloud' : 'local';
    }
    return pick;
  }

  function hasBackup() {
    try {
      return !!localStorage.getItem(STORAGE_KEY + '_backup');
    } catch (_) {
      return false;
    }
  }

  function makeBackup() {
    try {
      localStorage.setItem(STORAGE_KEY + '_backup', JSON.stringify(state));
    } catch (_) {}
  }

  function schedulePush() {
    cloud.dirty = true;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      pushCloudSave(false);
    }, 4000);
  }

  // Muralha: nível 0 (não construída) a 10
  function getWallEffects(lvl) {
    const l = Math.max(0, Math.min(10, Math.floor(Number(lvl) || 0)));
    return { lvl: l, pct: l * 5, flat: l * 10, loot: l * 4 };
  }

  function getVillageDefense(village, worldSeed) {
    const wallLvl = (village.slots || []).reduce(
      (m, s) => (s && s.buildingType === 'city_wall' && s.level > 0 ? Math.max(m, s.level) : m),
      0
    );
    const w = getWallEffects(wallLvl);
    const bio = biomeOfVillage(village, worldSeed);
    let raw = 40 + w.flat;
    for (const u of UNIT_ORDER) raw += (village.troops[u] || 0) * UNIT_CONFIG[u].def;
    let garr = 0;
    for (const g of village.garrison || []) for (const u of UNIT_ORDER) garr += ((g.troops && g.troops[u]) || 0) * UNIT_CONFIG[u].def;
    raw += garr;
    return {
      garrisonPower: garr,
      power: Math.round(raw * (1 + w.pct / 100) * (1 + bio.def / 100) * curTech.def),
      biomeId: bio.id,
      biomePct: bio.def,
      wallLvl: w.lvl,
      wallPct: w.pct,
      lootReduction: w.loot / 100,
    };
  }

  function getCapacities(village) {
    let wBonus = 0,
      gBonus = 0,
      cranny = 0,
      mbLvl = 1,
      marketLvl = 0,
      embassyLvl = 0,
      barracksLvl = 0,
      resLvl = 0;
    for (const s of village.slots) {
      if (!s.buildingType || s.level <= 0) continue;
      if (s.buildingType === 'warehouse') wBonus += STORAGE_BONUS_TABLE[s.level] || 0;
      if (s.buildingType === 'granary') gBonus += STORAGE_BONUS_TABLE[s.level] || 0;
      if (s.buildingType === 'cranny') cranny += Math.round(150 * Math.pow(1.334, s.level - 1));
      if (s.buildingType === 'main_building') mbLvl = Math.max(mbLvl, s.level);
      if (s.buildingType === 'marketplace') marketLvl = Math.max(marketLvl, s.level);
      if (s.buildingType === 'embassy') embassyLvl = Math.max(embassyLvl, s.level);
      if (s.buildingType === 'barracks') barracksLvl = Math.max(barracksLvl, s.level);
      if (s.buildingType === 'residence') resLvl = Math.max(resLvl, s.level);
    }
    const speedMult = Math.max(0.35, Math.max(0.5, 1 - Math.min(40, (mbLvl - 1) * 4) / 100) * TI.events.constructMult(curEvent, Date.now()));
    const merchantCap = marketLvl > 0 ? marketLvl * 750 : 0;
    return {
      warehouse: BASE_STORAGE + wBonus,
      granary: BASE_STORAGE + gBonus,
      cranny,
      mbLvl,
      marketLvl,
      merchantCap,
      embassyLvl,
      barracksLvl,
      resLvl,
      speedMult,
    };
  }

  function getHourlyProd(village, worldSeed, alliance, evm, relics) {
    const base = { wood: 0, clay: 0, iron: 0, crop: 0 };
    for (const f of village.fields) {
      base[f.type] += FIELD_PROD_TABLE[f.level] || 5;
    }
    const alBonus = getAllianceBonuses(alliance).prodPct + TI.world.relicPct(relics);
    const bonus = { wood: alBonus, clay: alBonus, iron: alBonus, crop: alBonus };
    const biomeProd = BIOMES[biomeAt(worldSeed, village.x, village.y)].prod;
    for (const k of Object.keys(biomeProd)) bonus[k] += biomeProd[k];
    for (const key of village.oases || []) {
      const [ox, oy] = key.split(',').map(Number);
      const tile = generateTile(worldSeed, ox, oy);
      if (tile.type === 'oasis' && tile.oasis) {
        const ob = TI.world.oasisBonuses(tile.oasis);
        for (const k of Object.keys(ob)) bonus[k] += ob[k];
      }
    }
    let upkeep = 0;
    for (const u of UNIT_ORDER) {
      upkeep += (village.troops[u] || 0) * UNIT_CONFIG[u].upkeep;
    }
    return {
      wood: Math.round(base.wood * (1 + bonus.wood / 100) * (evm ? evm.wood : 1)),
      clay: Math.round(base.clay * (1 + bonus.clay / 100) * (evm ? evm.clay : 1)),
      iron: Math.round(base.iron * (1 + bonus.iron / 100) * (evm ? evm.iron : 1)),
      crop: Math.round(base.crop * (1 + bonus.crop / 100) * (evm ? evm.crop : 1)) - upkeep,
      upkeep,
    };
  }

  function fieldCost(type, lvl) {
    const c = FIELD_CONFIG[type];
    const m = Math.pow(c.costMult, Math.max(0, lvl - 1));
    return {
      wood: Math.round(c.baseCost.wood * m),
      clay: Math.round(c.baseCost.clay * m),
      iron: Math.round(c.baseCost.iron * m),
      crop: Math.round(c.baseCost.crop * m),
    };
  }

  function fieldSec(type, lvl, speedMult) {
    const c = FIELD_CONFIG[type];
    const lvlIdx = Math.max(0, lvl - 1);
    const progressiveFactor = 1 + lvlIdx * 0.14;
    return Math.max(2, Math.round(c.baseTime * Math.pow(c.timeMult, lvlIdx) * progressiveFactor * speedMult));
  }

  function bldCost(type, lvl) {
    const c = BUILDING_CONFIG[type];
    const m = Math.pow(1.58, Math.max(0, lvl - 1));
    return {
      wood: Math.round(c.baseCost.wood * m),
      clay: Math.round(c.baseCost.clay * m),
      iron: Math.round(c.baseCost.iron * m),
      crop: Math.round(c.baseCost.crop * m),
    };
  }

  function bldSec(type, lvl, speedMult) {
    const c = BUILDING_CONFIG[type];
    return Math.max(3, Math.round(c.baseTime * Math.pow(1.44, Math.max(0, lvl - 1)) * speedMult));
  }

  function canAfford(res, cost) {
    return res.wood >= cost.wood && res.clay >= cost.clay && res.iron >= cost.iron && res.crop >= cost.crop;
  }

  function subRes(res, cost) {
    return {
      wood: Math.max(0, res.wood - cost.wood),
      clay: Math.max(0, res.clay - cost.clay),
      iron: Math.max(0, res.iron - cost.iron),
      crop: Math.max(0, res.crop - cost.crop),
    };
  }

  function fmtNum(n) {
    return Math.floor(n).toLocaleString('pt-BR');
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(ss).padStart(2, '0')}s`;
    return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  function getRegen(barbStates, x, y, nowMs) {
    const entry = barbStates[`${x},${y}`];
    if (!entry) return 1;
    return Math.min(1, Math.max(0.15, (nowMs - entry.lastRaidedAt) / (4 * 3600000 * (entry.regenMul || 1))));
  }

  function checkReqs(bType, village) {
    const cfg = BUILDING_CONFIG[bType];
    const reqStatus = cfg.reqs.map((r) => {
      if (r.b) {
        const maxL = village.slots.filter((s) => s.buildingType === r.b).reduce((m, s) => Math.max(m, s.level), 0);
        return { label: r.label, ok: maxL >= r.lvl };
      }
      const maxF = village.fields.filter((f) => f.type === r.f).reduce((m, f) => Math.max(m, f.level), 0);
      return { label: r.label, ok: maxF >= r.lvl };
    });
    const unlocked = reqStatus.every((x) => x.ok);
    const existing = village.slots.map((s) => effectiveSlot(village, s)).filter((s) => s.buildingType === bType);
    let canBuild = unlocked;
    let reason = '';
    if (!unlocked) {
      canBuild = false;
      reason = 'Pré-requisitos pendentes';
    } else if (!cfg.allowMultiple && existing.length > 0) {
      canBuild = false;
      reason = 'Já construído nesta aldeia';
    } else if (cfg.allowMultiple && existing.length > 0 && existing.some((s) => s.level < MAX_BUILDING_LEVEL)) {
      canBuild = false;
      reason = `Evolua o ${cfg.name} atual até Nv. 10`;
    }
    return { unlocked, canBuild, reason, reqStatus };
  }

  // ======================================================================
  // MOTOR DE SIMULAÇÃO EM TEMPO REAL (VELOCIDADE FIXA 1X)
  // ======================================================================
  function stepSimulation(prev, targetNow) {
    const elapsedMs = Math.max(0, targetNow - prev.lastUpdated);
    if (elapsedMs <= 0) return { state: { ...prev, timeScale: 1, lastUpdated: targetNow }, event: null, notes: [] };
    const endCursor = prev.lastUpdated + elapsedMs;

    const villages = prev.villages.map((v) => ({
      ...v,
      oases: [...(v.oases || [])],
      garrison: (v.garrison || []).map((g) => ({ ...g, troops: makeTroops(g.troops) })),
      resources: { ...v.resources },
      fields: v.fields.map((f) => ({ ...f })),
      slots: normalizeSlots(v.slots),
      queue: v.queue.map((q) => ({ ...q })),
      troops: makeTroops(v.troops),
      training: v.training.map((t) => ({ ...t })),
    }));

    const nextBarbarianStates = { ...(prev.barbarianStates || {}) };
    let marches = (prev.marches || []).map((m) => ({ ...m, troops: makeTroops(m.troops), loot: { ...m.loot } }));
    let caravans = (prev.tradeCaravans || []).map((c) => ({ ...c, cargo: { ...c.cargo } }));
    let incoming = (prev.incomingAttacks || []).map((a) => ({ ...a }));
    let nextRaid = prev.nextRaidCheckAt || prev.lastUpdated + 120000;
    const reports = [...(prev.reports || [])];
    const alliance = prev.alliance ? { ...prev.alliance, members: [...(prev.alliance.members || [])] } : null;
    if (alliance) {
      alliance.embLvl = villages.reduce(
        (m, vl) => vl.slots.reduce((mm, s) => (s.buildingType === 'embassy' ? Math.max(mm, s.level) : mm), m),
        0
      );
    }
    let event = null;
    const notes = [];
    const stats = TI.stats.ensure(prev.stats);
    curEvent = prev.event || null;
    const market = {
      taken: { ...((prev.market && prev.market.taken) || {}) },
      offers: ((prev.market && prev.market.offers) || []).map((o) => ({ ...o, give: { ...o.give }, want: { ...o.want } })),
    };
    let history = prev.history || [];
    const tech = { ...(prev.tech || {}) };
    let research = prev.research ? { ...prev.research } : null;
    let expeditions = (prev.expeditions || []).map((e) => ({ ...e, troops: makeTroops(e.troops) }));
    let scrolls = Number(prev.scrolls) || 0;
    const pois = { ...(prev.pois || {}) };
    let relics = Number(prev.relics) || 0;
    const markets = { ...(prev.markets || {}) };
    const intel = { ...(prev.intel || {}) };
    const relations = { ...(prev.relations || {}) };
    const diplomacy = {};
    for (const k of Object.keys(prev.diplomacy || {})) diplomacy[k] = { ...prev.diplomacy[k] };
    const advTaken = { ...(prev.advTaken || {}) };
    curTech = TI.research.mults(tech);
    const dipView = () => ({ diplomacy, relations, worldSeed: prev.worldSeed, peaceEndsAt: prev.peaceEndsAt });

    // 1. Treinamento de tropas
    for (const v of villages) {
      const nextTrn = [];
      for (const item of v.training) {
        const done = Math.min(item.count, Math.floor(Math.max(0, endCursor - item.startedAt) / Math.max(250, item.perUnitMs)));
        const newly = Math.max(0, done - item.completedCount);
        if (newly > 0) {
          v.troops[item.unitType] = (v.troops[item.unitType] || 0) + newly;
        stats.trained += newly;
          cloud.dirty = true;
          if (done === item.count) notes.push({ title: 'Treino concluído', body: `${item.count}x ${UNIT_CONFIG[item.unitType].name} prontos em ${v.name}.`, tag: 'train' });
        if (!event && done === item.count) {
            const uCfg = UNIT_CONFIG[item.unitType];
            event = {
              sound: 'build',
              toast: `Treino concluído: +${item.count} ${uCfg.name}!`,
            };
          }
        }
        if (done < item.count) nextTrn.push({ ...item, completedCount: done });
      }
      v.training = nextTrn;
    }

    // 2. Caravanas comerciais entre aldeias
    const keptCaravans = [];
    for (const c of caravans) {
      if (endCursor >= c.arrivesAt) {
        cloud.dirty = true;
        const dest = villages.find((v) => v.id === c.toVillageId) || villages[0];
        const cap = getCapacities(dest);
        notes.push({ title: 'Mercadores chegaram', body: `Caravana de ${c.fromName} entregou recursos em ${dest.name}.`, tag: 'trade' });
        dest.resources.wood = Math.min(cap.warehouse, dest.resources.wood + (c.cargo.wood || 0));
        dest.resources.clay = Math.min(cap.warehouse, dest.resources.clay + (c.cargo.clay || 0));
        dest.resources.iron = Math.min(cap.warehouse, dest.resources.iron + (c.cargo.iron || 0));
        dest.resources.crop = Math.min(cap.granary, dest.resources.crop + (c.cargo.crop || 0));
        reports.unshift({
          id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ts: c.arrivesAt,
          title: `Caravana Comercial: ${c.fromName} → ${dest.name}`,
          kind: 'trade',
          outcome: 'victory',
          info: `Entrega concluída: +${fmtNum(c.cargo.wood)} Mad, +${fmtNum(c.cargo.clay)} Bar, +${fmtNum(c.cargo.iron)} Fer, +${fmtNum(c.cargo.crop)} Cer.`,
        });
        if (!event) {
          event = { sound: 'build', toast: `Mercadores chegaram em ${dest.name}!` };
        }
      } else {
        keptCaravans.push(c);
      }
    }
    caravans = keptCaravans;

    // 2b. Pesquisa da Academia
    if (research && endCursor >= research.endsAt) {
      cloud.dirty = true;
      const T = TI.research.TECHS[research.id];
      tech[research.id] = Math.max(tech[research.id] || 0, research.level);
      stats.researched++;
      curTech = TI.research.mults(tech);
      reports.unshift({ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: research.endsAt, title: `Pesquisa concluída: ${T.name} Nv.${research.level}`, kind: 'event', outcome: 'victory', info: `${T.desc} Efeito total: +${research.level * T.per}${T.unit}.` });
      notes.push({ title: 'Pesquisa concluída', body: `${T.name} Nv.${research.level}`, tag: 'research' });
      if (!event) event = { sound: 'build', toast: `Pesquisa concluída: ${T.name} Nv.${research.level}!` };
      research = null;
    }

    // 2c. Expedições e aventuras
    const keptExp = [];
    for (const e of expeditions) {
      if (endCursor < e.endsAt) { keptExp.push(e); continue; }
      cloud.dirty = true;
      const ov = villages.find((x) => x.id === e.villageId) || villages[0];
      const oc = getCapacities(ov);
      const rs = TI.adv.resolve(e.opt, e.power, { adv: curTech.adv, loss: curTech.loss }, Math.random);
      const lr = TI.combat.applyLosses(e.troops, rs.lossRate, UNIT_ORDER);
      for (const u of UNIT_ORDER) ov.troops[u] = (ov.troops[u] || 0) + lr.survivors[u];
      ov.resources.wood = Math.min(oc.warehouse, ov.resources.wood + rs.rewards.wood);
      ov.resources.clay = Math.min(oc.warehouse, ov.resources.clay + rs.rewards.clay);
      ov.resources.iron = Math.min(oc.warehouse, ov.resources.iron + rs.rewards.iron);
      ov.resources.crop = Math.min(oc.granary, ov.resources.crop + rs.rewards.crop);
      scrolls += rs.scrolls;
      stats.expeditions++;
      if (rs.success) stats.expWon++;
      stats.troopsLost += lr.totalLost;
      const TY = TI.adv.TYPES[e.opt.type];
      const rsum = rs.rewards.wood + rs.rewards.clay + rs.rewards.iron + rs.rewards.crop;
      reports.unshift({
        id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ts: e.endsAt,
        title: `Expedição: ${TY.name} (${TI.adv.TIERS[e.opt.tier - 1].tag})`,
        kind: 'event',
        outcome: rs.success ? 'victory' : 'defeat',
        info: `${rs.success ? 'Sucesso!' : 'A expedição fracassou.'} Força ${e.power} vs exigência ${e.opt.req}. Butim: +${rs.rewards.wood} Mad, +${rs.rewards.clay} Bar, +${rs.rewards.iron} Fer, +${rs.rewards.crop} Cer${rs.scrolls ? `, +${rs.scrolls} pergaminho(s)` : ''}. Baixas: ${lr.totalLost > 0 ? TI.combat.describeLosses(lr.lost, UNIT_CONFIG) : 'nenhuma'}. As tropas voltaram a ${ov.name}.`,
      });
      notes.push({ title: rs.success ? 'Expedição bem-sucedida' : 'Expedição fracassada', body: `${TY.name}: ${fmtNum(rsum)} recursos${rs.scrolls ? ' + pergaminho' : ''}.`, tag: 'adv' });
      if (!event) event = { sound: rs.success ? 'victory' : 'defeat', toast: rs.success ? `Expedição concluída: ${TY.name}!` : `Expedição fracassou: ${TY.name}.` };
    }
    expeditions = keptExp;

    // 2d. Tributo dos pactos de não agressão
    for (const aid of Object.keys(diplomacy)) {
      const d = diplomacy[aid];
      if (d.status !== 'pact') continue;
      if (!d.nextTributeAt) d.nextTributeAt = endCursor + 8 * 3600000;
      if (endCursor >= d.nextTributeAt) {
        cloud.dirty = true;
        d.nextTributeAt = endCursor + 8 * 3600000;
        const tv0 = villages[Math.floor(Math.random() * villages.length)];
        const tc = getCapacities(tv0);
        const tr = TI.world.tribute(prev, aid, endCursor);
        tv0.resources.wood = Math.min(tc.warehouse, tv0.resources.wood + tr.wood);
        tv0.resources.clay = Math.min(tc.warehouse, tv0.resources.clay + tr.clay);
        tv0.resources.iron = Math.min(tc.warehouse, tv0.resources.iron + tr.iron);
        tv0.resources.crop = Math.min(tc.granary, tv0.resources.crop + tr.crop);
        const AL = TI.world.allianceById(aid);
        reports.unshift({ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: endCursor, title: `Tributo de [${AL.tag}] ${AL.name}`, kind: 'trade', outcome: 'victory', info: `Seu aliado enviou ${tr.wood} de cada recurso para ${tv0.name}.` });
        notes.push({ title: 'Tributo recebido', body: `[${AL.tag}] enviou ${tr.wood} de cada recurso.`, tag: 'tribute' });
      }
    }

    // 3. Marchas militares e colonização
    const keptMarches = [];
    const atkBonusMult = (1 + getAllianceBonuses(alliance).atkPct / 100) * curTech.atk;
    for (let m of marches) {
      const origin = villages.find((v) => v.id === m.originVillageId) || villages[0];
      if (m.status === 'outgoing' && endCursor >= m.arrivesAt) {
        cloud.dirty = true;
        const alreadyOccupied = villages.some((vl) => vl.x === m.targetX && vl.y === m.targetY);
        const tile = alreadyOccupied
          ? { x: m.targetX, y: m.targetY, type: 'player_village' }
          : generateTile(prev.worldSeed, m.targetX, m.targetY);

        if (m.mission === 'settle') {
          if (m.troops.settler >= 3 && tile.type === 'valley' && !alreadyOccupied) {
            const colNum = villages.length + 1;
            const colName = `Colônia ${colNum} (${m.targetX}|${m.targetY})`;
            villages.push(createVillage(`v_${Date.now()}_${colNum}`, colName, m.targetX, m.targetY, tile.valley));
            // Consome os 3 colonizadores utilizados na fundação da nova aldeia
            m.troops.settler = Math.max(0, m.troops.settler - 3);
            reports.unshift({
              id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              ts: m.arrivesAt,
              title: `${colName} (${m.targetX}|${m.targetY})`,
              kind: 'settle',
              outcome: 'victory',
              info: `Nova aldeia fundada com sucesso (${tile.valley.label})! Os 3 colonizadores estabeleceram a colônia. Selecione-a no topo para alternar.`,
            });
            event = { sound: 'victory', toast: `Nova aldeia fundada: ${colName}!` };
            const remainingSettlers = UNIT_ORDER.reduce((s, u) => s + (m.troops[u] || 0), 0);
            if (remainingSettlers > 0) {
              m = {
                ...m,
                status: 'returning',
                departedAt: m.arrivesAt,
                arrivesAt: m.arrivesAt + m.travelMs,
              };
              keptMarches.push(m);
            }
            continue;
          } else {
            reports.unshift({
              id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              ts: m.arrivesAt,
              title: `Fundação cancelada (${m.targetX}|${m.targetY})`,
              kind: 'settle',
              outcome: 'defeat',
              info: `O vale (${m.targetX}|${m.targetY}) já estava ocupado. Seus colonizadores estão retornando para ${origin.name}.`,
            });
            m = {
              ...m,
              status: 'returning',
              departedAt: m.arrivesAt,
              arrivesAt: m.arrivesAt + m.travelMs,
            };
            keptMarches.push(m);
            continue;
          }
        }

        // Espionagem: informa a defesa do alvo (com precisão variável) e devolve os espiões
        if (m.mission === 'spy') {
          const n = m.troops.scout || 0;
          const skey = `${m.targetX},${m.targetY}`;
          let spyInfo;
          let spyOk = false;
          let spyLost = 0;
          if (tile.type === 'barbarian' || tile.type === 'oasis') {
            const sr = TI.world.spy(n, TI.world.counterIntel(tile), curTech.spy, Math.random);
            spyOk = sr.ok;
            spyLost = sr.lost;
            stats.spies++;
            if (sr.ok) {
              const rg = getRegen(nextBarbarianStates, m.targetX, m.targetY, m.arrivesAt);
              const trueDef = tile.type === 'barbarian' && tile.barbarian ? Math.max(20, Math.round(tile.barbarian.defense * rg)) : Math.round((70 + tile.oasis.wildlifeLevel * 55) * (tile.oasis.defMult || 1));
              const rep = TI.world.noisy(trueDef, sr.accuracy, !!(tile.lord && tile.lord.pers === 'sly'), Math.random);
              const lootI = tile.type === 'barbarian' && tile.barbarian ? { wood: Math.round(tile.barbarian.loot.wood * rg), clay: Math.round(tile.barbarian.loot.clay * rg), iron: Math.round(tile.barbarian.loot.iron * rg), crop: Math.round(tile.barbarian.loot.crop * rg) } : null;
              intel[skey] = { at: m.arrivesAt, def: rep, acc: Math.round(sr.accuracy * 100), loot: lootI, regen: Math.round(rg * 100), lordId: tile.lord ? tile.lord.id : null };
              spyInfo = `Defesa estimada: ${rep} (precisão ${Math.round(sr.accuracy * 100)}%)${lootI ? ` • Saque disponível: ~${lootI.wood} Mad, ~${lootI.clay} Bar, ~${lootI.iron} Fer, ~${lootI.crop} Cer` : ` • Feras: ${TI.world.animalsOf(tile.oasis.wildlifeLevel)}`}${tile.lord ? ` • Senhor: ${tile.lord.name} (${TI.world.PERS[tile.lord.pers].label})` : ''}. Espiões perdidos: ${sr.lost} de ${n}.`;
            } else {
              if (tile.lord) relations[tile.lord.id] = (relations[tile.lord.id] || 0) - 6;
              spyInfo = `Seus espiões foram descobertos${tile.lord ? ` e a relação com ${tile.lord.name} piorou` : ''}. Espiões perdidos: ${sr.lost} de ${n}.`;
            }
          } else {
            spyInfo = 'Nada para espionar neste lugar. Os espiões voltam.';
          }
          reports.unshift({ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: m.arrivesAt, title: `Espionagem em (${m.targetX}|${m.targetY})`, kind: 'battle', outcome: spyOk ? 'victory' : 'defeat', info: spyInfo });
          notes.push({ title: spyOk ? 'Relatório de espionagem' : 'Espiões descobertos', body: `(${m.targetX}|${m.targetY})`, tag: 'spy' });
          if (!event) event = { sound: spyOk ? 'build' : 'defeat', toast: spyOk ? `Espionagem concluída em (${m.targetX}|${m.targetY})!` : `Espiões descobertos em (${m.targetX}|${m.targetY})!` };
          const left = n - spyLost;
          if (left > 0) keptMarches.push({ ...m, status: 'returning', troops: makeTroops({ scout: left }), departedAt: m.arrivesAt, arrivesAt: m.arrivesAt + m.travelMs });
          continue;
        }

        // Reforço: as tropas ficam estacionadas na aldeia de destino e defendem junto
        if (m.mission === 'reinforce') {
          const dest = villages.find((vv) => vv.id === m.targetVillageId);
          if (dest && dest.id !== origin.id) {
            let g = dest.garrison.find((x) => x.fromId === origin.id);
            if (!g) {
              g = { id: `g_${Date.now()}_${origin.id}`, fromId: origin.id, fromName: origin.name, troops: makeTroops() };
              dest.garrison.push(g);
            }
            for (const u of UNIT_ORDER) g.troops[u] = (g.troops[u] || 0) + (m.troops[u] || 0);
            stats.reinforced++;
            reports.unshift({ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: m.arrivesAt, title: `Reforços em ${dest.name}`, kind: 'trade', outcome: 'victory', info: `Tropas de ${origin.name} chegaram e agora defendem ${dest.name}.` });
            notes.push({ title: 'Reforços chegaram', body: `${origin.name} → ${dest.name}`, tag: 'reinforce' });
            if (!event) event = { sound: 'build', toast: `Reforços chegaram em ${dest.name}!` };
          } else {
            keptMarches.push({ ...m, status: 'returning', departedAt: m.arrivesAt, arrivesAt: m.arrivesAt + m.travelMs });
          }
          continue;
        }

        // Pacto de não agressão assinado durante a marcha: as tropas voltam sem lutar
        if (m.mission === 'raid' && tile.lord && TI.world.attackBlocked(dipView(), tile.lord)) {
          reports.unshift({ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: m.arrivesAt, title: `Ataque cancelado (${m.targetX}|${m.targetY})`, kind: 'battle', outcome: 'defeat', info: `O alvo pertence a uma aliança com a qual você tem um pacto. As tropas voltaram sem lutar.` });
          keptMarches.push({ ...m, status: 'returning', departedAt: m.arrivesAt, arrivesAt: m.arrivesAt + m.travelMs });
          continue;
        }

        // Pontos de interesse: mercado (comitiva), ruínas e fortalezas
        if (tile.type === 'poi' && tile.poi) {
          const pk0 = `${m.targetX},${m.targetY}`;
          const P0 = tile.poi;
          const rid = () => `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          if (P0.kind === 'market' && m.mission === 'visit') {
            markets[pk0] = { until: m.arrivesAt + TI.world.POI_KINDS.market.windowH * 3600000, villageId: origin.id, used: {} };
            stats.markets++;
            reports.unshift({ id: rid(), ts: m.arrivesAt, title: `Mercado do Deserto (${m.targetX}|${m.targetY})`, kind: 'trade', outcome: 'victory', info: `Sua comitiva foi recebida. O mercado negocia com você por ${TI.world.POI_KINDS.market.windowH} h: abra o ponto no mapa para ver as ofertas.` });
            notes.push({ title: 'Mercado do Deserto aberto', body: `Ofertas disponíveis por ${TI.world.POI_KINDS.market.windowH} h em (${m.targetX}|${m.targetY}).`, tag: 'market' });
            if (!event) event = { sound: 'build', toast: 'Mercado do Deserto aberto por 6 h!' };
            keptMarches.push({ ...m, status: 'returning', departedAt: m.arrivesAt, arrivesAt: m.arrivesAt + m.travelMs });
            continue;
          }
          if (P0.kind === 'market' || m.mission !== 'raid' || TI.world.poiCooldownLeft(P0, pois[pk0], m.arrivesAt) > 0) {
            reports.unshift({ id: rid(), ts: m.arrivesAt, title: `${P0.name} (${m.targetX}|${m.targetY})`, kind: 'battle', outcome: 'defeat', info: P0.kind === 'market' ? 'O mercado não pode ser atacado. As tropas voltaram.' : 'Não há mais nada para saquear aqui agora. As tropas voltaram sem lutar.' });
            keptMarches.push({ ...m, status: 'returning', departedAt: m.arrivesAt, arrivesAt: m.arrivesAt + m.travelMs });
            continue;
          }
        }

        let baseAtkPow = 0;
        for (const u of UNIT_ORDER) baseAtkPow += (m.troops[u] || 0) * UNIT_CONFIG[u].atk;
        const atkPow = Math.round(baseAtkPow * atkBonusMult);

        const regen = getRegen(nextBarbarianStates, m.targetX, m.targetY, m.arrivesAt);
        const defPow =
          tile.type === 'barbarian' && tile.barbarian
            ? Math.max(20, Math.round(tile.barbarian.defense * regen))
            : tile.type === 'oasis' && tile.oasis
            ? Math.round((70 + tile.oasis.wildlifeLevel * 55) * (tile.oasis.defMult || 1))
            : tile.type === 'poi' && tile.poi
            ? Math.max(20, Math.round(tile.poi.defense))
            : 60;

        const ratio = atkPow / Math.max(1, defPow);
        const won = ratio >= 1;
        const lossRate = (won ? Math.min(0.65, 0.4 / Math.pow(ratio, 1.3)) : 0.85) * curTech.loss;
        const surv = makeTroops();
        let carry = 0;
        for (const u of UNIT_ORDER) {
          const lost = Math.min(m.troops[u] || 0, Math.round((m.troops[u] || 0) * lossRate));
          surv[u] = Math.max(0, (m.troops[u] || 0) - lost);
          carry += surv[u] * UNIT_CONFIG[u].carry * curTech.carry;
        }

        const sentCount = UNIT_ORDER.reduce((s, u) => s + (m.troops[u] || 0), 0);
        const lostCount = sentCount - UNIT_ORDER.reduce((s, u) => s + surv[u], 0);
        const availLoot =
          tile.type === 'barbarian' && tile.barbarian
            ? {
                wood: Math.round(tile.barbarian.loot.wood * regen),
                clay: Math.round(tile.barbarian.loot.clay * regen),
                iron: Math.round(tile.barbarian.loot.iron * regen),
                crop: Math.round(tile.barbarian.loot.crop * regen),
              }
            : tile.type === 'poi' && tile.poi
            ? { ...tile.poi.loot }
            : { wood: 180, clay: 180, iron: 160, crop: 200 };
        // quanto mais longe do alvo, maior o butim
        const dMul = TI.world.distMult(Math.hypot(m.targetX - origin.x, m.targetY - origin.y));
        if (dMul > 1) for (const k of ['wood', 'clay', 'iron', 'crop']) availLoot[k] = Math.round(availLoot[k] * dMul);

        const sumLoot = availLoot.wood + availLoot.clay + availLoot.iron + availLoot.crop;
        const takeRatio = won && sumLoot > 0 ? Math.min(1, carry / sumLoot) : 0;
        const loot = {
          wood: Math.floor(availLoot.wood * takeRatio),
          clay: Math.floor(availLoot.clay * takeRatio),
          iron: Math.floor(availLoot.iron * takeRatio),
          crop: Math.floor(availLoot.crop * takeRatio),
        };

        let oasisMsg = '';
        const key = `${m.targetX},${m.targetY}`;
        const mineAlready = villages.some((vv) => vv.oases.includes(key));
        const oSlots = TI.world.oasisSlots(getCapacities(origin).resLvl);
        if (m.mission === 'oasis' && won && tile.type === 'oasis' && !mineAlready && origin.oases.length < oSlots) {
          origin.oases.push(key);
          oasisMsg = ` • Oásis conquistado (${tile.oasis.label})!`;
        } else if (m.mission === 'oasis' && won && tile.type === 'oasis') {
          oasisMsg = mineAlready ? ' • Este oásis já é seu.' : ` • Sem vaga de oásis em ${origin.name} (${oSlots}): suba a Residência.`;
        }
        const warMult = tile.lord && TI.world.stanceOf(dipView(), tile.lord.allianceId) === 'war' ? TI.world.WAR_LOOT_MULT : 1;
        if (warMult > 1) for (const k of ['wood', 'clay', 'iron', 'crop']) loot[k] = Math.floor(loot[k] * warMult);
        if (tile.lord) {
          relations[tile.lord.id] = (relations[tile.lord.id] || 0) + (won ? -14 : -5);
          if (won && warMult > 1) oasisMsg += ` • Guerra contra [${(TI.world.allianceById(tile.lord.allianceId) || {}).tag}]: saque +25%.`;
        }
        delete intel[key];
        if (dMul > 1.005 && won) oasisMsg += ` • Bônus de distância ×${dMul.toFixed(2)}.`;
        if (tile.type === 'poi' && tile.poi && won) {
          if (tile.poi.kind === 'ruin') {
            pois[key] = { doneAt: m.arrivesAt };
            relics += tile.poi.relic || 1;
            stats.relics += tile.poi.relic || 1;
            oasisMsg += ` • RELÍQUIA encontrada! +${TI.world.RELIC_PCT}% de produção em todas as aldeias (total ${relics} = +${TI.world.relicPct(relics)}%).`;
          } else if (tile.poi.kind === 'fortress') {
            pois[key] = { lastAt: m.arrivesAt };
            oasisMsg += ` • A fortaleza reabastece em ${TI.world.POI_KINDS.fortress.respawnH} h.`;
          }
        }
        if (m.mission === 'raid' && won && tile.type === 'barbarian') {
          nextBarbarianStates[key] = { lastRaidedAt: m.arrivesAt, regenMul: tile.lord ? TI.world.PERS[tile.lord.pers].regen : 1 };
        }

        reports.unshift({
          id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ts: m.arrivesAt,
          title: `${m.targetName} (${m.targetX}|${m.targetY})`,
          kind: 'battle',
          outcome: won ? 'victory' : 'defeat',
          info: `Ataque ${atkPow} vs Defesa ${defPow}. Baixas: ${lostCount} de ${sentCount} tropas. Saque: +${loot.wood} Mad, +${loot.clay} Bar, +${loot.iron} Fer, +${loot.crop} Cer${oasisMsg} • Terreno: ${BIOMES[tile.biome || 'plains'].label}`,
        });
        event = {
          sound: won ? 'victory' : 'defeat',
          toast: won ? `Vitória em (${m.targetX}|${m.targetY})!` : `Derrota em (${m.targetX}|${m.targetY})!`,
        };

        stats.troopsLost += lostCount;
        if (won) stats.battlesWon++;
        else stats.battlesLost++;
        notes.push({ title: won ? 'Vitória!' : 'Derrota', body: `${m.targetName} (${m.targetX}|${m.targetY}): ${lostCount} de ${sentCount} tropas perdidas.`, tag: 'battle' });
        const totalSurv = UNIT_ORDER.reduce((s, u) => s + surv[u], 0);
        if (totalSurv > 0) {
          m = { ...m, status: 'returning', troops: surv, loot, departedAt: m.arrivesAt, arrivesAt: m.arrivesAt + m.travelMs };
        } else {
          continue;
        }
      }

      if (m.status === 'returning' && endCursor >= m.arrivesAt) {
        cloud.dirty = true;
        const cap = getCapacities(origin);
        for (const u of UNIT_ORDER) origin.troops[u] = (origin.troops[u] || 0) + (m.troops[u] || 0);
        const lootSum = (m.loot.wood || 0) + (m.loot.clay || 0) + (m.loot.iron || 0) + (m.loot.crop || 0);
        stats.lootGained += lootSum;
        notes.push({ title: 'Tropas de volta', body: lootSum > 0 ? `${origin.name}: +${fmtNum(lootSum)} recursos saqueados.` : `As tropas retornaram a ${origin.name}.`, tag: 'return' });
        origin.resources.wood = Math.min(cap.warehouse, origin.resources.wood + m.loot.wood);
        origin.resources.clay = Math.min(cap.warehouse, origin.resources.clay + m.loot.clay);
        origin.resources.iron = Math.min(cap.warehouse, origin.resources.iron + m.loot.iron);
        origin.resources.crop = Math.min(cap.granary, origin.resources.crop + m.loot.crop);
        continue;
      }
      keptMarches.push(m);
    }
    marches = keptMarches;

    // 4. Ataques recebidos
    const keptInc = [];
    for (const a of incoming) {
      if (endCursor >= a.impactsAt) {
        cloud.dirty = true;
        const tv = villages.find((v) => v.id === a.targetVillageId) || villages[0];
        const cap = getCapacities(tv);
        const dInfo = getVillageDefense(tv, prev.worldSeed);
        const aidInfo = TI.world.allyAid(dipView(), a.impactsAt, dInfo.power);
        const defPow = dInfo.power + aidInfo.power;
        const won = defPow >= a.atkPower;
        // Baixas do defensor: proporcionais à força do atacante em relação à defesa
        const defRate = TI.combat.defenderLossRate(a.atkPower, defPow) * curTech.loss;
        const lossRes = TI.combat.applyLosses(tv.troops, defRate, UNIT_ORDER);
        for (const u of UNIT_ORDER) tv.troops[u] = lossRes.survivors[u];
        stats.defLost += lossRes.totalLost;
        // Reforços estacionados também sofrem baixas (e voltam para casa se sobrarem tropas)
        for (const g of tv.garrison) {
          const gr = TI.combat.applyLosses(g.troops, defRate, UNIT_ORDER);
          g.troops = makeTroops(gr.survivors);
          stats.defLost += gr.totalLost;
        }
        tv.garrison = tv.garrison.filter((g) => UNIT_ORDER.some((u) => (g.troops[u] || 0) > 0));
        const resBefore = { ...tv.resources };
        if (!won) {
          const factor = 0.25 * (1 - dInfo.lootReduction);
          tv.resources.wood = Math.max(0, tv.resources.wood - Math.floor(Math.max(0, tv.resources.wood - cap.cranny) * factor));
          tv.resources.clay = Math.max(0, tv.resources.clay - Math.floor(Math.max(0, tv.resources.clay - cap.cranny) * factor));
          tv.resources.iron = Math.max(0, tv.resources.iron - Math.floor(Math.max(0, tv.resources.iron - cap.cranny) * factor));
          tv.resources.crop = Math.max(0, tv.resources.crop - Math.floor(Math.max(0, tv.resources.crop - cap.cranny) * factor));
          stats.breached++;
        } else {
          stats.defended++;
        }
        const stolen = Math.round(resBefore.wood - tv.resources.wood + (resBefore.clay - tv.resources.clay) + (resBefore.iron - tv.resources.iron) + (resBefore.crop - tv.resources.crop));
        stats.lootLost += stolen;
        const lossTxt = lossRes.totalLost > 0 ? ` Baixas: ${TI.combat.describeLosses(lossRes.lost, UNIT_CONFIG)}.` : ' Sem baixas entre as tropas.';
        reports.unshift({
          id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ts: a.impactsAt,
          title: `Invasão em ${tv.name} (${tv.x}|${tv.y})`,
          kind: 'defense',
          outcome: won ? 'victory' : 'defeat',
          info: (won
            ? `${a.attacker} repelido pela defesa (${defPow} vs ${a.atkPower}${dInfo.wallLvl > 0 ? `, Muralha Nv.${dInfo.wallLvl}` : ''}${aidInfo.power > 0 ? `, +${aidInfo.power} de aliados [${aidInfo.names.join(', ')}]` : ''}${dInfo.garrisonPower > 0 ? ', com reforços' : ''}).`
            : `${a.attacker} saqueou ${fmtNum(stolen)} recursos (defesa ${defPow} vs ${a.atkPower}${dInfo.wallLvl > 0 ? `, Muralha Nv.${dInfo.wallLvl} reduziu as perdas` : ', sem Muralha'}${aidInfo.power > 0 ? `, ajuda aliada +${aidInfo.power}` : ''}).`) + lossTxt,
        });
        notes.push({ title: won ? 'Invasão repelida' : 'Aldeia saqueada', body: `${tv.name}: ${a.attacker}.${lossTxt}`, tag: 'defense' });
        event = { sound: won ? 'victory' : 'defeat', toast: won ? `Defesa bem-sucedida em ${tv.name}!` : `${tv.name} sofreu saque inimigo!` };
      } else {
        keptInc.push(a);
      }
    }
    incoming = keptInc;

    if (endCursor >= nextRaid && incoming.length === 0) {
      if (endCursor < (prev.peaceEndsAt || 0)) {
        nextRaid = prev.peaceEndsAt + 6 * 3600000; // 6 h de folga depois que a paz acaba
      } else {
        nextRaid = endCursor + (5 + Math.random() * 7) * 3600000; // próxima investida em 5 a 12 h
        const tv = villages[Math.floor(Math.random() * villages.length)];
        const totalLvls = tv.fields.reduce((s, f) => s + f.level, 0);
        if (totalLvls >= 6) {
          let tribe = TRIBES[Math.floor(Math.random() * TRIBES.length)];
          let raidMult = 1;
          let lordId = null;
          const pick = TI.world.pickRaider(dipView(), tv.x, tv.y, endCursor, Math.random, (x, y) => generateTile(prev.worldSeed, x, y), 14);
          let ox = null, oy = null;
          if (pick && Math.random() < 0.8) {
            const AL = TI.world.allianceById(pick.lord.allianceId);
            tribe = `${pick.lord.name} [${AL ? AL.tag : '?'}]`;
            raidMult = TI.world.PERS[pick.lord.pers].atk * (pick.war ? TI.world.WAR_RAID_MULT : 1);
            lordId = pick.lord.id;
            ox = pick.x; oy = pick.y;
          } else {
            // tribo genérica: sai de um tile bárbaro real, visível no mapa
            const cands = [];
            for (let dy = -16; dy <= 16; dy++) for (let dx = -16; dx <= 16; dx++) {
              const d = Math.hypot(dx, dy);
              if (d < 3 || d > 16) continue;
              const t = generateTile(prev.worldSeed, tv.x + dx, tv.y + dy);
              if (t && t.type === 'barbarian') cands.push([tv.x + dx, tv.y + dy]);
            }
            if (cands.length) { const c = cands[Math.floor(Math.random() * cands.length)]; ox = c[0]; oy = c[1]; }
          }
          if (ox === null) { nextRaid = endCursor + 3600000; } else {
            const raidPow = Math.round((70 + totalLvls * 12) * raidMult);
            const dist = Math.hypot(ox - tv.x, oy - tv.y);
            const travel = Math.max(60000, Math.round(dist / 14 * 3600000));
            incoming.push({
              id: `inc_${Date.now()}`,
              targetVillageId: tv.id,
              attacker: tribe,
              lordId,
              atkPower: raidPow,
              originX: ox, originY: oy,
              departedAt: endCursor,
              impactsAt: endCursor + travel,
            });
            const eta = fmtTime(Math.ceil(travel / 1000));
            event = { sound: 'alert', toast: `ALERTA: ${tribe} (${ox}|${oy}) marchando contra ${tv.name}! Chega em ${eta}` };
            notes.push({ title: 'INVASÃO a caminho!', body: `${tribe} parte de (${ox}|${oy}) contra ${tv.name} (força ~${raidPow}). Impacto em ${eta}.`, tag: 'incoming', urgent: true });
          }
        }
      }
    }

    // 4b. Eventos aleatórios (um por vez; nunca retroativos: começam no instante atual)
    const evPrev = prev.event || null; // vale para a produção deste intervalo
    let evNext = evPrev && evPrev.endsAt > endCursor ? { ...evPrev } : null;
    let nextEventAt = Number(prev.nextEventAt) || endCursor + 40 * 60000;
    if (endCursor >= nextEventAt && !evNext) {
      const sp = TI.events.spawn(endCursor, Math.random);
      const T = TI.events.TYPES[sp.type];
      cloud.dirty = true;
      stats.eventsSeen++;
      nextEventAt = sp.endsAt + TI.events.nextDelay(Math.random);
      let evInfo = T.desc;
      if (T.gift) {
        const v0 = villages[Math.floor(Math.random() * villages.length)];
        const c0 = getCapacities(v0);
        const g = TI.events.giftAmount(c0);
        v0.resources.wood = Math.min(c0.warehouse, v0.resources.wood + g.wood);
        v0.resources.clay = Math.min(c0.warehouse, v0.resources.clay + g.clay);
        v0.resources.iron = Math.min(c0.warehouse, v0.resources.iron + g.iron);
        v0.resources.crop = Math.min(c0.granary, v0.resources.crop + g.crop);
        evInfo = `${T.desc} ${v0.name}: +${g.wood} Mad, +${g.clay} Bar, +${g.iron} Fer, +${g.crop} Cer.`;
      } else {
        evNext = sp;
        if (T.construct) {
          for (const vq of villages) for (const q of vq.queue) if (q.endsAt > endCursor) q.endsAt = Math.round(endCursor + (q.endsAt - endCursor) * T.construct);
        }
        evInfo = `${T.desc} Duração: ${Math.round((sp.endsAt - sp.startsAt) / 60000)} min.`;
      }
      reports.unshift({ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: endCursor, title: `Evento: ${T.name}`, kind: 'event', outcome: T.kind === 'bad' ? 'defeat' : 'victory', info: evInfo });
      notes.push({ title: `Evento: ${T.name}`, body: evInfo, tag: 'event' });
      if (!event) event = { sound: T.kind === 'bad' ? 'alert' : 'victory', toast: `${T.name}! ${T.desc}` };
    }

    // 4c. Ofertas próprias publicadas no mercado (aceitas por aldeias vizinhas ou expiradas)
    const slotNow = TI.market.slotOf(endCursor);
    for (const k of Object.keys(market.taken)) if (Number(k) < slotNow - 1) delete market.taken[k];
    const keptOffers = [];
    for (const o of market.offers) {
      const ov = villages.find((x) => x.id === o.villageId);
      if (!ov) continue;
      const oc = getCapacities(ov);
      const maxOf = (res) => (res === 'crop' ? oc.granary : oc.warehouse);
      if (o.fillAt && endCursor >= o.fillAt) {
        cloud.dirty = true;
        ov.resources[o.want.res] = Math.min(maxOf(o.want.res), ov.resources[o.want.res] + o.want.amt);
        stats.offersDone++;
        reports.unshift({ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: o.fillAt, title: `Oferta aceita em ${ov.name}`, kind: 'trade', outcome: 'victory', info: `Uma aldeia vizinha aceitou: entregou ${fmtNum(o.give.amt)} ${FIELD_CONFIG[o.give.res].label}, recebeu ${fmtNum(o.want.amt)} ${FIELD_CONFIG[o.want.res].label}.` });
        notes.push({ title: 'Oferta aceita', body: `+${fmtNum(o.want.amt)} ${FIELD_CONFIG[o.want.res].label} em ${ov.name}.`, tag: 'offer' });
        if (!event) event = { sound: 'build', toast: `Oferta aceita: +${fmtNum(o.want.amt)} ${FIELD_CONFIG[o.want.res].label}!` };
      } else if (endCursor >= o.expiresAt) {
        cloud.dirty = true;
        ov.resources[o.give.res] = Math.min(maxOf(o.give.res), ov.resources[o.give.res] + o.give.amt);
        reports.unshift({ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: o.expiresAt, title: `Oferta expirada em ${ov.name}`, kind: 'trade', outcome: 'defeat', info: `Ninguém aceitou seu preço. ${fmtNum(o.give.amt)} ${FIELD_CONFIG[o.give.res].label} voltaram ao estoque.` });
      } else {
        keptOffers.push(o);
      }
    }
    market.offers = keptOffers;

    // 5. Produção por hora e conclusão de obras
    for (const v of villages) {
      let cursor = prev.lastUpdated;
      const addProd = (ms) => {
        if (ms <= 0) return;
        const hrs = ms / 3600000;
        const t0 = cursor;
      const t1 = cursor + ms;
      const evm = {
        wood: TI.events.prodMult(evPrev, t0, t1, 'wood'),
        clay: TI.events.prodMult(evPrev, t0, t1, 'clay'),
        iron: TI.events.prodMult(evPrev, t0, t1, 'iron'),
        crop: TI.events.prodMult(evPrev, t0, t1, 'crop'),
      };
      const prod = getHourlyProd(v, prev.worldSeed, alliance, evm, relics);
        const cap = getCapacities(v);
        v.resources.wood = Math.max(0, Math.min(cap.warehouse, v.resources.wood + prod.wood * hrs));
        v.resources.clay = Math.max(0, Math.min(cap.warehouse, v.resources.clay + prod.clay * hrs));
        v.resources.iron = Math.max(0, Math.min(cap.warehouse, v.resources.iron + prod.iron * hrs));
        v.resources.crop = Math.max(0, Math.min(cap.granary, v.resources.crop + prod.crop * hrs));
      };
      const nextQ = [];
      for (const q of v.queue) {
        if (q.endsAt <= endCursor) {
          cloud.dirty = true;
          stats.built++;
          notes.push({ title: 'Obra concluída', body: `${v.name}: ${q.kind === 'field' ? `Campo #${q.targetId}` : (BUILDING_CONFIG[q.bType] || {}).name || 'Construção'} → Nv.${q.targetLevel}`, tag: 'build' });
          if (q.endsAt > cursor) {
            addProd(q.endsAt - cursor);
            cursor = q.endsAt;
          }
          if (q.kind === 'field') {
            const f = v.fields.find((x) => x.id === q.targetId);
            if (f) {
              f.level = q.targetLevel;
              if (!event) event = { sound: 'build', toast: `${FIELD_CONFIG[f.type].fieldName} #${f.id} → Nv.${f.level}!` };
            }
          } else {
            const s = v.slots.find((x) => x.id === q.targetId);
            if (s && q.bType) {
              s.buildingType = q.bType;
              s.level = q.targetLevel;
              if (!event) event = { sound: 'build', toast: `${BUILDING_CONFIG[q.bType].name} → Nv.${s.level}!` };
            }
          }
        } else {
          nextQ.push(q);
        }
      }
      if (endCursor > cursor) addProd(endCursor - cursor);
      v.queue = nextQ;
    }

    for (const k of Object.keys(intel)) if (endCursor - intel[k].at > 6 * 3600000) delete intel[k];
    for (const k of Object.keys(advTaken)) if (Number(k) < TI.adv.slotOf(endCursor) - 1) delete advTaken[k];
    curTech = TI.research.mults(tech);

    const lastH = history[history.length - 1];
    if (!lastH || endCursor - lastH.t >= TI.stats.INTERVAL) {
      const evmNow = TI.events.prodMultNow(evNext, endCursor);
      const p = { wood: 0, clay: 0, iron: 0, crop: 0 };
      for (const vh of villages) {
        const pr = getHourlyProd(vh, prev.worldSeed, alliance, evmNow, relics);
        p.wood += pr.wood;
        p.clay += pr.clay;
        p.iron += pr.iron;
        p.crop += pr.crop;
      }
      history = TI.stats.pushSample(history, { t: endCursor, p, lg: stats.lootGained, ll: stats.lootLost });
    }
    curEvent = evNext;

    return {
      state: {
        ...prev,
        stats,
        history,
        tech,
        research,
        expeditions,
        scrolls,
        intel,
        relations,
        diplomacy,
        advTaken,
        pois,
        relics,
        markets,
        event: evNext,
        nextEventAt,
        market,
        villages,
        barbarianStates: nextBarbarianStates,
        incomingAttacks: incoming,
        nextRaidCheckAt: nextRaid,
        marches,
        tradeCaravans: caravans,
        alliance,
        reports: reports
          .filter((r) => !r.ts || targetNow - r.ts < (r.read ? 24 : 168) * 3600000)
          .slice(0, 30),
        progressAt: prev.progressAt || 0,
        timeScale: 1,
        lastUpdated: targetNow,
      },
      event,
      notes,
    };
  }

  // ======================================================================
  // INICIALIZAÇÃO DO SAVE LOCAL + SINCRONIZAÇÃO SUPABASE REST
  // ======================================================================
  let state = createInitialState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const migrated = migrateState(parsed);
      if (migrated) {
        state = stepSimulation(migrated, Date.now()).state;
      }
    }
  } catch (_) {}

  let ui = {
    tab: 'fields',
    selectedFieldId: 1,
    selectedSlotId: 1,
    mapCenter: { x: state.villages[0].x, y: state.villages[0].y },
    inspectedTile: null,
    toast: null,
    showSave: false,
    saveText: '',
    catalogScrollTop: 0,
    authEmail: '',
    authPassword: '',
    authLoading: false,
    trainQty: {
      legionnaire: 1,
      spearman: 1,
      praetorian: 1,
      equites: 1,
      scout: 1,
      catapult: 1,
      settler: 1,
    },
    tradeTargetId: '',
    tradeWood: 0,
    tradeClay: 0,
    tradeIron: 0,
    tradeCrop: 0,
    swapFrom: 'wood',
    swapTo: 'crop',
    swapAmount: 200,
    allianceNameDraft: '',
    allianceTagDraft: '',
    donateAmount: 500,
    offerGiveRes: 'wood',
    offerGiveAmt: 300,
    offerWantRes: 'crop',
    offerWantAmt: 300,
    progTab: 'missions',
    summaryOpen: true,
    missionSeen: null,
  };

  let toastTimer = null;

  function setToast(msg, isErr = false) {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    ui.toast = { msg, isErr };
    render();
    toastTimer = setTimeout(() => {
      ui.toast = null;
      toastTimer = null;
      render();
    }, 5000);
  }

  function getActiveVillage() {
    return state.villages.find((v) => v.id === state.activeVillageId) || state.villages[0];
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  async function pushCloudSave(forceToast = false) {
    if (!isSupabaseConfigured || !cloud.user || !cloud.accessToken) return;
    if (pushInFlight) {
      cloud.dirty = true;
      return;
    }
    pushInFlight = true;
    cloud.status = 'syncing';
    if (forceToast) render();
    try {
      const payload = {
        user_id: cloud.user.id,
        game_data: state,
        updated_at: new Date().toISOString(),
      };
      try {
        await sbRestFetch('/rest/v1/player_saves?on_conflict=user_id', {
          method: 'POST',
          token: cloud.accessToken,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: payload,
        });
      } catch (firstErr) {
        const refreshed = await refreshCloudSession();
        if (!refreshed) throw firstErr;
        await sbRestFetch('/rest/v1/player_saves?on_conflict=user_id', {
          method: 'POST',
          token: cloud.accessToken,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: payload,
        });
      }
      cloud.status = 'synced';
      cloud.lastSyncedAt = Date.now();
      cloud.lastError = '';
      cloud.dirty = false;
      if (forceToast) setToast('Progresso salvo na nuvem!');
    } catch (err) {
      cloud.status = 'error';
      cloud.lastError = err.message || 'Erro desconhecido';
      if (forceToast) setToast('Erro ao salvar na nuvem: ' + cloud.lastError, true);
    }
    pushInFlight = false;
    render();
  }

  async function pullCloudSave(forceToast = false) {
    if (!isSupabaseConfigured || !cloud.user || !cloud.accessToken) return;
    cloud.status = 'syncing';
    render();
    try {
      let rows = null;
      try {
        rows = await sbRestFetch(
          `/rest/v1/player_saves?user_id=eq.${encodeURIComponent(cloud.user.id)}&select=game_data,updated_at`,
          { method: 'GET', token: cloud.accessToken }
        );
      } catch (firstErr) {
        const refreshed = await refreshCloudSession();
        if (!refreshed) throw firstErr;
        rows = await sbRestFetch(
          `/rest/v1/player_saves?user_id=eq.${encodeURIComponent(cloud.user.id)}&select=game_data,updated_at`,
          { method: 'GET', token: cloud.accessToken }
        );
      }

      const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
      if (row && row.game_data && Array.isArray(row.game_data.villages) && row.game_data.villages.length > 0) {
        const cloudState = migrateState(row.game_data);
        if (cloudState && decideSaveSource(cloudState, forceToast) === 'cloud') {
          if (progressScore(state) > 0) makeBackup();
          state = stepSimulation(cloudState, Date.now()).state;
          const av = getActiveVillage();
          ui.mapCenter = { x: av.x, y: av.y };
          saveLocal();
          setToast('Progresso restaurado da nuvem!');
        } else {
          await pushCloudSave(false);
        }
      } else {
        await pushCloudSave(false);
      }
      cloud.status = 'synced';
      cloud.lastSyncedAt = Date.now();
      cloud.lastError = '';
    } catch (err) {
      cloud.status = 'error';
      cloud.lastError = err.message || 'Falha ao sincronizar';
      setToast('Falha ao carregar da nuvem: ' + cloud.lastError, true);
    }
    render();
  }

  async function signInWithEmail(email, password) {
    if (!isSupabaseConfigured) {
      setToast('Configure a chave do Supabase no topo do arquivo.', true);
      return;
    }
    if (!email || !password) {
      setToast('Preencha seu e-mail e sua senha.', true);
      return;
    }
    ui.authLoading = true;
    cloud.lastError = '';
    render();
    try {
      const data = await sbRestFetch('/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      ui.authLoading = false;
      if (data && data.access_token && data.user) {
        cloud.user = data.user;
        cloud.accessToken = data.access_token;
        cloud.refreshToken = data.refresh_token || null;
        saveSessionToStorage();
        ui.showSave = false;
        setToast('Conectado! Carregando seu save...');
        await pullCloudSave(false);
      } else {
        setToast('Resposta inesperada ao entrar.', true);
      }
    } catch (err) {
      ui.authLoading = false;
      cloud.lastError = err.message || 'Failed to fetch';
      setToast(`Erro ao entrar (${cloud.lastError}).`, true);
    }
    render();
  }

  async function signUpWithEmail(email, password) {
    if (!isSupabaseConfigured) {
      setToast('Configure a chave do Supabase no topo do arquivo.', true);
      return;
    }
    if (!email || password.length < 6) {
      setToast('Digite um e-mail válido e uma senha com pelo menos 6 caracteres.', true);
      return;
    }
    ui.authLoading = true;
    cloud.lastError = '';
    render();
    try {
      const data = await sbRestFetch('/auth/v1/signup', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      ui.authLoading = false;
      if (data && data.access_token && data.user) {
        cloud.user = data.user;
        cloud.accessToken = data.access_token;
        cloud.refreshToken = data.refresh_token || null;
        saveSessionToStorage();
        ui.showSave = false;
        setToast('Conta criada e conectada! Salvando progresso...');
        await pushCloudSave(false);
      } else {
        setToast('Conta criada! Desative "Confirm email" no Supabase e clique em Entrar.');
      }
    } catch (err) {
      ui.authLoading = false;
      cloud.lastError = err.message || 'Failed to fetch';
      setToast(`Erro ao criar conta (${cloud.lastError}).`, true);
    }
    render();
  }

  function logoutAccount() {
    cloud.user = null;
    cloud.accessToken = null;
    cloud.refreshToken = null;
    cloud.status = 'disconnected';
    saveSessionToStorage();
    setToast('Você saiu da sua conta.');
  }

  function saveNow(markCloudDirty = true) {
    if (markCloudDirty) state.progressAt = Date.now();
    saveLocal();
    if (markCloudDirty && cloud.user) schedulePush();
  }

  try {
    const savedSess = localStorage.getItem(SESSION_KEY);
    if (savedSess && isSupabaseConfigured) {
      const parsedSess = JSON.parse(savedSess);
      if (parsedSess && parsedSess.user && parsedSess.accessToken) {
        cloud.user = parsedSess.user;
        cloud.accessToken = parsedSess.accessToken;
        cloud.refreshToken = parsedSess.refreshToken || null;
        setTimeout(() => pullCloudSave(false), 300);
      }
    }
  } catch (_) {}

  // ======================================================================
  // RENDERIZAÇÃO DA INTERFACE
  // ======================================================================
  // ======================================================================
  // V1.5.0 — MAPA EM CANVAS (arrastar, zoom, marchas e caravanas animadas)
  // ======================================================================
  let mapCv = null;
  let mapCtx = null;
  let mapInteracting = false;
  let mapLoopOn = false;
  let mapHover = null;
  let mapSeedNum = 0;
  let mapCacheSeed = null;
  const mapTileCache = new Map();
  const MAP_ZMIN = 18;
  const MAP_ZMAX = 120;

  function mapHash2(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ s) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function mapVNoise(x, y, scale, s) {
    const fx = x / scale;
    const fy = y / scale;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = mapHash2(ix, iy, s);
    const b = mapHash2(ix + 1, iy, s);
    const c = mapHash2(ix, iy + 1, s);
    const d = mapHash2(ix + 1, iy + 1, s);
    const top = a + (b - a) * sx;
    const bot = c + (d - c) * sx;
    return top + (bot - top) * sy;
  }

  function mapTileInfo(x, y) {
    if (mapCacheSeed !== state.worldSeed) {
      mapTileCache.clear();
      mapCacheSeed = state.worldSeed;
      mapSeedNum = hashSeed(state.worldSeed) | 0;
    }
    const k = (x + 200) * 1000 + (y + 200);
    let e = mapTileCache.get(k);
    if (!e) {
      const s = mapSeedNum;
      const n1 = mapVNoise(x, y, 9, s);
      const n2 = mapVNoise(x, y, 3.5, s + 7);
      const f = mapVNoise(x, y, 6, s + 31);
      const tl = generateTile(state.worldSeed, x, y);
      const bd = BIOMES[tl.biome];
      const hue = bd.hue + (n1 - 0.5) * bd.hv * 2;
      e = {
        t: tl,
        biome: bd.id,
        col: `hsl(${hue.toFixed(0)},${(bd.sat + n2 * 12).toFixed(0)}%,${(bd.lig + n1 * 8 + n2 * 4).toFixed(0)}%)`,
        forest: bd.id === 'forest' ? f > 0.18 : bd.id === 'plains' && f > 0.82,
        rocky: (bd.id === 'hills' && n2 > 0.62) || (bd.id === 'plains' && f <= 0.82 && n2 > 0.85),
        r: mapHash2(x, y, s + 99),
        r2: mapHash2(x, y, s + 5),
        r3: mapHash2(x, y, s + 17),
      };
      mapTileCache.set(k, e);
    }
    return e;
  }

  function mapZoomNow() {
    return Math.max(MAP_ZMIN, Math.min(MAP_ZMAX, Number(ui.mapZoom) || 56));
  }

  let mapGlide = null;
  const mapReduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function mapCalm() {
    return !!(mapReduceMotion && mapReduceMotion.matches);
  }

  function mapGlideTo(x, y) {
    if (mapCalm()) {
      ui.mapCenter.x = x;
      ui.mapCenter.y = y;
      mapClampCenter();
      mapGlide = null;
      return;
    }
    mapGlide = { ref: ui.mapCenter, fx: ui.mapCenter.x, fy: ui.mapCenter.y, tx: x, ty: y, t0: performance.now(), dur: 450 };
  }

  function mapClampCenter() {
    ui.mapCenter.x = Math.max(MAP_MIN, Math.min(MAP_MAX, ui.mapCenter.x));
    ui.mapCenter.y = Math.max(MAP_MIN, Math.min(MAP_MAX, ui.mapCenter.y));
  }

  function mapZoomBy(factor, px, py) {
    const host = mapCv && mapCv.parentElement;
    const W = host ? host.clientWidth : 0;
    const H = host ? host.clientHeight : 0;
    const z = mapZoomNow();
    const z2 = Math.max(MAP_ZMIN, Math.min(MAP_ZMAX, z * factor));
    if (px === undefined || !W) {
      ui.mapZoom = z2;
      return;
    }
    const wx = ui.mapCenter.x + (px - W / 2) / z;
    const wy = ui.mapCenter.y - (py - H / 2) / z;
    ui.mapZoom = z2;
    ui.mapCenter.x = wx - (px - W / 2) / z2;
    ui.mapCenter.y = wy + (py - H / 2) / z2;
    mapClampCenter();
  }

  function mapPickTile(px, py) {
    const host = mapCv && mapCv.parentElement;
    if (!host) return null;
    const z = mapZoomNow();
    const x = Math.round(ui.mapCenter.x + (px - host.clientWidth / 2) / z);
    const y = Math.round(ui.mapCenter.y - (py - host.clientHeight / 2) / z);
    if (x < MAP_MIN || x > MAP_MAX || y < MAP_MIN || y > MAP_MAX) return null;
    return { x, y };
  }

  function mapOpenTile(t) {
    const pv = state.villages.find((vl) => vl.x === t.x && vl.y === t.y);
    ui.inspectedTile = pv ? { x: t.x, y: t.y, type: 'player_village' } : generateTile(state.worldSeed, t.x, t.y);
    ui.tileConfirm = null;
    ui.modalOpenedAt = Date.now() + 600; // ignora cliques/toques "fantasma" logo após abrir o modal
    render();
  }

  function createMapCanvas() {
    mapCv = document.createElement('canvas');
    mapCv.id = 'mapCanvas';
    mapCv.tabIndex = 0;
    mapCv.setAttribute('aria-label', 'Mapa do mundo: arraste para mover, use a roda do mouse ou pinça para zoom');
    mapCv.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab;outline:none';
    mapCtx = mapCv.getContext('2d');
    const pointers = new Map();
    let drag = null;
    let pinch = null;

    mapCv.addEventListener('pointerdown', (e) => {
      mapGlide = null;
      mapInteracting = true;
      try {
        mapCv.setPointerCapture(e.pointerId);
      } catch (_) {}
      pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pointers.size === 1) {
        drag = { sx: e.clientX, sy: e.clientY, cx: ui.mapCenter.x, cy: ui.mapCenter.y, moved: false };
        mapCv.style.cursor = 'grabbing';
      } else if (pointers.size === 2) {
        drag = null;
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: mapZoomNow() };
      }
    });

    mapCv.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        ui.mapZoom = Math.max(MAP_ZMIN, Math.min(MAP_ZMAX, pinch.z * (d / pinch.d)));
        return;
      }
      if (drag) {
        const dx = e.clientX - drag.sx;
        const dy = e.clientY - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) > 5) drag.moved = true;
        if (drag.moved) {
          const z = mapZoomNow();
          ui.mapCenter.x = drag.cx - dx / z;
          ui.mapCenter.y = drag.cy + dy / z;
          mapClampCenter();
        }
      }
      if (e.pointerType === 'mouse') mapHover = mapPickTile(e.offsetX, e.offsetY);
    });

    const endPointer = (e) => {
      const wasClick = drag && !drag.moved && e.type === 'pointerup' && !pinch;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        drag = null;
        mapInteracting = false;
        mapCv.style.cursor = 'grab';
      }
      if (wasClick) {
        const t = mapPickTile(e.offsetX, e.offsetY);
        if (t) {
          mapHover = t;
          mapOpenTile(t);
        }
      }
    };
    mapCv.addEventListener('focus', () => {
      mapCv.style.boxShadow = 'inset 0 0 0 3px #fbbf24';
    });
    mapCv.addEventListener('blur', () => {
      mapCv.style.boxShadow = 'none';
    });
    mapCv.addEventListener('lostpointercapture', endPointer);
    mapCv._reset = () => {
      pointers.clear();
      drag = null;
      pinch = null;
      mapInteracting = false;
    };
    window.addEventListener('blur', () => {
      if (mapCv && mapCv._reset) mapCv._reset();
    });
    mapCv.addEventListener('pointerup', endPointer);
    mapCv.addEventListener('pointercancel', endPointer);
    mapCv.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !drag) mapHover = null;
    });
    mapCv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        mapGlide = null;
        mapZoomBy(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
      },
      { passive: false }
    );
    mapCv.addEventListener('keydown', (e) => {
      mapGlide = null;
      const step = 1;
      const k = e.key;
      if (k === 'ArrowLeft') ui.mapCenter.x -= step;
      else if (k === 'ArrowRight') ui.mapCenter.x += step;
      else if (k === 'ArrowUp') ui.mapCenter.y += step;
      else if (k === 'ArrowDown') ui.mapCenter.y -= step;
      else if (k === '+' || k === '=') mapZoomBy(1.2);
      else if (k === '-') mapZoomBy(1 / 1.2);
      else if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        mapOpenTile({ x: Math.round(ui.mapCenter.x), y: Math.round(ui.mapCenter.y) });
        return;
      } else return;
      mapClampCenter();
      e.preventDefault();
    });
  }

  function mapTree(ctx, x, y, s, dark) {
    ctx.fillStyle = '#5b3a1e';
    ctx.fillRect(x - s * 0.05, y + s * 0.22, s * 0.1, s * 0.2);
    ctx.fillStyle = dark ? '#14532d' : '#166534';
    ctx.beginPath();
    ctx.moveTo(x, y - s * 0.5);
    ctx.lineTo(x + s * 0.28, y + s * 0.28);
    ctx.lineTo(x - s * 0.28, y + s * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = dark ? '#166534' : '#15803d';
    ctx.beginPath();
    ctx.moveTo(x, y - s * 0.32);
    ctx.lineTo(x + s * 0.22, y + s * 0.08);
    ctx.lineTo(x - s * 0.22, y + s * 0.08);
    ctx.closePath();
    ctx.fill();
  }

  function mapDrawValley(ctx, e, sx, sy, z) {
    const t = e.t;
    const rare = t.valley && t.valley.rare;
    ctx.fillStyle = rare ? 'hsl(46,68%,58%)' : e.col;
    ctx.fillRect(sx, sy, z + 0.5, z + 0.5);
    if (rare) {
      if (z >= 26) {
        ctx.strokeStyle = 'hsl(40,75%,38%)';
        ctx.lineWidth = Math.max(1, z * 0.04);
        for (let i = 0; i < 5; i++) {
          const px = sx + z * (0.14 + i * 0.18);
          ctx.beginPath();
          ctx.moveTo(px, sy + z * 0.86);
          ctx.lineTo(px + (i % 2 ? 1 : -1) * z * 0.04, sy + z * 0.34);
          ctx.stroke();
          ctx.fillStyle = 'hsl(42,80%,45%)';
          ctx.beginPath();
          ctx.ellipse(px + (i % 2 ? 1 : -1) * z * 0.04, sy + z * 0.3, z * 0.04, z * 0.09, 0, 0, 6.283);
          ctx.fill();
        }
      }
      if (z >= 46) {
        ctx.fillStyle = 'rgba(60,40,0,.85)';
        ctx.font = `800 ${Math.round(z * 0.17)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(t.valley.label.indexOf('15') === 0 ? '15 cereais' : '9 cereais', sx + z / 2, sy + z * 0.2);
      }
      return;
    }
    if (e.biome === 'mountain' && z >= 18) {
      const nPk = z >= 46 ? 2 : 1;
      for (let i = 0; i < nPk; i++) {
        const bx = sx + z * (nPk === 1 ? 0.5 : i ? 0.7 : 0.34 + e.r * 0.06);
        const by = sy + z * 0.84;
        const h = z * (0.46 + (i ? e.r2 : e.r3) * 0.2);
        const w = h * 0.95;
        ctx.fillStyle = '#6b7280';
        ctx.beginPath();
        ctx.moveTo(bx - w / 2, by);
        ctx.lineTo(bx, by - h);
        ctx.lineTo(bx + w / 2, by);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4b5563';
        ctx.beginPath();
        ctx.moveTo(bx, by - h);
        ctx.lineTo(bx + w / 2, by);
        ctx.lineTo(bx + w * 0.08, by);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f3f4f6';
        ctx.beginPath();
        ctx.moveTo(bx, by - h);
        ctx.lineTo(bx + w * 0.17, by - h * 0.62);
        ctx.lineTo(bx - w * 0.17, by - h * 0.62);
        ctx.closePath();
        ctx.fill();
      }
    } else if (e.biome === 'swamp' && z >= 18) {
      ctx.fillStyle = 'rgba(56,130,160,.55)';
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.ellipse(sx + z * (0.3 + i * 0.38 + e.r * 0.08), sy + z * (0.4 + i * 0.28 + e.r2 * 0.08), z * (0.2 + e.r3 * 0.08), z * 0.1, 0, 0, 6.283);
        ctx.fill();
      }
      if (z >= 34) {
        ctx.strokeStyle = '#a3b18a';
        ctx.lineWidth = Math.max(1, z * 0.025);
        for (let i = 0; i < 4; i++) {
          const rx = sx + z * (0.2 + ((e.r * (i + 1) * 2.3) % 0.6));
          const ry = sy + z * (0.55 + ((e.r2 * (i + 2) * 1.7) % 0.3));
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx + z * 0.02, ry - z * 0.2);
          ctx.stroke();
          ctx.fillStyle = '#6b4f2a';
          ctx.fillRect(rx - z * 0.012, ry - z * 0.26, z * 0.05, z * 0.08);
        }
      }
    } else if (e.biome === 'desert' && z >= 18) {
      ctx.strokeStyle = 'rgba(140,95,40,.42)';
      ctx.lineWidth = Math.max(1, z * 0.03);
      for (let i = 0; i < 2; i++) {
        const dy = sy + z * (0.4 + i * 0.28 + e.r2 * 0.08);
        ctx.beginPath();
        ctx.moveTo(sx + z * 0.14, dy);
        ctx.quadraticCurveTo(sx + z * (0.4 + e.r * 0.1), dy - z * 0.16, sx + z * 0.86, dy);
        ctx.stroke();
      }
      if (z >= 34 && e.r < 0.3) {
        const cx = sx + z * (0.3 + e.r2 * 0.4);
        const cy = sy + z * 0.82;
        ctx.fillStyle = '#4d7c0f';
        ctx.fillRect(cx - z * 0.03, cy - z * 0.3, z * 0.06, z * 0.3);
        ctx.fillRect(cx - z * 0.11, cy - z * 0.2, z * 0.08, z * 0.04);
        ctx.fillRect(cx - z * 0.11, cy - z * 0.26, z * 0.04, z * 0.1);
        ctx.fillRect(cx + z * 0.03, cy - z * 0.14, z * 0.08, z * 0.04);
      }
    } else if (e.biome === 'hills' && z >= 22 && !e.rocky) {
      ctx.fillStyle = 'rgba(255,255,255,.13)';
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.ellipse(sx + z * (0.32 + i * 0.36), sy + z * (0.62 + i * 0.1 + e.r2 * 0.06), z * 0.28, z * 0.14, 0, Math.PI, 0);
        ctx.fill();
      }
    } else if (e.forest && z >= 24) {
      const n = z >= 60 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const ox = (i === 0 ? e.r : i === 1 ? e.r2 : e.r3) * 0.56 + 0.22;
        const oy = ((i * 0.37 + e.r2) % 1) * 0.4 + 0.42;
        mapTree(ctx, sx + z * ox, sy + z * oy, z * 0.55, i === 1);
      }
    } else if (e.rocky && z >= 22) {
      for (let i = 0; i < 2; i++) {
        const rx = sx + z * (0.28 + i * 0.36 + e.r * 0.1);
        const ry = sy + z * (0.52 + ((i * 0.31 + e.r2) % 0.3));
        ctx.fillStyle = '#6b7280';
        ctx.beginPath();
        ctx.ellipse(rx, ry, z * (0.17 - i * 0.03), z * 0.11, 0, 0, 6.283);
        ctx.fill();
        ctx.fillStyle = '#d1d5db';
        ctx.beginPath();
        ctx.ellipse(rx - z * 0.03, ry - z * 0.03, z * 0.1, z * 0.055, 0, 0, 6.283);
        ctx.fill();
      }
    } else if (z >= 34 && e.r < 0.22) {
      ctx.fillStyle = e.r2 < 0.5 ? '#fde68a' : '#fbcfe8';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(sx + z * (0.25 + ((e.r3 * (i + 1) * 1.7) % 0.5)), sy + z * (0.3 + ((e.r2 * (i + 2) * 1.3) % 0.45)), z * 0.035, 0, 6.283);
        ctx.fill();
      }
    }
  }

  function mapDrawPoi(ctx, e, sx, sy, z, now) {
    const P = e.t.poi;
    const key = `${e.t.x},${e.t.y}`;
    const cd = TI.world.poiCooldownLeft(P, (state.pois || {})[key], now);
    const spent = cd > 0 && P.kind !== 'market';
    const open = P.kind === 'market' && ((state.markets || {})[key] || {}).until > now;
    ctx.fillStyle = e.col;
    ctx.fillRect(sx, sy, z + 0.5, z + 0.5);
    const cx = sx + z / 2;
    const base = sy + z * 0.86;
    ctx.save();
    if (spent) ctx.globalAlpha = 0.45;
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath();
    ctx.ellipse(cx, base, z * 0.36, z * 0.07, 0, 0, 6.283);
    ctx.fill();
    if (P.kind === 'ruin') {
      // colunas quebradas
      ctx.fillStyle = '#d6d3d1';
      ctx.strokeStyle = '#57534e';
      ctx.lineWidth = Math.max(1, z * 0.03);
      const cols = [[-0.24, 0.5], [0, 0.66], [0.24, 0.4]];
      for (const [dx, h] of cols) {
        const bx = cx + dx * z - z * 0.07;
        ctx.fillRect(bx, base - h * z, z * 0.14, h * z);
        ctx.strokeRect(bx, base - h * z, z * 0.14, h * z);
        ctx.fillStyle = '#a8a29e';
        ctx.fillRect(bx - z * 0.025, base - h * z - z * 0.04, z * 0.19, z * 0.05);
        ctx.fillStyle = '#d6d3d1';
      }
      ctx.fillStyle = '#78716c';
      ctx.fillRect(cx - z * 0.34, base - z * 0.05, z * 0.68, z * 0.05);
    } else if (P.kind === 'fortress') {
      ctx.fillStyle = '#44403c';
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = Math.max(1, z * 0.03);
      ctx.fillRect(cx - z * 0.32, base - z * 0.5, z * 0.64, z * 0.5);
      ctx.strokeRect(cx - z * 0.32, base - z * 0.5, z * 0.64, z * 0.5);
      for (let i = 0; i < 4; i++) ctx.fillRect(cx - z * 0.32 + i * z * 0.18, base - z * 0.58, z * 0.1, z * 0.09);
      ctx.fillStyle = '#292524';
      ctx.fillRect(cx - z * 0.08, base - z * 0.25, z * 0.16, z * 0.25);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(cx, base - z * 0.58);
      ctx.lineTo(cx, base - z * 0.82);
      ctx.lineTo(cx + z * 0.2, base - z * 0.74);
      ctx.lineTo(cx, base - z * 0.66);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1c1917';
      ctx.beginPath();
      ctx.moveTo(cx, base - z * 0.58);
      ctx.lineTo(cx, base - z * 0.82);
      ctx.stroke();
    } else {
      // tenda de mercador
      ctx.fillStyle = open ? '#f59e0b' : '#d97706';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = Math.max(1, z * 0.03);
      ctx.beginPath();
      ctx.moveTo(cx - z * 0.36, base);
      ctx.lineTo(cx, base - z * 0.6);
      ctx.lineTo(cx + z * 0.36, base);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.moveTo(cx - z * 0.09, base);
      ctx.lineTo(cx, base - z * 0.3);
      ctx.lineTo(cx + z * 0.09, base);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(cx, base - z * 0.66, z * 0.05, 0, 6.283);
      ctx.fill();
    }
    ctx.restore();
    // anel de destaque: pontos de interesse sempre visíveis
    const pulse = 0.55 + 0.35 * Math.sin(now / 420 + e.t.x * 3.1);
    ctx.strokeStyle = TI.world.POI_KINDS[P.kind].color;
    ctx.globalAlpha = spent ? 0.3 : pulse;
    ctx.lineWidth = Math.max(1.5, z * 0.05);
    ctx.strokeRect(sx + 1.5, sy + 1.5, z - 3, z - 3);
    ctx.globalAlpha = 1;
    if (z >= 38) {
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(sx + z * 0.06, sy + z * 0.04, z * 0.88, z * 0.17);
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${Math.round(z * 0.12)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(P.kind === 'market' ? (open ? 'Mercado aberto' : 'Mercado') : P.label + (spent ? ' (esgotada)' : ` Nv.${P.level}`), sx + z / 2, sy + z * 0.165);
    }
  }

  function mapDrawOasis(ctx, e, sx, sy, z, mine) {
    const t = e.t;
    ctx.fillStyle = e.col;
    ctx.fillRect(sx, sy, z + 0.5, z + 0.5);
    const cx = sx + z / 2;
    const cy = sy + z * 0.58;
    ctx.fillStyle = '#0e7490';
    ctx.beginPath();
    ctx.ellipse(cx, cy, z * 0.36, z * 0.23, 0, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = '#a5f3fc';
    ctx.lineWidth = Math.max(1, z * 0.03);
    ctx.stroke();
    ctx.fillStyle = 'rgba(165,243,252,.45)';
    ctx.beginPath();
    ctx.ellipse(cx - z * 0.06, cy - z * 0.03, z * 0.18, z * 0.09, 0, 0, 6.283);
    ctx.fill();
    if (z >= 24) {
      for (const side of [-1, 1]) {
        const bx = cx + side * z * 0.3;
        const by = cy - z * 0.12;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = Math.max(1.5, z * 0.05);
        ctx.beginPath();
        ctx.moveTo(bx, by + z * 0.12);
        ctx.quadraticCurveTo(bx + side * z * 0.04, by - z * 0.1, bx, by - z * 0.28);
        ctx.stroke();
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = Math.max(1.5, z * 0.045);
        for (const a of [-2.5, -1.9, -1.2, -0.6]) {
          ctx.beginPath();
          ctx.moveTo(bx, by - z * 0.28);
          ctx.quadraticCurveTo(bx + Math.cos(a) * z * 0.14, by - z * 0.28 + Math.sin(a) * z * 0.14 - z * 0.04, bx + Math.cos(a) * z * 0.22, by - z * 0.28 + Math.sin(a) * z * 0.22 + z * 0.1);
          ctx.stroke();
        }
      }
    }
    const col = { wood: '#22c55e', clay: '#f97316', iron: '#cbd5e1', crop: '#facc15' }[t.oasis.resource] || '#fff';
    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx + z * 0.82, sy + z * 0.18, z * 0.09, 0, 6.283);
    ctx.fill();
    ctx.stroke();
    if (z >= 40) {
      ctx.fillStyle = '#ecfeff';
      ctx.font = `800 ${Math.round(z * 0.16)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.lineWidth = 3;
      ctx.strokeText(`+${t.oasis.percent}%`, sx + z * 0.5, sy + z * 0.2);
      ctx.fillText(`+${t.oasis.percent}%`, sx + z * 0.5, sy + z * 0.2);
    }
    if (mine) {
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = Math.max(1.5, z * 0.05);
      ctx.beginPath();
      ctx.moveTo(sx + z * 0.14, sy + z * 0.9);
      ctx.lineTo(sx + z * 0.14, sy + z * 0.5);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(sx + z * 0.14, sy + z * 0.5);
      ctx.lineTo(sx + z * 0.34, sy + z * 0.58);
      ctx.lineTo(sx + z * 0.14, sy + z * 0.66);
      ctx.fill();
    }
  }

  function mapDrawBarbarian(ctx, e, sx, sy, z, now) {
    const b = e.t.barbarian;
    ctx.fillStyle = '#3b2a22';
    ctx.fillRect(sx, sy, z + 0.5, z + 0.5);
    ctx.fillStyle = 'rgba(120,80,50,.28)';
    ctx.beginPath();
    ctx.ellipse(sx + z / 2, sy + z * 0.56, z * 0.44, z * 0.36, 0, 0, 6.283);
    ctx.fill();
    if (z >= 22) {
      ctx.strokeStyle = '#8b5e34';
      ctx.lineWidth = Math.max(1.5, z * 0.05);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283;
        const px = sx + z / 2 + Math.cos(a) * z * 0.4;
        const py = sy + z * 0.56 + Math.sin(a) * z * 0.32;
        ctx.beginPath();
        ctx.moveTo(px, py + z * 0.05);
        ctx.lineTo(px, py - z * 0.08);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(sx + z * 0.5, sy + z * 0.28);
    ctx.lineTo(sx + z * 0.72, sy + z * 0.68);
    ctx.lineTo(sx + z * 0.28, sy + z * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.moveTo(sx + z * 0.5, sy + z * 0.5);
    ctx.lineTo(sx + z * 0.57, sy + z * 0.68);
    ctx.lineTo(sx + z * 0.43, sy + z * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d6d3d1';
    ctx.lineWidth = Math.max(1, z * 0.025);
    ctx.beginPath();
    ctx.moveTo(sx + z * 0.5, sy + z * 0.28);
    ctx.lineTo(sx + z * 0.5, sy + z * 0.14);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(sx + z * 0.5, sy + z * 0.14, z * 0.14, z * 0.08);
    const regen = getRegen(state.barbarianStates || {}, e.t.x, e.t.y, now);
    if (z >= 30) {
      ctx.fillStyle = '#7f1d1d';
      ctx.strokeStyle = '#fecaca';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx + z * 0.18, sy + z * 0.2, z * 0.13, 0, 6.283);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `800 ${Math.round(z * 0.16)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(String(b.level), sx + z * 0.18, sy + z * 0.255);
    }
    if (z >= 34) {
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(sx + z * 0.15, sy + z * 0.88, z * 0.7, Math.max(3, z * 0.05));
      ctx.fillStyle = `hsl(${Math.round(regen * 120)},75%,50%)`;
      ctx.fillRect(sx + z * 0.15, sy + z * 0.88, z * 0.7 * regen, Math.max(3, z * 0.05));
    }
  }

  function mapDrawVillage(ctx, vl, sx, sy, z, active, now) {
    ctx.fillStyle = '#7a6238';
    ctx.fillRect(sx, sy, z + 0.5, z + 0.5);
    ctx.fillStyle = 'rgba(253,230,138,.18)';
    ctx.beginPath();
    ctx.arc(sx + z / 2, sy + z / 2, z * 0.46, 0, 6.283);
    ctx.fill();
    const house = (hx, hy, w, h) => {
      ctx.fillStyle = '#e7c98a';
      ctx.fillRect(hx, hy, w, h);
      ctx.fillStyle = '#9a3412';
      ctx.beginPath();
      ctx.moveTo(hx - w * 0.12, hy);
      ctx.lineTo(hx + w / 2, hy - h * 0.6);
      ctx.lineTo(hx + w * 1.12, hy);
      ctx.closePath();
      ctx.fill();
    };
    house(sx + z * 0.2, sy + z * 0.5, z * 0.26, z * 0.22);
    house(sx + z * 0.54, sy + z * 0.54, z * 0.24, z * 0.2);
    house(sx + z * 0.36, sy + z * 0.3, z * 0.28, z * 0.24);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(2, z * 0.05);
    ctx.strokeRect(sx + 1, sy + 1, z - 2, z - 2);
    if (active) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 350);
      ctx.strokeStyle = `rgba(253,224,71,${0.35 + pulse * 0.5})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - 2 - pulse * 2, sy - 2 - pulse * 2, z + 4 + pulse * 4, z + 4 + pulse * 4);
    }
    if (z >= 34) {
      const label = String(vl.name).length > 16 ? String(vl.name).slice(0, 15) + '…' : String(vl.name);
      ctx.font = `800 ${Math.max(10, Math.round(z * 0.19))}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,.75)';
      ctx.strokeText(label, sx + z / 2, sy - z * 0.06);
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(label, sx + z / 2, sy - z * 0.06);
    }
  }

  function mapDescribe(x, y, now) {
    const v = getActiveVillage();
    const dist = Math.hypot(x - v.x, y - v.y).toFixed(1);
    const pv = state.villages.find((vl) => vl.x === x && vl.y === y);
    const bl = BIOMES[biomeAt(state.worldSeed, x, y)].label;
    if (pv) return `(${x}|${y}) • Sua aldeia "${pv.name}" • ${bl} • ${dist} campos`;
    const t = mapTileInfo(x, y).t;
    if (t.type === 'barbarian') {
      const regen = Math.round(getRegen(state.barbarianStates || {}, x, y, now) * 100);
      return `(${x}|${y}) • Bárbaros ${t.barbarian.name} • ${bl} • defesa ~${t.barbarian.defense} • recursos ${regen}% • ${dist} campos`;
    }
    if (t.type === 'oasis') {
      const mine = state.villages.some((vl) => (vl.oases || []).includes(`${x},${y}`));
      return `(${x}|${y}) • Oásis ${t.oasis.label}${mine ? ' (seu)' : ''} • ${bl} • ${dist} campos`;
    }
    if (t.type === 'poi') {
      const cd = TI.world.poiCooldownLeft(t.poi, (state.pois || {})[`${x},${y}`], now);
      const st = t.poi.kind === 'market' ? 'ofertas raras' : cd === Infinity ? 'já explorada' : cd > 0 ? `reabastece em ${Math.ceil(cd / 3600000)}h` : `defesa ~${t.poi.defense}`;
      return `(${x}|${y}) • ${t.poi.name} • ${st} • ${bl} • ${dist} campos`;
    }
    return `(${x}|${y}) • Vale ${t.valley.label}${t.valley.rare ? ' (rico em cereal)' : ''} • ${bl} • ${dist} campos`;
  }

  function mapSetText(id, text) {
    const el = document.getElementById(id);
    if (el && el.textContent !== text) el.textContent = text;
  }

  function drawMap() {
    const cv = mapCv;
    const host = cv && cv.parentElement;
    if (!host) return;
    const dpr = window.devicePixelRatio || 1;
    const W = host.clientWidth;
    const H = host.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    const ctx = mapCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (mapGlide) {
      if (mapGlide.ref !== ui.mapCenter) {
        mapGlide = null;
      } else {
        const k = Math.min(1, (performance.now() - mapGlide.t0) / mapGlide.dur);
        const ease = 1 - Math.pow(1 - k, 3);
        ui.mapCenter.x = mapGlide.fx + (mapGlide.tx - mapGlide.fx) * ease;
        ui.mapCenter.y = mapGlide.fy + (mapGlide.ty - mapGlide.fy) * ease;
        mapClampCenter();
        if (k >= 1) mapGlide = null;
      }
    }
    const z = mapZoomNow();
    const camX = ui.mapCenter.x;
    const camY = ui.mapCenter.y;
    const now = Date.now();
    const anim = mapCalm() ? 0 : now;
    cv.dataset.zoom = z.toFixed(1);
    cv.dataset.cx = camX.toFixed(2);
    cv.dataset.cy = camY.toFixed(2);
    const toSX = (x) => (x - camX) * z + W / 2;
    const toSY = (y) => (camY - y) * z + H / 2;

    ctx.fillStyle = '#10201a';
    ctx.fillRect(0, 0, W, H);

    const x0 = Math.max(MAP_MIN, Math.floor(camX - W / 2 / z) - 1);
    const x1 = Math.min(MAP_MAX, Math.ceil(camX + W / 2 / z) + 1);
    const y0 = Math.max(MAP_MIN, Math.floor(camY - H / 2 / z) - 1);
    const y1 = Math.min(MAP_MAX, Math.ceil(camY + H / 2 / z) + 1);
    const mineOases = new Set();
    for (const vl of state.villages) for (const k of vl.oases || []) mineOases.add(k);
    const vMap = new Map(state.villages.map((vl) => [`${vl.x},${vl.y}`, vl]));

    ctx.textBaseline = 'alphabetic';
    for (let y = y1; y >= y0; y--) {
      for (let x = x0; x <= x1; x++) {
        const sx = toSX(x - 0.5);
        const sy = toSY(y + 0.5);
        const e = mapTileInfo(x, y);
        const pv = vMap.get(`${x},${y}`);
        if (pv) mapDrawVillage(ctx, pv, sx, sy, z, pv.id === state.activeVillageId, anim);
        else if (e.t.type === 'barbarian') mapDrawBarbarian(ctx, e, sx, sy, z, now);
        else if (e.t.type === 'oasis') mapDrawOasis(ctx, e, sx, sy, z, mineOases.has(`${x},${y}`));
        else if (e.t.type === 'poi') mapDrawPoi(ctx, e, sx, sy, z, now);
        else mapDrawValley(ctx, e, sx, sy, z);
        if (z >= 30) {
          ctx.strokeStyle = 'rgba(0,0,0,.10)';
          ctx.lineWidth = 1;
          ctx.strokeRect(sx + 0.5, sy + 0.5, z, z);
        }
        if (z >= 70) {
          ctx.fillStyle = 'rgba(255,255,255,.42)';
          ctx.font = `600 ${Math.round(z * 0.11)}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'left';
          ctx.fillText(`${x}|${y}`, sx + 3, sy + z * 0.13 + 2);
        }
      }
    }

    // borda do mundo
    ctx.strokeStyle = 'rgba(251,191,36,.7)';
    ctx.lineWidth = 2;
    ctx.strokeRect(toSX(MAP_MIN - 0.5), toSY(MAP_MAX + 0.5), (MAP_MAX - MAP_MIN + 1) * z, (MAP_MAX - MAP_MIN + 1) * z);

    // caravanas (dourado)
    for (const c of state.tradeCaravans || []) {
      const a = state.villages.find((vl) => vl.id === c.fromVillageId);
      const b = state.villages.find((vl) => vl.id === c.toVillageId);
      if (!a || !b) continue;
      mapDrawRoute(ctx, toSX(a.x), toSY(a.y), toSX(b.x), toSY(b.y), (now - c.departedAt) / Math.max(1, c.arrivesAt - c.departedAt), '#facc15', anim, z, 'cart', c.arrivesAt - now);
    }
    // marchas (vermelho = saque, azul-água = oásis, dourado = colonização)
    for (const m of state.marches || []) {
      const o = state.villages.find((vl) => vl.id === m.originVillageId);
      if (!o) continue;
      const ret = m.status === 'returning';
      const ax = ret ? m.targetX : o.x;
      const ay = ret ? m.targetY : o.y;
      const bx = ret ? o.x : m.targetX;
      const by = ret ? o.y : m.targetY;
      const col = m.mission === 'raid' ? '#f87171' : m.mission === 'oasis' ? '#2dd4bf' : m.mission === 'visit' ? '#fbbf24' : m.mission === 'spy' ? '#a78bfa' : m.mission === 'reinforce' || m.mission === 'recall' ? '#38bdf8' : '#fbbf24';
      mapDrawRoute(ctx, toSX(ax), toSY(ay), toSX(bx), toSY(by), (now - m.departedAt) / Math.max(1, m.arrivesAt - m.departedAt), col, anim, z, 'army', m.arrivesAt - now);
    }
    // invasões a caminho: anel vermelho pulsando na aldeia alvo
    for (const a of state.incomingAttacks || []) {
      const tv = state.villages.find((vl) => vl.id === a.targetVillageId);
      if (!tv) continue;
      if (a.originX != null) {
        mapDrawRoute(ctx, toSX(a.originX), toSY(a.originY), toSX(tv.x), toSY(tv.y), (now - a.departedAt) / Math.max(1, a.impactsAt - a.departedAt), '#ef4444', anim, z, 'army', a.impactsAt - now);
        ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(toSX(a.originX), toSY(a.originY), z * 0.55, 0, 6.283); ctx.stroke();
      }
      const p = 0.5 + 0.5 * Math.sin(anim / 180);
      ctx.strokeStyle = `rgba(239,68,68,${0.45 + p * 0.5})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(toSX(tv.x), toSY(tv.y), z * (0.62 + p * 0.22), 0, 6.283);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.font = `900 ${Math.round(z * 0.3)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('!', toSX(tv.x), toSY(tv.y) - z * 0.72);
    }

    // seleção e passagem do mouse
    const sel = ui.inspectedTile;
    for (const [t, color, lw] of [[mapHover, 'rgba(255,255,255,.9)', 2], [sel, '#fbbf24', 3]]) {
      if (!t) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.strokeRect(toSX(t.x - 0.5) + 1, toSY(t.y + 0.5) + 1, z - 2, z - 2);
    }

    // vinheta suave
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,.28)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // bússola
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath();
    ctx.arc(W - 26, 26, 17, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.font = '800 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', W - 26, 22);
    ctx.beginPath();
    ctx.moveTo(W - 26, 25);
    ctx.lineTo(W - 31, 36);
    ctx.lineTo(W - 21, 36);
    ctx.closePath();
    ctx.fill();

    // textos e radar (DOM)
    mapSetText('mapCoords', `${Math.round(camX)} | ${Math.round(camY)}`);
    const hv = mapHover || (sel && typeof sel.x === 'number' ? sel : null);
    mapSetText('mapInfo', hv ? mapDescribe(hv.x, hv.y, now) : 'Arraste para mover • roda do mouse ou pinça para zoom • toque/clique num quadrante para ver detalhes.');
    const rm = document.getElementById('radarMarker');
    if (rm) {
      const span = MAP_MAX - MAP_MIN;
      rm.style.left = ((camX - MAP_MIN) / span) * 100 + '%';
      rm.style.top = ((MAP_MAX - camY) / span) * 100 + '%';
      rm.style.width = Math.max(8, (W / z / span) * 100 * 1) + '%';
      rm.style.height = Math.max(8, (H / z / span) * 100 * 1) + '%';
      rm.style.minWidth = '8px';
      rm.style.minHeight = '8px';
    }
  }

  function mapDrawRoute(ctx, ax, ay, bx, by, p, color, now, z, kind, remainMs) {
    const pr = Math.max(0, Math.min(1, p));
    ctx.save();
    ctx.setLineDash(kind === 'cart' ? [3, 6] : [10, 7]);
    ctx.lineDashOffset = -now / 55;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = Math.max(2, z * 0.05);
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();
    const px = ax + (bx - ax) * pr;
    const py = ay + (by - ay) * pr;
    const ang = Math.atan2(by - ay, bx - ax);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    const s = Math.max(7, z * 0.2);
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,.7)';
    ctx.lineWidth = 1.5;
    if (kind === 'cart') {
      ctx.fillRect(-s * 0.7, -s * 0.45, s * 1.4, s * 0.9);
      ctx.strokeRect(-s * 0.7, -s * 0.45, s * 1.4, s * 0.9);
    } else {
      ctx.beginPath();
      ctx.moveTo(s, 0);
      ctx.lineTo(-s * 0.7, -s * 0.7);
      ctx.lineTo(-s * 0.35, 0);
      ctx.lineTo(-s * 0.7, s * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    if (z >= 30) {
      const label = fmtTime(Math.max(0, Math.ceil(remainMs / 1000)));
      ctx.font = `800 ${Math.max(10, Math.round(z * 0.17))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,.8)';
      ctx.strokeText(label, px, py - Math.max(12, z * 0.26));
      ctx.fillStyle = '#fff';
      ctx.fillText(label, px, py - Math.max(12, z * 0.26));
    }
  }

  function startMapLoop() {
    if (mapLoopOn) return;
    mapLoopOn = true;
    const frame = () => {
      try {
        if (ui.tab === 'map' && mapCv && mapCv.isConnected) drawMap();
      } catch (err) {
        console.error('Erro ao desenhar o mapa:', err);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function attachMapCanvas() {
    const host = document.getElementById('mapCanvasHost');
    if (!host) return;
    if (!mapCv) createMapCanvas();
    host.appendChild(mapCv);
    startMapLoop();
    drawMap();
  }

  // ====================================================================
  // ATUALIZAÇÃO INCREMENTAL DO DOM (V1.7.4)
  // Em vez de reconstruir todo o #app a cada segundo (o que derrubava o teclado, perdia
  // cliques e tirava o foco), os nós existentes são mantidos e só o que mudou é alterado.
  // ====================================================================
  const MORPH_KEEP_CHILDREN = new Set(['mapCanvasHost', 'mapInfo', 'mapCoords']); // conteúdo gerido por JS
  const MORPH_ANIM_STYLE = /^animation-delay:-[\d.]+s$/;

  function morphSyncAttrs(a, b) {
    const focused = a === document.activeElement;
    for (const at of Array.from(b.attributes)) {
      if (at.name === 'value' && focused) continue;
      if (at.name === 'style' && MORPH_ANIM_STYLE.test(at.value) && MORPH_ANIM_STYLE.test(a.getAttribute('style') || '')) continue; // não reinicia animações
      if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    }
    for (const at of Array.from(a.attributes)) {
      if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
    }
  }

  function morphElement(a, b) {
    const oldId = a.getAttribute('id');
    if (a.getAttribute('id') !== b.getAttribute('id') || a.getAttribute('class') !== b.getAttribute('class')) {
      // o papel do elemento pode ter mudado: descarta handlers antigos (bindEvents religa os atuais)
      a.onclick = a.oninput = a.onchange = a.onkeydown = null;
    }
    morphSyncAttrs(a, b);
    const tag = a.tagName;
    const focused = a === document.activeElement;
    if (MORPH_KEEP_CHILDREN.has(a.id)) {
      if (oldId !== a.id) a.textContent = ''; // nó reaproveitado de outra aba: não herda conteúdo antigo
      return;
    }
    if (tag === 'TEXTAREA') {
      if (!focused && a.value !== b.value) a.value = b.value;
      return;
    }
    morphChildren(a, b);
    if (tag === 'INPUT') {
      if (!focused) {
        const nv = b.getAttribute('value') || '';
        if (a.value !== nv) a.value = nv;
      }
    } else if (tag === 'SELECT') {
      if (!focused && a.value !== b.value) a.value = b.value;
    }
  }

  function morphChildren(from, to) {
    const fc = Array.from(from.childNodes);
    const tc = Array.from(to.childNodes);
    const n = Math.max(fc.length, tc.length);
    for (let i = 0; i < n; i++) {
      const a = fc[i];
      const b = tc[i];
      if (!b) {
        from.removeChild(a);
      } else if (!a) {
        from.appendChild(document.importNode(b, true));
      } else if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) {
        from.replaceChild(document.importNode(b, true), a);
      } else if (a.nodeType === 3 || a.nodeType === 8) {
        if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
      } else {
        morphElement(a, b);
      }
    }
  }

  function morphInto(root, html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    morphChildren(root, tpl.content);
  }

  function render() {
    const prevCatalog = document.getElementById('buildingCatalogList');
    if (prevCatalog) {
      ui.catalogScrollTop = prevCatalog.scrollTop;
    }
    const prevWinScrollY = window.scrollY;

    const now = Date.now();
    const v = getActiveVillage();
    const cap = getCapacities(v);
    curEvent = state.event || null;
    const evmNow = TI.events.prodMultNow(state.event, now);
    const prod = getHourlyProd(v, state.worldSeed, state.alliance, evmNow, state.relics);
    const alBonus = getAllianceBonuses(state.alliance);
    const root = document.getElementById('app');

    const incAtk = state.incomingAttacks[0] || null;
    const peaceRemMs = Math.max(0, (state.peaceEndsAt || 0) - now);
    const isPeace = peaceRemMs > 0;
    const peaceDays = Math.floor(peaceRemMs / 86400000);
    const peaceHours = Math.floor((peaceRemMs % 86400000) / 3600000);

    const activeTrainingUnits = v.training.reduce(
      (sum, item) => sum + Math.max(0, item.count - item.completedCount),
      0
    );

    const offlineChip = TI.pwa.isOnline() ? '' : `<span class="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-stone-700 text-stone-100 text-[11px] font-bold" title="Sem internet: o jogo continua salvo neste aparelho">${svgIcon('offline', 'w-3.5 h-3.5')}<span class="hidden sm:inline">Offline</span></span>`;
    const installChip = TI.pwa.canInstall() && !TI.pwa.isStandalone() ? `<button id="btnInstallApp" class="px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold cursor-pointer">Instalar</button>` : '';
    const evActive = TI.events.isActive(state.event, now) ? state.event : null;
    const evBanner = evActive
      ? (() => {
          const T = TI.events.TYPES[evActive.type];
          const bad = T.kind === 'bad';
          return `<div class="px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${bad ? 'bg-red-950/80 border-red-500/70 text-red-100' : 'bg-emerald-950/80 border-emerald-500/70 text-emerald-100'}">
            <span class="inline-flex items-center gap-1.5 min-w-0">${svgIcon(bad ? 'alert' : 'star', 'w-4 h-4 shrink-0')}<span class="truncate">${T.name}: ${T.desc}</span></span>
            <span class="font-mono px-2 py-0.5 rounded ${bad ? 'bg-red-800' : 'bg-emerald-800'} shrink-0">${fmtTime(Math.max(0, Math.ceil((evActive.endsAt - now) / 1000)))}</span></div>`;
        })()
      : '';
    const stAlerts = computeStorageAlerts(now);
    const stBanner = stAlerts.length
      ? `<div class="px-3 py-2 rounded-xl bg-amber-950/80 border border-amber-500/70 text-amber-100 text-[11px] font-bold space-y-0.5">${stAlerts.slice(0, 2).map((a) => `<div class="inline-flex items-start gap-1.5">${svgIcon('alert', 'w-3.5 h-3.5 shrink-0 mt-px')}<span>${esc(alertText(a))}</span></div>`).join('<br>')}${stAlerts.length > 2 ? `<div class="text-amber-300">e mais ${stAlerts.length - 2} alerta(s)…</div>` : ''}</div>`
      : '';
    const cloudBadge = !isSupabaseConfigured
      ? `<button id="btnCloudLogin" class="px-2.5 py-1.5 rounded-lg bg-amber-950/70 hover:bg-amber-900 border border-amber-500/50 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">${svgIcon('cloud', 'w-3.5 h-3.5')}<span>Configurar Nuvem</span></button>`
      : cloud.user
      ? `<button id="btnCloudMenu" class="px-2.5 py-1.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/60 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
           ${svgIcon(cloud.status === 'syncing' ? 'sync' : cloud.status === 'error' ? 'alert' : 'cloud', 'w-3.5 h-3.5')}
           <span class="max-w-[110px] truncate">${esc(cloud.user.email || 'Conectado')}</span>
         </button>`
      : `<button id="btnCloudLogin" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow cursor-pointer">
           ${svgIcon('cloud', 'w-3.5 h-3.5')}
           <span>Entrar / Nuvem</span>
         </button>`;

    morphInto(root, `
      <header class="sticky top-0 z-30 bg-stone-900 text-stone-100 border-b border-stone-700 shadow-lg">
        <div class="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="px-2 py-0.5 rounded bg-amber-600/20 border border-amber-500/50 text-amber-300 text-[11px] font-extrabold">V1.10.0</span>
              ${
                state.alliance
                  ? `<span class="px-2 py-0.5 rounded bg-sky-950 border border-sky-500/60 text-sky-200 text-[11px] font-extrabold">[${esc(state.alliance.tag)}] Nv.${Number(state.alliance.level) || 1}</span>`
                  : ''
              }
              ${
                state.villages.length > 1
                  ? `<select id="villageSelect" class="bg-stone-800 border border-amber-500/60 text-amber-100 font-bold text-xs sm:text-sm rounded-lg px-2 py-1">
                      ${state.villages
                        .map((vl) => `<option value="${vl.id}" ${vl.id === v.id ? 'selected' : ''}>${vl.name} (${vl.x}|${vl.y})</option>`)
                        .join('')}
                    </select>`
                  : `<h1 class="font-bold text-sm sm:text-base text-amber-100 truncate">${esc(v.name)} (${v.x}|${v.y})</h1>`
              }
              <span class="hidden md:inline-block text-[10px] font-mono px-2 py-0.5 rounded bg-stone-800 border border-stone-700 text-amber-300">Seed: ${esc(state.worldSeed)}</span>
              ${
                isPeace
                  ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-sky-950 border border-sky-500/60 text-sky-200">${svgIcon('peace', 'w-3 h-3')}<span>Paz: ${peaceDays > 0 ? `${peaceDays}d ${peaceHours}h` : peaceHours > 0 ? `${peaceHours}h ${Math.floor((peaceRemMs % 3600000) / 60000)}min` : `${Math.max(1, Math.ceil(peaceRemMs / 60000))}min`}</span></span>`
                  : ''
              }
            </div>

            <div class="flex items-center gap-1.5">
              <span id="pwaSlot" class="contents">${offlineChip}${installChip}</span>${cloudBadge}
              <button id="btnSound" class="px-2 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-200 text-xs font-bold inline-flex items-center justify-center cursor-pointer" title="Som">
                ${svgIcon(state.soundEnabled ? 'sound_on' : 'sound_off', 'w-4 h-4')}
              </button>
              <button id="btnSave" class="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                ${svgIcon('save', 'w-3.5 h-3.5')}
                <span>Save</span>
              </button>
            </div>
          </div>

          ${
            incAtk
              ? `<div class="px-3 py-2 rounded-xl bg-red-950 border border-red-500 text-red-100 flex items-center justify-between gap-2 text-xs font-bold animate-pulse">
                  <span class="inline-flex items-center gap-1.5">${svgIcon('alert', 'w-4 h-4 text-red-400')}<span>INVASÃO: ${esc(incAtk.attacker)}${incAtk.originX != null ? ` de (${incAtk.originX}|${incAtk.originY})` : ''} (Força ~${Number(incAtk.atkPower) || 0} • Sua defesa: ${getVillageDefense(state.villages.find((vl) => vl.id === incAtk.targetVillageId) || v).power})</span></span>
                  <span class="font-mono bg-red-800 px-2 py-0.5 rounded">Impacto: ${fmtTime(Math.max(0, Math.ceil((incAtk.impactsAt - now) / 1000)))}</span>
                </div>`
              : ''
          }

          <div id="evSlot">${evBanner}</div>

          <div id="stSlot">${stBanner}</div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            ${['wood', 'clay', 'iron', 'crop']
              .map((r) => {
                const cfg = FIELD_CONFIG[r];
                const cur = Math.floor(v.resources[r]);
                const max = r === 'crop' ? cap.granary : cap.warehouse;
                const p = prod[r];
                const pct = Math.min(100, (cur / Math.max(1, max)) * 100);
                return `
                  <div class="rounded-lg p-2 bg-stone-800/90 border border-stone-700">
                    <div class="flex items-center justify-between text-xs mb-1">
                      <span class="font-semibold inline-flex items-center gap-1.5 ${cfg.light}">${svgIcon(cfg.iconName, 'w-3.5 h-3.5')}<span>${cfg.label}</span></span>
                      <span class="text-[11px] font-bold ${p >= 0 ? 'text-emerald-400' : 'text-red-400'}">${p >= 0 ? '+' : ''}${fmtNum(p)}/h</span>
                    </div>
                    <div class="flex items-baseline justify-between text-xs mb-1">
                      <strong class="text-white text-sm">${fmtNum(cur)}</strong>
                      <span class="text-[11px] text-stone-400">/ ${fmtNum(max)}</span>
                    </div>
                    <div class="w-full h-1.5 bg-stone-950 rounded-full overflow-hidden">
                      <div class="h-full ${cfg.bar}" style="width:${pct}%"></div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </header>

      <div id="toastSlot" class="contents">${
        ui.toast
          ? `<div class="fixed bottom-20 inset-x-0 z-40 flex justify-center px-4 pointer-events-none">
              <div class="px-4 py-2.5 rounded-xl shadow-xl border text-xs sm:text-sm font-semibold ${ui.toast.isErr ? 'bg-red-950 border-red-600 text-red-100' : 'bg-stone-900 border-amber-500 text-amber-100'}">
                ${esc(ui.toast.msg)}
              </div>
            </div>`
          : ''
      }</div>

      <main class="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 pb-24">
        ${renderTabContent(v, cap, prod, alBonus, now)}
      </main>

      <nav class="fixed bottom-0 inset-x-0 z-30 bg-stone-900 text-stone-300 border-t border-stone-700 shadow-2xl">
        <div class="max-w-4xl mx-auto grid grid-cols-8 h-16">
          ${[
            { id: 'fields', label: 'Campos', icon: 'nav_fields' },
            { id: 'center', label: 'Aldeia', icon: 'nav_center', badge: v.queue.length > 0 ? `${v.queue.length}/${queueLimit(v)}` : '' },
            { id: 'barracks', label: 'Quartel', icon: 'nav_barracks', badge: activeTrainingUnits > 0 ? `${activeTrainingUnits}` : state.marches.length > 0 ? `${state.marches.length}` : '' },
            { id: 'market', label: 'Mercado', icon: 'nav_market', badge: (state.tradeCaravans || []).length > 0 ? `${state.tradeCaravans.length}` : '' },
            { id: 'alliance', label: 'Aliança', icon: 'nav_alliance', badge: state.alliance ? `Nv.${state.alliance.level}` : '' },
            { id: 'map', label: 'Mapa', icon: 'nav_map', badge: v.oases.length > 0 ? `${v.oases.length}` : '' },
            { id: 'progress', label: 'Metas', icon: 'nav_progress', badge: TI.missions.claimable(state).length > 0 ? `${TI.missions.claimable(state).length}` : '' },
            { id: 'reports', label: 'Relatórios', icon: 'nav_reports', badge: state.reports.filter((r) => !r.read).length > 0 ? `${state.reports.filter((r) => !r.read).length}` : '' },
          ]
            .map(
              (t) => `
                <button data-tab="${t.id}" class="nav-btn relative flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-bold cursor-pointer ${
                  ui.tab === t.id ? 'text-amber-400 bg-stone-800 border-t-2 border-amber-400' : 'text-stone-400 hover:text-stone-200'
                }">
                  ${svgIcon(t.icon, 'w-4 h-4 sm:w-5 sm:h-5')}
                  <span class="truncate max-w-full px-0.5">${t.label}</span>
                  ${t.badge ? `<span class="absolute top-1 right-1 sm:right-2 px-1 py-0.2 rounded-full bg-amber-500 text-stone-950 text-[8px] font-black">${t.badge}</span>` : ''}
                </button>
              `
            )
            .join('')}
        </div>
      </nav>

      ${ui.inspectedTile ? renderTileModal(v, now) : ''}
      ${ui.showSave ? renderSaveModal() : ''}
    `);

    const nextCatalog = document.getElementById('buildingCatalogList');
    if (nextCatalog && ui.catalogScrollTop > 0) {
      nextCatalog.scrollTop = ui.catalogScrollTop;
    }
    if (prevWinScrollY > 0 && window.scrollY !== prevWinScrollY) {
      window.scrollTo(0, prevWinScrollY);
    }

    attachMapCanvas();
    bindEvents(v, cap, now);
  }

  // ====================================================================
  // CENA DA ALDEIA (aba Campos): campos ilustrados, centro e Muralha em volta dos campos
  // ====================================================================
  const FV_R = 51; // raio do anel da muralha (viewBox 0..100, centro 50,50)

  function fvDelay(now, dur, off = 0) {
    return `animation-delay:-${((now / 1000 + off) % dur).toFixed(2)}s`;
  }

  function fvGlyph(type, lvl, now, seed) {
    const L = Math.max(0, lvl);
    const off = seed * 0.37;
    if (type === 'wood') {
      const n = L >= 8 ? 3 : L >= 4 ? 2 : 1;
      const order = n === 3 ? [[-4.8, 1.8, 0.78], [4.8, 1.8, 0.78], [0, 0.4, 1]] : n === 2 ? [[-3.2, 1.2, 0.85], [3.2, 0.8, 1]] : [[0, 0.6, 1]];
      const sc = 0.62 + L * 0.045;
      return order
        .map(
          ([x, y, s], i) =>
            `<g transform="translate(${x} ${y}) scale(${(s * sc).toFixed(2)})"><g class="fv-sway" style="${fvDelay(now, 3.4, off + i)}"><rect x="-.9" y="1.5" width="1.8" height="4.5" fill="#6b4423"/><path d="M0 -8 L4.4 -.5 H-4.4Z" fill="#2f7d3a"/><path d="M0 -4.6 L5.4 3 H-5.4Z" fill="#3b9648"/><path d="M0 -8 L1.6 -5.6 H-1.6Z" fill="#8fd694" opacity=".6"/></g></g>`
        )
        .join('');
    }
    if (type === 'clay') {
      const piles = Math.min(5, 1 + Math.floor(L / 2));
      const pos = [[-4.4, 1.4], [4.4, 1.6], [0, -1.8], [-2, 3.2], [2.4, 3.4]];
      let s = `<ellipse cx="0" cy="2" rx="7.4" ry="3.7" fill="#6e3718"/><ellipse cx="0" cy="1.6" rx="5.6" ry="2.6" fill="#a8572a"/><ellipse cx="-1" cy="1.2" rx="3" ry="1.2" fill="#c97b46" opacity=".7"/>`;
      for (let i = 0; i < piles; i++) {
        const [x, y] = pos[i];
        s += `<g transform="translate(${x} ${y})"><rect x="-2" y="-1.6" width="4" height="1.7" rx=".3" fill="#c2693a" stroke="#7a3b1b" stroke-width=".3"/><rect x="-1.4" y="-3.2" width="2.8" height="1.7" rx=".3" fill="#d27c4a" stroke="#7a3b1b" stroke-width=".3"/></g>`;
      }
      return s;
    }
    if (type === 'iron') {
      const gems = Math.min(5, Math.ceil(L / 2));
      const gp = [[-2.6, 0.4], [2.4, 0.8], [0.2, -2.4], [-4.6, 3.2], [4.6, 3.4]];
      let s = `<path d="M-7.6 5.4 L-2.6 -5.6 L0.6 -0.6 L3.6 -3.6 L7.6 5.4Z" fill="#5b6472"/><path d="M-2.6 -5.6 L-0.6 -2.2 L-3.4 -0.8Z" fill="#e5e7eb"/><path d="M3.6 -3.6 L5 -.8 L2.6 -.6Z" fill="#d1d5db"/><path d="M-7.6 5.4 L-2.6 -5.6 L-4.4 1.4Z" fill="#475061"/>`;
      for (let i = 0; i < gems; i++) {
        const [x, y] = gp[i];
        s += `<path class="fv-flicker" style="${fvDelay(now, 1.1, off + i * 0.3)}" d="M${x} ${y - 1.5} l1 1.5 -1 1.5 -1 -1.5z" fill="#7dd3fc" stroke="#0369a1" stroke-width=".2"/>`;
      }
      return s;
    }
    // crop
    const n = 4 + Math.floor(L / 2);
    const h = 2.6 + L * 0.38;
    let s = `<path d="M-8 5 L-5.6 -3.4 H5.6 L8 5Z" fill="#b98a3c"/><path d="M-8 5 L-5.6 -3.4 H-4.6 L-6.6 5Z" fill="#a47630" opacity=".6"/>`;
    const rows = L >= 5 ? 2 : 1;
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < n; i++) {
        const x = -5.2 + (i * 10.4) / (n - 1) + (r ? 0.7 : 0);
        const y = 3.6 - r * 3.2;
        s += `<g class="fv-sway" style="${fvDelay(now, 3.4, off + i * 0.25 + r)}"><line x1="${x.toFixed(2)}" y1="${y}" x2="${x.toFixed(2)}" y2="${(y - h).toFixed(2)}" stroke="#c9961a" stroke-width=".7"/><ellipse cx="${x.toFixed(2)}" cy="${(y - h).toFixed(2)}" rx=".95" ry="1.7" fill="#f4c542"/></g>`;
      }
    }
    return s;
  }

  function fvWallSvg(wl, queued, selected, now) {
    const R = FV_R;
    if (wl <= 0) {
      return `<circle cx="50" cy="50" r="${R}" fill="none" stroke="#a8a29e" stroke-width="1.2" stroke-dasharray="2.2 2" opacity=".9" class="${queued ? 'fv-pulse' : ''}"/>`;
    }
    const w = 1.6 + wl * 0.5;
    const tier = wl <= 3 ? { base: '#6b4a28', top: '#a9824f', edge: '#c9a46f' } : wl <= 7 ? { base: '#78716c', top: '#b6b0aa', edge: '#d6d3d1' } : { base: '#3f3a36', top: '#7a736c', edge: '#a8a29e' };
    let s = `<g style="filter:drop-shadow(0 .7px .7px rgba(0,0,0,.45))" class="${queued ? 'fv-pulse' : ''}">`;
    s += `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${tier.base}" stroke-width="${w.toFixed(2)}"/>`;
    s += `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${tier.top}" stroke-width="${(w - 0.9).toFixed(2)}" stroke-dasharray="${wl <= 3 ? '1.5 .55' : '2.7 .55'}"/>`;
    s += `<circle cx="50" cy="50" r="${(R + w / 2 - 0.35).toFixed(2)}" fill="none" stroke="${tier.edge}" stroke-width=".75" stroke-dasharray="${wl <= 3 ? '.7 .9' : '1.4 1.1'}"/>`;
    if (wl >= 4) {
      for (let k = 0; k < 8; k++) {
        const a = ((22.5 + k * 45) * Math.PI) / 180;
        const cx = 50 + R * Math.cos(a);
        const cy = 50 + R * Math.sin(a);
        const tr = 3.3 + (wl >= 8 ? 0.7 : 0);
        s += `<g transform="translate(${cx.toFixed(2)} ${cy.toFixed(2)})"><circle r="${tr}" fill="${tier.base}" stroke="${tier.edge}" stroke-width=".9"/><circle r="${(tr - 1.3).toFixed(2)}" fill="${tier.top}"/>`;
        if (wl >= 8) s += `<path class="fv-flicker" style="${fvDelay(now, 1.1, k * 0.3)}" d="M0 -1.2 Q1.1 -2.7 0 -4.4 Q-1.1 -2.7 0 -1.2Z" fill="#fb923c"/>`;
        s += `</g>`;
      }
    }
    if (wl >= 7) {
      s += `<g><rect x="45.6" y="${R + 50 - 5.4}" width="8.8" height="9.2" fill="${tier.base}" stroke="${tier.edge}" stroke-width=".9"/><path d="M47.4 ${R + 50 + 3.8} V${R + 50 - 1.2} A2.6 2.6 0 0 1 52.6 ${R + 50 - 1.2} V${R + 50 + 3.8}Z" fill="#241a14"/></g>`;
    }
    s += `</g>`;
    if (selected) s += `<circle cx="50" cy="50" r="${(R + w / 2 + 1.7).toFixed(2)}" fill="none" stroke="#fbbf24" stroke-width=".7" stroke-dasharray="2.4 1.6"/>`;
    return s;
  }

  function renderFieldsScene(v, now, selField, wallSel) {
    const wallEs = effectiveSlot(v, v.slots.find((s) => s.id === WALL_SLOT_ID));
    const wl = wallEs.builtLevel;
    const wQueued = wallEs.level > wallEs.builtLevel;
    const bs = biomeOfVillage(v).scene;
    // flores/tufos determinísticos (apenas decoração)
    let rs = 1234567 + (v.x || 0) * 31 + (v.y || 0) * 17;
    const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296);
    let deco = '';
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 45;
      const x = 50 + r * Math.cos(a);
      const y = 50 + r * Math.sin(a);
      const c = bs.dots[Math.floor(rnd() * bs.dots.length)];
      deco += i % 3 === 0 ? `<path d="M${x.toFixed(1)} ${y.toFixed(1)} l.6 -1.4 .6 1.4z" fill="${bs.tuft}" opacity=".55"/>` : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r=".55" fill="${c}" opacity=".8"/>`;
    }
    for (let i = 0; i < 12 && bs.extra; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 44;
      const x = 50 + r * Math.cos(a);
      const y = 50 + r * Math.sin(a);
      const k = 0.7 + rnd() * 0.8;
      if (bs.extra === 'puddle') deco += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(1.8 * k + 0.6).toFixed(1)}" ry="${(0.9 * k).toFixed(1)}" fill="#5b8fa3" opacity=".55"/>`;
      else if (bs.extra === 'rock') deco += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(1.2 * k).toFixed(1)}" ry="${(0.75 * k).toFixed(1)}" fill="#8b9097"/><ellipse cx="${(x - 0.3).toFixed(1)}" cy="${(y - 0.3).toFixed(1)}" rx="${(0.6 * k).toFixed(1)}" ry="${(0.35 * k).toFixed(1)}" fill="#d1d5db"/>`;
      else if (bs.extra === 'dune') deco += `<path d="M${(x - 2.6 * k).toFixed(1)} ${y.toFixed(1)} q${(2.6 * k).toFixed(1)} ${(-1.8 * k).toFixed(1)} ${(5.2 * k).toFixed(1)} 0" stroke="#c99a52" stroke-width=".5" fill="none" opacity=".75"/>`;
      else if (bs.extra === 'mound') deco += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(3.2 * k).toFixed(1)}" ry="${(1.3 * k).toFixed(1)}" fill="#c3d47e" opacity=".5"/>`;
      else if (bs.extra === 'tree') deco += `<path d="M${x.toFixed(1)} ${(y - 2.6 * k).toFixed(1)} l${(1.5 * k).toFixed(1)} ${(3 * k).toFixed(1)} h${(-3 * k).toFixed(1)}z" fill="#1f5a2a" opacity=".85"/>`;
    }
    const ground = { wood: '#2f6f2f', clay: '#8a5a32', iron: '#59606b', crop: '#a78a3a' };
    const paths = FIELD_POSITIONS.map((p) => `<path d="M50 50 Q${(50 + p.x) / 2 + (p.id % 2 ? 3 : -3)} ${(50 + p.y) / 2} ${p.x} ${p.y}" fill="none" stroke="#e7d2a1" stroke-width="1.5" stroke-linecap="round" stroke-dasharray=".1 2.6" opacity=".75"/>`).join('');
    const plots = FIELD_POSITIONS.map((pos) => {
      const fld = v.fields.find((x) => x.id === pos.id);
      const fc = FIELD_CONFIG[fld.type];
      const sel = !wallSel && fld.id === selField.id;
      const eff = effectiveFieldLevel(v, fld);
      const queued = eff > fld.level;
      return `<g class="field-btn fv-field" data-field="${fld.id}" tabindex="0" role="button" aria-label="${esc(fc.fieldName)} ${fld.id}, nível ${fld.level}" transform="translate(${pos.x} ${pos.y})">
        <circle r="11" fill="transparent"/>
        <ellipse cx="0" cy="4.6" rx="9.6" ry="4.8" fill="${ground[fld.type]}" opacity=".5"/>
        ${sel ? '<circle r="11.4" fill="none" stroke="#fbbf24" stroke-width="1.1" stroke-dasharray="3 2.2" class="fv-spin"/>' : ''}
        ${queued ? '<circle r="10" fill="none" stroke="#f59e0b" stroke-width=".9" class="fv-pulse"/>' : ''}
        <g class="fv-glyph">${fvGlyph(fld.type, fld.level, now, fld.id)}</g>
        <g transform="translate(6.4 6.6)"><circle r="3.5" fill="#1c1917" stroke="${queued ? '#f59e0b' : '#fbbf24'}" stroke-width=".8"/><text y="1.25" text-anchor="middle" font-size="3.8" font-weight="800" fill="#fff" font-family="Inter,system-ui,sans-serif">${fld.level}</text></g>
      </g>`;
    }).join('');
    const village = `<g class="fv-center" id="goCenterCircle" tabindex="0" role="button" aria-label="Ir para o centro da aldeia" transform="translate(50 50)">
      <circle r="13" fill="transparent"/>
      <g class="fv-glyph">
        <ellipse cx="0" cy="4" rx="12" ry="7.4" fill="#d9c28f" stroke="#b79b62" stroke-width=".5"/>
        <g transform="translate(-8.4 2.4)"><rect x="-3.2" y="-2.4" width="6.4" height="5.2" fill="#ead9b0" stroke="#8b7440" stroke-width=".3"/><path d="M-4.2 -2.4 L0 -6.4 L4.2 -2.4Z" fill="#a8432d"/></g>
        <g transform="translate(8.6 2.6)"><rect x="-3" y="-2" width="6" height="4.8" fill="#ead9b0" stroke="#8b7440" stroke-width=".3"/><path d="M-4 -2 L0 -5.8 L4 -2Z" fill="#a8432d"/><rect x="-.8" y="0" width="1.6" height="2.8" fill="#6b4423"/></g>
        <g transform="translate(0 -.4)"><rect x="-4.6" y="-3.4" width="9.2" height="7.6" fill="#f1e2bd" stroke="#8b7440" stroke-width=".35"/><path d="M-5.8 -3.4 L0 -9.8 L5.8 -3.4Z" fill="#b4452f"/><rect x="-1.1" y="1" width="2.2" height="3.2" rx=".4" fill="#5a3a1c"/><rect x="2" y="-1.4" width="1.6" height="1.6" fill="#7dd3fc"/><rect x="3.4" y="-8.6" width="1.6" height="3.2" fill="#8b7440"/></g>
        <g>${[0, 1, 2].map((i) => `<circle class="fv-smoke" style="${fvDelay(now, 4, i * 1.33)}" cx="4.2" cy="-9" r="1.1" fill="#e7e5e4"/>`).join('')}</g>
      </g>
      <text y="14.6" text-anchor="middle" font-size="3.2" font-weight="800" fill="#1c1917" stroke="#fef3c7" stroke-width=".7" paint-order="stroke" font-family="Inter,system-ui,sans-serif">Centro</text>
    </g>`;
    return `<svg viewBox="-8 -8 116 116" class="w-full h-auto block" role="group" aria-label="Aldeia com 18 campos de recursos cercados por muralha">
      <defs>
        <radialGradient id="fvGrass" cx="50%" cy="45%" r="60%"><stop offset="0%" stop-color="${bs.g[0]}"/><stop offset="70%" stop-color="${bs.g[1]}"/><stop offset="100%" stop-color="${bs.g[2]}"/></radialGradient>
        <radialGradient id="fvOuter" cx="50%" cy="50%" r="50%"><stop offset="85%" stop-color="#cdbf8f" stop-opacity=".55"/><stop offset="100%" stop-color="#cdbf8f" stop-opacity="0"/></radialGradient>
      </defs>
      <circle cx="50" cy="50" r="55" fill="url(#fvOuter)"/>
      <circle cx="50" cy="50" r="${FV_R}" fill="url(#fvGrass)"/>
      <circle cx="50" cy="50" r="22" fill="none" stroke="#fff" stroke-opacity=".14" stroke-dasharray="1 2"/>
      <circle cx="50" cy="50" r="39" fill="none" stroke="#fff" stroke-opacity=".14" stroke-dasharray="1 2"/>
      ${deco}${paths}
      ${fvWallSvg(wl, wQueued, wallSel, now)}
      <circle class="wall-btn" cx="50" cy="50" r="${FV_R}" fill="none" stroke="transparent" stroke-width="8" pointer-events="stroke" tabindex="0" role="button" aria-label="Muralha, nível ${wl}"/>
      ${village}
      ${plots}
    </svg>`;
  }

  // ====================================================================
  // ARTE DAS CONSTRUÇÕES (SVG inline, viewBox 100x100). Cresce com o nível.
  // ====================================================================
  const ART = { stone: '#dccfae', stoneD: '#b9a87c', line: '#6b5a35', roof: '#b4452f', roofD: '#8f3322', wood: '#a2713d', woodD: '#6b4423', hay: '#e9c46a' };
  const artRect = (x, y, w, h, f, s = ART.line, sw = 0.8, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" stroke="${s}" stroke-width="${sw}"/>`;
  const artPoly = (pts, f, s = ART.line, sw = 0.8) => `<polygon points="${pts}" fill="${f}" stroke="${s}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  const artWin = (x, y, w = 6, h = 8) => artRect(x, y, w, h, '#9bd8f5', '#3b2a22', 0.7, 1) + `<path d="M${x + w / 2} ${y}V${y + h}M${x} ${y + h / 2}H${x + w}" stroke="#3b2a22" stroke-width=".5"/>`;
  const artDoor = (x, y, w, h, f = '#5a3a1c') => `<path d="M${x} ${y + h}V${y + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${y + h}Z" fill="${f}" stroke="#2b1a0c" stroke-width=".7"/><circle cx="${x + w * 0.78}" cy="${y + h * 0.62}" r=".9" fill="#f4c542"/>`;
  const artBricks = (x, y, w, h, step = 6) => {
    let d = '';
    for (let yy = y + step; yy < y + h; yy += step) d += `M${x} ${yy}H${x + w}`;
    return `<path d="${d}" stroke="rgba(0,0,0,.15)" stroke-width=".5" fill="none"/>`;
  };
  const artFlag = (x, y, c, now, off, h = 12) => `<path d="M${x} ${y}V${y - h}" stroke="#4a3220" stroke-width="1"/><path class="fv-flag" style="${fvDelay(now, 2.2, off)}" d="M${x} ${y - h}h9l-2.5 3.2 2.5 3.2h-9z" fill="${c}"/>`;
  const artSmoke = (x, y, now) => [0, 1, 2].map((i) => `<circle class="fv-smoke" style="${fvDelay(now, 4, i * 1.33)}" cx="${x}" cy="${y}" r="2" fill="#e7e5e4"/>`).join('');
  const artMerlons = (x, y, w, n, f, s = ART.line) => {
    const step = w / n;
    let out = '';
    for (let i = 0; i < n; i += 2) out += artRect((x + i * step).toFixed(1), y, step.toFixed(1), 4, f, s, 0.6);
    return out;
  };
  const artBarrel = (x, y) => `<g><rect x="${x}" y="${y}" width="9" height="11" rx="3" fill="#9a6a3a" stroke="#4a3220" stroke-width=".7"/><path d="M${x} ${y + 3.5}H${x + 9}M${x} ${y + 7.5}H${x + 9}" stroke="#4a3220" stroke-width=".7"/></g>`;
  const artCrate = (x, y, s = 11) => `<g>${artRect(x, y, s, s, '#b98349', '#4a3220', 0.7)}<path d="M${x} ${y}L${x + s} ${y + s}M${x + s} ${y}L${x} ${y + s}" stroke="#4a3220" stroke-width=".6"/></g>`;

  const BUILD_ART = {
    main_building(L, now) {
      let s = '';
      if (L >= 4) {
        s += artRect(5, 64, 21, 24, ART.stone) + artBricks(5, 64, 21, 24) + artPoly('2,64 15.5,50 29,64', ART.roof) + artWin(11, 70, 6, 8);
        s += artRect(74, 64, 21, 24, ART.stone) + artBricks(74, 64, 21, 24) + artPoly('71,64 84.5,50 98,64', ART.roof) + artWin(83, 70, 6, 8);
      }
      s += artRect(21, 52, 58, 36, ART.stone) + artBricks(21, 52, 58, 36);
      s += artPoly('16,52 50,32 84,52', ART.roof) + '<path d="M26 49L50 35M74 49L50 35M33 52L50 42M67 52L50 42" stroke="rgba(0,0,0,.18)" stroke-width=".6"/>';
      s += artRect(40, 32, 20, 24, ART.stoneD) + artBricks(40, 32, 20, 24, 5) + artPoly('36,32 50,15 64,32', ART.roofD);
      s += `<circle cx="50" cy="43" r="6.4" fill="#fffdf3" stroke="${ART.line}" stroke-width=".9"/><path d="M50 43V38.6M50 43L53.4 43" stroke="#3b2a22" stroke-width=".9" stroke-linecap="round"/>`;
      s += artDoor(43.5, 70, 13, 18) + artWin(27, 62, 7, 9) + artWin(66, 62, 7, 9);
      if (L >= 2) s += artWin(27, 75, 7, 8) + artWin(66, 75, 7, 8);
      if (L >= 7) s += artRect(35, 58, 5, 11, ART.roof, '#5a2218', 0.5) + artRect(60, 58, 5, 11, ART.roof, '#5a2218', 0.5);
      s += artRect(68, 38, 5, 13, '#8a785a') + artSmoke(70.5, 36, now) + artFlag(50, 15, '#dc2626', now, 0, 12);
      if (L >= 10) s += '<circle cx="50" cy="3" r="2" fill="#f4c542"/>';
      return s;
    },
    warehouse(L, now) {
      let s = '';
      if (L >= 3) s += `<g fill="#8b5a2b" stroke="#4a3220" stroke-width=".6">${[0, 1, 2].map((i) => `<ellipse cx="${10 + i * 5}" cy="84" rx="3.4" ry="3.4"/>`).join('')}${[0, 1].map((i) => `<ellipse cx="${12.5 + i * 5}" cy="77.5" rx="3.4" ry="3.4"/>`).join('')}</g>`;
      s += artRect(14, 50, 62, 38, ART.wood) + `<path d="${Array.from({ length: 10 }, (_, i) => `M${20 + i * 6} 50V88`).join('')}" stroke="rgba(0,0,0,.2)" stroke-width=".6"/>`;
      s += artPoly('9,52 45,28 81,52', '#7a4f2a') + '<path d="M17 49L45 32M73 49L45 32M24 52L45 40M66 52L45 40" stroke="rgba(0,0,0,.25)" stroke-width=".6"/>';
      s += artRect(30, 62, 30, 26, ART.woodD, '#2b1a0c', 0.9) + '<path d="M45 62V88M30 62L45 88M60 62L45 88M45 62L30 88M45 62L60 88" stroke="#2b1a0c" stroke-width=".7"/>';
      s += artRect(40, 38, 10, 8, '#2b1a0c', '#2b1a0c', 0.6) + `<rect x="40" y="43" width="10" height="3" fill="${ART.hay}"/>`;
      s += artBarrel(80, 76) + artCrate(82, 62, 10);
      if (L >= 5) s += artCrate(68, 77, 11) + artBarrel(92, 77);
      if (L >= 8) s += '<path d="M45 28V20H62" stroke="#4a3220" stroke-width="1.4" fill="none"/><path d="M61 20V30" stroke="#6b4423" stroke-width=".6"/><ellipse cx="61" cy="33" rx="3.4" ry="3" fill="#d6c08a" stroke="#4a3220" stroke-width=".6"/>';
      return s;
    },
    granary(L, now) {
      let s = '';
      if (L >= 4) {
        s += artRect(72, 40, 17, 48, '#cfd2d9', '#6b7280', 0.8) + '<path d="M72 54H89M72 68H89" stroke="#6b7280" stroke-width=".7"/><path d="M71 40Q80.5 24 90 40Z" fill="#9aa1ad" stroke="#6b7280" stroke-width=".8"/>';
      }
      if (L >= 7) s += artRect(90, 52, 8, 36, '#cfd2d9', '#6b7280', 0.7) + '<path d="M89.5 52Q94 42 98.5 52Z" fill="#9aa1ad" stroke="#6b7280" stroke-width=".7"/>';
      s += artRect(14, 50, 54, 38, '#b94a3a', '#5a2218', 0.9) + '<path d="M14 62H68M14 74H68" stroke="rgba(0,0,0,.18)" stroke-width=".5"/>';
      s += artPoly('9,52 41,28 73,52', '#5b4636') + '<path d="M15 50L41 32M67 50L41 32" stroke="rgba(0,0,0,.25)" stroke-width=".6"/>';
      s += artRect(30, 60, 22, 28, '#a63a2b', '#f5efe0', 1.2) + '<path d="M30 60L52 88M52 60L30 88M41 60V88" stroke="#f5efe0" stroke-width="1"/>';
      s += artRect(35.5, 38, 11, 9, '#2b1a0c', '#f5efe0', 0.9) + `<path d="M35.5 44.5H46.5V47H35.5Z" fill="${ART.hay}"/>`;
      s += '<path d="M41 28V20" stroke="#4a3220" stroke-width="1"/><path d="M36 19H46L43 17.2" stroke="#4a3220" stroke-width=".9" fill="none"/>';
      s += `<g fill="${ART.hay}" stroke="#a88420" stroke-width=".6"><ellipse cx="8" cy="84" rx="6" ry="4.4"/><path d="M3 84H13" stroke="#a88420"/></g>`;
      if (L >= 3) s += `<g fill="${ART.hay}" stroke="#a88420" stroke-width=".6"><ellipse cx="62" cy="86" rx="5" ry="3.6"/><ellipse cx="68" cy="83" rx="4" ry="3"/></g>`;
      return s;
    },
    marketplace(L, now) {
      let s = '';
      const stall = (x0, w, c1, c2, lvl) => {
        const n = Math.max(4, Math.round(w / 8));
        const sw = w / n;
        let t = artRect(x0 + 1, 52, 2.4, 36, '#6b4423', '#3b2a22', 0.5) + artRect(x0 + w - 3.4, 52, 2.4, 36, '#6b4423', '#3b2a22', 0.5);
        t += artRect(x0 + 2, 72, w - 4, 16, ART.wood, '#4a3220', 0.8) + `<path d="M${x0 + 2} 78H${x0 + w - 2}" stroke="rgba(0,0,0,.2)" stroke-width=".5"/>`;
        for (let i = 0; i < n; i++) t += `<rect x="${(x0 + i * sw).toFixed(1)}" y="46" width="${sw.toFixed(1)}" height="12" fill="${i % 2 ? c2 : c1}"/><circle cx="${(x0 + i * sw + sw / 2).toFixed(1)}" cy="58" r="${(sw / 2).toFixed(1)}" fill="${i % 2 ? c2 : c1}"/>`;
        t += `<path d="M${x0} 46H${x0 + w}" stroke="rgba(0,0,0,.25)" stroke-width=".7"/>`;
        const goods = ['#dc2626', '#65a30d', '#f59e0b', '#dc2626', '#65a30d', '#f59e0b'];
        for (let i = 0; i < Math.min(6, 2 + lvl); i++) t += `<circle cx="${(x0 + 6 + i * ((w - 12) / 5)).toFixed(1)}" cy="70" r="2.6" fill="${goods[i]}" stroke="rgba(0,0,0,.35)" stroke-width=".4"/>`;
        return t;
      };
      s += stall(6, L >= 4 ? 42 : 56, '#c0392b', '#fff7e6', L);
      if (L >= 4) s += stall(52, 42, '#2563eb', '#fff7e6', L - 2);
      if (L >= 7) s += `<g fill="#f4c542" stroke="#a88420" stroke-width=".5"><ellipse cx="50" cy="90" rx="4" ry="1.6"/><ellipse cx="50" cy="87.6" rx="4" ry="1.6"/><ellipse cx="50" cy="85.2" rx="4" ry="1.6"/></g>`;
      if (L >= 2) s += artFlag(L >= 4 ? 48 : 60, 46, '#f59e0b', now, 0.4, 14);
      return s;
    },
    embassy(L, now) {
      let s = '';
      s += artRect(14, 84, 72, 5, '#e7e0cc', ART.line, 0.6) + artRect(18, 80, 64, 5, '#efe8d4', ART.line, 0.6);
      s += artRect(20, 50, 60, 6, '#e8dfc4') + artPoly('16,50 50,27 84,50', '#e8dfc4') + artPoly('25,47 50,32 75,47', '#c9bd98', ART.line, 0.6);
      s += `<circle cx="50" cy="41" r="4.6" fill="#f4c542" stroke="#a88420" stroke-width=".7"/><path d="M50 37.6L51.2 40.2L54 40.4L51.8 42.2L52.5 44.8L50 43.3L47.5 44.8L48.2 42.2L46 40.4L48.8 40.2Z" fill="#fff7cc"/>`;
      s += artRect(24, 56, 52, 24, '#d8cfae', ART.line, 0.6) + artDoor(43, 60, 14, 20, '#2b2a45');
      for (const x of [22, 33, 61, 72]) s += artRect(x, 54, 6, 28, '#f6f0dc', ART.line, 0.7) + `<path d="M${x + 2} 55V81M${x + 4} 55V81" stroke="rgba(0,0,0,.12)" stroke-width=".5"/>` + artRect(x - 1, 52, 8, 3, '#e8dfc4', ART.line, 0.5) + artRect(x - 1, 80, 8, 3, '#e8dfc4', ART.line, 0.5);
      s += artFlag(18, 50, '#2563eb', now, 0, 14) + artFlag(82, 50, '#f59e0b', now, 0.8, 14);
      if (L >= 5) s += '<circle cx="39" cy="66" r="1.6" fill="#fde68a"/><circle cx="61" cy="66" r="1.6" fill="#fde68a"/>';
      if (L >= 8) s += '<circle cx="50" cy="26" r="2" fill="#f4c542"/>';
      return s;
    },
    barracks(L, now) {
      let s = '';
      s += artRect(14, 54, 72, 34, '#a8a8b0', '#4b4b55', 0.9) + artBricks(14, 54, 72, 34, 6) + artMerlons(14, 50, 72, 12, '#a8a8b0', '#4b4b55');
      if (L >= 3) s += artRect(3, 36, 17, 52, '#9a9aa3', '#4b4b55', 0.9) + artBricks(3, 36, 17, 52, 6) + artMerlons(3, 32, 17, 5, '#9a9aa3', '#4b4b55') + artRect(9.5, 46, 4, 9, '#1f1f26', '#1f1f26', 0.5) + artFlag(11.5, 32, '#dc2626', now, 0, 12);
      if (L >= 6) s += artRect(80, 36, 17, 52, '#9a9aa3', '#4b4b55', 0.9) + artBricks(80, 36, 17, 52, 6) + artMerlons(80, 32, 17, 5, '#9a9aa3', '#4b4b55') + artRect(86.5, 46, 4, 9, '#1f1f26', '#1f1f26', 0.5) + artFlag(88.5, 32, '#dc2626', now, 0.7, 12);
      s += artDoor(42, 64, 16, 24, '#4a3220') + '<path d="M42 72H58M42 80H58" stroke="#2b2a2f" stroke-width="1.1"/>';
      s += '<path d="M43 52H57V59Q57 65 50 67Q43 65 43 59Z" fill="#c0392b" stroke="#f4c542" stroke-width=".9"/><path d="M46 55L54 63M54 55L46 63" stroke="#f4c542" stroke-width="1.1" stroke-linecap="round"/>';
      if (L >= 2) s += '<g><rect x="20" y="68" width="2" height="20" fill="#6b4423"/><rect x="15" y="72" width="12" height="2" fill="#6b4423"/><circle cx="21" cy="68" r="3" fill="#d6b778" stroke="#4a3220" stroke-width=".6"/></g>';
      if (L >= 4) s += '<path d="M70 74V90M74 72V90M78 74V90" stroke="#6b4423" stroke-width="1.2"/><path d="M70 74L68.6 71M74 72V68.6M78 74L79.4 71" stroke="#cbd0d8" stroke-width="1.3"/>';
      if (L >= 8) s += `<path class="fv-flicker" style="${fvDelay(now, 1.1, 0)}" d="M39 62Q41 58 39 55Q37 58 39 62Z" fill="#fb923c"/><path class="fv-flicker" style="${fvDelay(now, 1.1, 0.5)}" d="M61 62Q63 58 61 55Q59 58 61 62Z" fill="#fb923c"/>`;
      return s;
    },
    cranny(L, now) {
      let s = '';
      s += `<path d="M6 88Q14 54 50 50Q86 54 94 88Z" fill="#6aa84f" stroke="#3f7d2c" stroke-width=".9"/><path d="M20 72Q30 62 40 60M62 60Q72 62 80 72" stroke="rgba(255,255,255,.18)" stroke-width="1.2" fill="none"/>`;
      s += '<path d="M38 88a12 12 0 0 1 24 0Z" fill="#6b4423" stroke="#2b1a0c" stroke-width=".9"/><path d="M42 88V77M46 88V74M50 88V73M54 88V74M58 88V77" stroke="#2b1a0c" stroke-width=".6"/><circle cx="50" cy="82" r="1.6" fill="none" stroke="#c9c9cf" stroke-width="1"/>';
      s += '<g fill="#9ca3af" stroke="#6b7280" stroke-width=".6"><ellipse cx="35" cy="88" rx="4" ry="2.8"/><ellipse cx="65" cy="88" rx="4.4" ry="3"/><ellipse cx="31" cy="85" rx="2.6" ry="1.9"/></g>';
      s += '<g fill="#2f7d3a"><circle cx="14" cy="84" r="5.4"/><circle cx="21" cy="86" r="4.2"/><circle cx="84" cy="84" r="5.6"/><circle cx="77" cy="86.5" r="4"/></g>';
      if (L >= 4) s += '<g fill="#3b9648"><circle cx="26" cy="70" r="4.2"/><circle cx="74" cy="70" r="4.2"/><circle cx="50" cy="56" r="4"/></g>';
      if (L >= 7) s += '<g fill="#276a30"><circle cx="38" cy="62" r="3.2"/><circle cx="62" cy="62" r="3.2"/></g>';
      if (L >= 5) s += `<path d="M86 88V70" stroke="#4a3220" stroke-width="1.2"/><circle class="fv-flicker" style="${fvDelay(now, 1.1, 0)}" cx="86" cy="68" r="2.2" fill="#fde68a"/>`;
      return s;
    },
    city_wall(L, now) {
      const tier = L <= 3 ? { f: '#a2713d', d: '#6b4423', m: '#a2713d' } : L <= 7 ? { f: '#b9b3ac', d: '#6b6761', m: '#b9b3ac' } : { f: '#7a736c', d: '#2f2b28', m: '#7a736c' };
      let s = '';
      if (L <= 3) {
        for (let i = 0; i < 12; i++) s += `<path d="M${8 + i * 7.6} 88V${52 + (i % 3) * 2}L${11.8 + i * 7.6} ${46 + (i % 3) * 2}L${15.6 + i * 7.6} ${52 + (i % 3) * 2}V88Z" fill="${tier.f}" stroke="${tier.d}" stroke-width=".7"/>`;
        s += `<path d="M6 66H94M6 78H94" stroke="${tier.d}" stroke-width="1.4"/>`;
      } else {
        s += artRect(6, 58, 88, 30, tier.f, tier.d, 0.9) + artBricks(6, 58, 88, 30, 6) + artMerlons(6, 54, 88, 16, tier.m, tier.d);
        s += artRect(2, 38, 22, 50, tier.f, tier.d, 0.9) + artBricks(2, 38, 22, 50, 6) + artMerlons(2, 34, 22, 6, tier.m, tier.d);
        s += artRect(76, 38, 22, 50, tier.f, tier.d, 0.9) + artBricks(76, 38, 22, 50, 6) + artMerlons(76, 34, 22, 6, tier.m, tier.d);
        s += artRect(10, 48, 4, 10, '#1f1f26', '#1f1f26', 0.4) + artRect(86, 48, 4, 10, '#1f1f26', '#1f1f26', 0.4);
      }
      s += `<path d="M38 88V70a12 12 0 0 1 24 0V88Z" fill="#2b1a0c" stroke="${tier.d}" stroke-width="1"/>`;
      if (L >= 7) s += '<path d="M42 88V66M46 88V62M50 88V60M54 88V62M58 88V66M38 74H62M38 81H62" stroke="#6b6761" stroke-width=".8"/>';
      if (L >= 8) s += `<path class="fv-flicker" style="${fvDelay(now, 1.1, 0)}" d="M30 76Q33 70 30 65Q27 70 30 76Z" fill="#fb923c"/><path class="fv-flicker" style="${fvDelay(now, 1.1, 0.5)}" d="M70 76Q73 70 70 65Q67 70 70 76Z" fill="#fb923c"/>`;
      if (L >= 4) s += artFlag(13, 34, '#dc2626', now, 0, 12) + artFlag(87, 34, '#dc2626', now, 0.6, 12);
      return s;
    },
    residence(L, now) {
      let s = '';
      s += artRect(20, 50, 60, 38, '#f1e3c1') + '<path d="M20 62H80M20 76H80M36 50V88M64 50V88" stroke="#6b4423" stroke-width="1.1"/><path d="M20 50L36 62M36 50L20 62M64 50L80 62M80 50L64 62" stroke="#6b4423" stroke-width=".8"/>';
      s += artPoly('14,50 50,24 86,50', '#9a3b2b') + '<path d="M24 47L50 28M76 47L50 28M32 50L50 38M68 50L50 38" stroke="rgba(0,0,0,.22)" stroke-width=".6"/>';
      s += artRect(43, 33, 14, 12, '#f1e3c1', ART.line, 0.7) + artPoly('41,33 50,24 59,33', '#9a3b2b') + artWin(46.5, 35, 7, 8);
      s += artDoor(43.5, 68, 13, 20) + artWin(25, 66, 8, 9) + artWin(67, 66, 8, 9);
      if (L >= 2) s += artWin(25, 53, 8, 8) + artWin(67, 53, 8, 8);
      if (L >= 5) s += artRect(40, 63, 20, 3, '#6b4423', '#3b2a22', 0.5) + '<path d="M42 66V70M48 66V70M52 66V70M58 66V70" stroke="#3b2a22" stroke-width=".6"/>';
      s += artRect(70, 30, 5, 14, '#8a785a') + artSmoke(72.5, 28, now);
      if (L >= 3) s += artFlag(50, 24, '#7c3aed', now, 0.3, 12);
      s += '<g stroke="#6b4423" stroke-width=".8" fill="#f5efe0"><path d="M6 88V80H10V88M12 88V80H16V88M18 88V80H22V88"/></g><g><circle cx="9" cy="86" r="1.5" fill="#ec4899"/><circle cx="82" cy="87" r="1.5" fill="#f59e0b"/><circle cx="88" cy="85" r="1.5" fill="#ec4899"/></g>';
      if (L >= 8) s += '<circle cx="50" cy="22" r="1.8" fill="#f4c542"/>';
      return s;
    },
    academy(L, now) {
      let s = '';
      s += artRect(12, 78, 76, 10, '#d9cba5') + artRect(16, 72, 68, 7, '#e6dab6');
      s += artRect(21, 42, 58, 30, '#f1e6c8');
      for (const x of [24, 36, 48.5, 61, 71]) s += artRect(x, 44, 5, 28, '#fffaf0', '#6b5a35', 0.6);
      s += artPoly('14,42 50,20 86,42', '#7a5aa8') + '<path d="M24 40L50 24M76 40L50 24" stroke="rgba(0,0,0,.2)" stroke-width=".6"/>';
      s += artRect(43, 30, 14, 8, '#fffaf0', ART.line, 0.6) + '<path d="M46 33H54M46 35.5H52" stroke="#7a5aa8" stroke-width=".8" stroke-linecap="round"/>';
      s += artDoor(43.5, 54, 13, 18);
      if (L >= 3) s += artFlag(50, 20, '#7c3aed', now, 0.2, 12);
      if (L >= 6) s += '<circle cx="18" cy="64" r="3.2" fill="#fde68a" stroke="#a16207" stroke-width=".7"/><circle cx="82" cy="64" r="3.2" fill="#fde68a" stroke="#a16207" stroke-width=".7"/>';
      if (L >= 9) s += '<circle cx="50" cy="16" r="1.8" fill="#f4c542"/>';
      return s;
    },
  };

  function artScaffold(construct, now) {
    return `<g class="${construct === 'new' ? '' : 'fv-pulse'}" style="${fvDelay(now, 1.6, 0)}">
      <path d="M10 90V30M30 90V24M70 90V24M90 90V30" stroke="#8b5a2b" stroke-width="1.6"/>
      <path d="M8 76H92M8 58H92M8 40H92" stroke="#a2713d" stroke-width="2.6"/>
      <path d="M10 90L30 58M30 90L10 58M70 90L90 58M90 90L70 58" stroke="#6b4423" stroke-width=".9"/>
    </g>`;
  }

  // level = nível construído; construct = null | 'up' (melhoria em andamento) | 'new' (obra inicial)
  function buildingArtSvg(type, level, now, construct, cls = 'w-full h-full') {
    const fn = BUILD_ART[type];
    if (!fn) return '';
    const L = Math.max(0, level || 0);
    const body = L === 0 ? `<g opacity=".35">${fn(1, now)}</g>` : fn(L, now);
    const found = L === 0 ? '<path d="M8 90H92L86 94H14Z" fill="#8a7a5a" stroke="#4a3220" stroke-width=".8"/>' : '';
    return `<svg viewBox="0 0 100 100" class="${cls}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><ellipse cx="50" cy="91" rx="42" ry="6" fill="rgba(0,0,0,.25)"/>${found}${body}${construct ? artScaffold(L === 0 ? 'new' : construct, now) : ''}</svg>`;
  }

  function emptyPlotSvg(cls = 'w-full h-full') {
    return `<svg viewBox="0 0 100 100" class="${cls}" aria-hidden="true"><ellipse cx="50" cy="78" rx="38" ry="12" fill="rgba(120,90,50,.25)" stroke="#8a7a5a" stroke-width="1.2" stroke-dasharray="4 3"/><path d="M18 76V62M82 76V62M50 90V76" stroke="#8b5a2b" stroke-width="2" stroke-linecap="round"/><path d="M18 64Q50 74 82 64" stroke="#c9a46f" stroke-width="1.2" fill="none" stroke-dasharray="2 2"/><path d="M50 40V58M41 49H59" stroke="#7a6a4a" stroke-width="3.4" stroke-linecap="round"/></svg>`;
  }

  const ART_GROUND = 'background:linear-gradient(180deg,#e6f4c4 0%,#b7d37a 62%,#8fb660 100%)';

  function wallPanelHtml(v, cap) {
    const es = effectiveSlot(v, v.slots.find((s) => s.id === WALL_SLOT_ID));
    const c = BUILDING_CONFIG.city_wall;
    const cur = getWallEffects(es.builtLevel);
    const nextLvl = Math.min(MAX_BUILDING_LEVEL, es.level + 1);
    const nx = getWallEffects(Math.min(MAX_BUILDING_LEVEL, es.builtLevel + 1));
    const cost = bldCost('city_wall', nextLvl);
    const sec = bldSec('city_wall', nextLvl, cap.speedMult);
    const unlocked = es.level > 0 || checkReqs('city_wall', v).unlocked;
    const ok = es.level < MAX_BUILDING_LEVEL && canAfford(v.resources, cost) && v.queue.length < queueLimit(v) && unlocked;
    return `<div class="lg:col-span-5 bg-white rounded-2xl border border-stone-300 overflow-hidden shadow-sm">
      <div class="p-4 bg-gradient-to-r from-stone-600 to-stone-800 text-white flex items-center justify-between">
        <div><span class="text-xs uppercase opacity-80">Defesa da aldeia</span><h3 class="text-lg font-bold">${c.name}</h3></div>
        <div class="text-2xl font-black">Nv.${es.builtLevel}${es.level > es.builtLevel ? ` <span class="text-xs font-bold opacity-80">→ ${es.level}</span>` : ''}</div>
      </div>
      <div class="p-4 space-y-3">
        <div class="relative h-36 rounded-xl overflow-hidden border border-stone-300" style="${ART_GROUND}">${buildingArtSvg('city_wall', es.builtLevel, Date.now(), es.level > es.builtLevel ? (es.builtLevel === 0 ? 'new' : 'up') : null, 'absolute inset-0 w-full h-full')}</div>
        <p class="text-xs text-stone-600">${c.desc}</p>
        <div class="text-xs bg-stone-100 p-3 rounded-xl border border-stone-300 space-y-1">
          <div>Agora (Nv.${cur.lvl}): <strong>+${cur.pct}% defesa • +${cur.flat} base • -${cur.loot}% perdas</strong></div>
          ${cur.lvl >= 10 ? '<div class="text-emerald-700 font-bold">Nível máximo atingido</div>' : `<div>Próximo (Nv.${nx.lvl}): <strong class="text-emerald-700">+${nx.pct}% defesa • +${nx.flat} base • -${nx.loot}% perdas</strong></div>`}
          <div>Defesa total da aldeia: <strong>${getVillageDefense(v).power}</strong>${biomeDefNote(v)}</div>
          ${es.level === 0 ? checkReqs('city_wall', v).reqStatus.map((rq) => `<div class="font-semibold inline-flex items-center gap-1 mr-2 ${rq.ok ? 'text-emerald-700' : 'text-red-700'}">${svgIcon(rq.ok ? 'check' : 'cross', 'w-3 h-3')}<span>${rq.label}</span></div>`).join('') : ''}
        </div>
        ${es.level >= MAX_BUILDING_LEVEL ? '' : `<div class="text-xs space-y-1"><div>Custo Nv.${nextLvl}: <strong>${cost.wood} Mad • ${cost.clay} Bar • ${cost.iron} Fer • ${cost.crop} Cer</strong></div><div>Tempo de construção: <strong>${fmtTime(sec)}</strong></div></div>`}
        <button id="btnUpgradeWall" ${ok ? '' : 'disabled'} class="w-full py-3 rounded-xl font-bold text-sm cursor-pointer ${ok ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">${es.level >= MAX_BUILDING_LEVEL ? 'Nível Máximo' : es.level === 0 ? 'Construir Muralha' : `Evoluir para Nível ${nextLvl}`}</button>
      </div>
    </div>`;
  }

  // ----- Alertas de armazém/celeiro -----
  const ALERT_RANK = { '': 0, soon: 1, empty: 1, full: 2 };
  function computeStorageAlerts(now) {
    const evm = TI.events.prodMultNow(state.event, now);
    const out = [];
    for (const vl of state.villages) {
      const c = getCapacities(vl);
      const p = getHourlyProd(vl, state.worldSeed, state.alliance, evm, state.relics);
      for (const r of TI.market.RES) {
        const max = r === 'crop' ? c.granary : c.warehouse;
        const cur = vl.resources[r];
        let level = '';
        let minutes = 0;
        if (p[r] > 0) {
          if (cur >= max - 0.5) level = 'full';
          else {
            minutes = ((max - cur) / p[r]) * 60;
            if (minutes <= 30 && cur / max >= 0.8) level = 'soon';
          }
        } else if (r === 'crop' && p[r] < 0 && cur > 0) {
          minutes = (cur / -p[r]) * 60;
          if (minutes <= 30) level = 'empty';
        }
        if (level) out.push({ key: `${vl.id}:${r}`, village: vl.name, res: r, level, minutes });
      }
    }
    return out;
  }
  function alertText(a) {
    const store = a.res === 'crop' ? 'Celeiro' : 'Armazém';
    if (a.level === 'full') return `${RES_NAMES[a.res]} cheio em ${a.village}: produção sendo desperdiçada. Gaste ou amplie o ${store}.`;
    if (a.level === 'soon') return `${RES_NAMES[a.res]} de ${a.village} enche em ${Math.max(1, Math.ceil(a.minutes))} min.`;
    return `Cereal de ${a.village} acaba em ${Math.max(1, Math.ceil(a.minutes))} min: as tropas consomem mais do que os campos produzem.`;
  }
  function checkStorageAlerts() {
    const alerts = computeStorageAlerts(Date.now());
    const next = {};
    let firstMsg = null;
    for (const a of alerts) {
      next[a.key] = a.level;
      const before = (state.alertState && state.alertState[a.key]) || '';
      if (ALERT_RANK[a.level] > ALERT_RANK[before]) {
        const msg = alertText(a);
        if (!firstMsg) firstMsg = msg;
        TI.pwa.notify(a.level === 'full' ? 'Estoque cheio' : a.level === 'empty' ? 'Cereal acabando' : 'Estoque quase cheio', msg, 'storage-' + a.key);
      }
    }
    state.alertState = next;
    return firstMsg;
  }

  // Tempos longos em dias e horas (ex.: 7d 3h) para não virar 170h 17m 33s
  function fmtLong(sec) {
    if (sec >= 48 * 3600) return `${Math.floor(sec / 86400)}d ${Math.floor((sec % 86400) / 3600)}h`;
    return fmtTime(sec);
  }

  // ----- Resumo (tela inicial) -----
  function summaryHtml(v, cap, prod, now) {
    const evActive = TI.events.isActive(state.event, now) ? state.event : null;
    const cells = TI.market.RES.map((r) => {
      const cfg = FIELD_CONFIG[r];
      const max = r === 'crop' ? cap.granary : cap.warehouse;
      const cur = v.resources[r];
      const p = prod[r];
      let eta;
      if (cur >= max - 0.5 && p > 0) eta = '<span class="text-red-600 font-bold">Cheio!</span>';
      else if (p > 0) eta = `Enche em <strong>${fmtLong(Math.ceil(((max - cur) / p) * 3600))}</strong>`;
      else if (p < 0 && cur > 0) eta = `<span class="text-red-600 font-bold">Acaba em ${fmtLong(Math.ceil((cur / -p) * 3600))}</span>`;
      else eta = '<span class="text-stone-400">—</span>';
      return `<div class="p-2 rounded-lg bg-white border border-stone-200 text-center">
        <div class="inline-flex items-center gap-1 text-[11px] font-bold ${cfg.text}">${svgIcon(cfg.iconName, 'w-3 h-3')}<span>${cfg.label}</span></div>
        <div class="font-mono font-black text-sm ${p >= 0 ? 'text-emerald-700' : 'text-red-600'}">${p >= 0 ? '+' : ''}${fmtNum(p)}/h</div>
        <div class="text-[10px] text-stone-600">${eta}</div></div>`;
    }).join('');
    const qLimit = queueLimit(v);
    const qRows = v.queue.length === 0 ? '<div class="text-stone-500">Nenhuma obra em andamento.</div>' : v.queue.map((q) => {
      const f = q.kind === 'field' ? v.fields.find((x) => x.id === q.targetId) : null;
      const name = q.kind === 'field' ? `${f ? FIELD_CONFIG[f.type].fieldName : 'Campo'} #${q.targetId}` : (BUILDING_CONFIG[q.bType] || {}).name || 'Construção';
      return `<div class="flex justify-between gap-2"><span class="min-w-0">${name} → Nv.${q.targetLevel}</span><span class="font-mono font-bold shrink-0">${fmtTime(Math.max(0, Math.ceil((q.endsAt - now) / 1000)))}</span></div>`;
    }).join('');
    const trRows = v.training.map((t) => {
      const left = Math.max(0, Math.ceil((t.startedAt + t.count * Math.max(250, t.perUnitMs) - now) / 1000));
      return `<div class="flex justify-between gap-2"><span class="truncate">${t.count - t.completedCount}x ${(UNIT_CONFIG[t.unitType] || {}).name || 'Tropas'}</span><span class="font-mono font-bold shrink-0">${fmtTime(left)}</span></div>`;
    }).join('');
    const mv = [];
    for (const a of state.incomingAttacks || []) mv.push(`<div class="flex justify-between gap-2 text-red-700 font-bold"><span class="truncate">Invasão: ${esc(a.attacker)}${a.originX != null ? ` (${a.originX}|${a.originY})` : ''}</span><span class="font-mono shrink-0">${fmtTime(Math.max(0, Math.ceil((a.impactsAt - now) / 1000)))}</span></div>`);
    for (const m of state.marches || []) mv.push(`<div class="flex justify-between gap-2"><span class="truncate">${TI.xui.missionLabel(m)} (${m.targetX}|${m.targetY})</span><span class="font-mono font-bold shrink-0">${fmtTime(Math.max(0, Math.ceil((m.arrivesAt - now) / 1000)))}</span></div>`);
    for (const c of state.tradeCaravans || []) mv.push(`<div class="flex justify-between gap-2"><span class="truncate">Caravana ${esc(c.fromName)} → ${esc(c.toName)}</span><span class="font-mono font-bold shrink-0">${fmtTime(Math.max(0, Math.ceil((c.arrivesAt - now) / 1000)))}</span></div>`);
    if (state.research) mv.push(`<div class="flex justify-between gap-2"><span class="truncate">Pesquisa: ${esc(TI.research.TECHS[state.research.id].name)} Nv.${state.research.level}</span><span class="font-mono font-bold shrink-0">${fmtTime(Math.max(0, Math.ceil((state.research.endsAt - now) / 1000)))}</span></div>`);
    for (const e of state.expeditions || []) mv.push(`<div class="flex justify-between gap-2"><span class="truncate">Expedição: ${esc(TI.adv.TYPES[e.opt.type].name)}</span><span class="font-mono font-bold shrink-0">${fmtTime(Math.max(0, Math.ceil((e.endsAt - now) / 1000)))}</span></div>`);
    const ofs = ((state.market && state.market.offers) || []).length;
    const body = !ui.summaryOpen ? '' : `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${cells}</div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-stone-700">
        <div class="p-2 rounded-lg bg-white border border-stone-200 space-y-0.5"><div class="font-bold text-stone-800">Obras (${v.queue.length}/${qLimit})</div>${qRows}</div>
        <div class="p-2 rounded-lg bg-white border border-stone-200 space-y-0.5"><div class="font-bold text-stone-800">Treino</div>${trRows || '<div class="text-stone-500">Nenhuma tropa em treino.</div>'}</div>
        <div class="p-2 rounded-lg bg-white border border-stone-200 space-y-0.5"><div class="font-bold text-stone-800">A caminho${ofs ? ` • ${ofs} oferta(s)` : ''}</div>${mv.join('') || '<div class="text-stone-500">Nada em trânsito.</div>'}</div>
      </div>${TI.xui.renameHtml(v)}`;
    return `<div class="bg-stone-50 rounded-2xl border border-stone-300 p-3 shadow-sm space-y-2">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-bold text-sm text-stone-800">Resumo de ${esc(v.name)}</h2>
        <div class="flex items-center gap-2">${evActive ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${TI.events.TYPES[evActive.type].kind === 'bad' ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}">${TI.events.TYPES[evActive.type].name}</span>` : ''}
        <button id="btnToggleSummary" class="px-2 py-0.5 rounded-lg bg-stone-200 hover:bg-stone-300 text-[11px] font-bold cursor-pointer">${ui.summaryOpen ? 'Recolher' : 'Expandir'}</button></div>
      </div>${body}</div>`;
  }

  // ----- Aba Progresso: missões e estatísticas -----
  function claimMission(id) {
    const m = TI.missions.list(state).find((x) => x.id === id);
    if (!m || !m.done || m.claimed) return false;
    const av = getActiveVillage();
    const c = getCapacities(av);
    for (const r of TI.market.RES) av.resources[r] = Math.min(r === 'crop' ? c.granary : c.warehouse, av.resources[r] + (m.reward[r] || 0));
    state.missionsClaimed[id] = Date.now();
    return true;
  }

  function progressTabHtml(v, cap, now) {
    const tabBtn = (id, label) => `<button data-progtab="${id}" class="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${ui.progTab === id ? 'bg-amber-600 text-white' : 'bg-stone-200 text-stone-700 hover:bg-stone-300'}">${label}</button>`;
    const list = TI.missions.list(state);
    const doneN = list.filter((m) => m.claimed).length;
    const ready = list.filter((m) => m.done && !m.claimed);
    let body = '';
    if (ui.progTab === 'missions') {
      const cats = [...new Set(list.map((m) => m.cat))];
      body = `<div class="flex flex-wrap items-center justify-between gap-2 text-xs"><span class="font-bold text-stone-700">${doneN} de ${list.length} resgatadas${ready.length ? ` • <span class="text-emerald-700">${ready.length} pronta(s)</span>` : ''}</span>
        <button id="btnClaimAll" ${ready.length ? '' : 'disabled'} class="px-3 py-1.5 rounded-lg font-bold ${ready.length ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">Resgatar todas</button></div>
        <p class="text-[11px] text-stone-500">As recompensas vão para a aldeia ativa e são limitadas pela capacidade do armazém e do celeiro.</p>` +
        cats.map((cat) => `<div class="space-y-1.5"><h3 class="font-bold text-xs uppercase tracking-wide text-stone-500">${cat}</h3>${list.filter((m) => m.cat === cat).map((m) => {
          const pct = Math.round((m.cur / m.goal) * 100);
          return `<div class="p-3 rounded-xl border ${m.claimed ? 'bg-stone-100 border-stone-200 opacity-70' : m.done ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-stone-200'} space-y-1.5">
            <div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-bold text-sm text-stone-800">${m.title}</div><div class="text-[11px] text-stone-600">${m.desc}</div></div>
              ${m.claimed ? '<span class="text-[11px] font-bold text-stone-500 shrink-0">Resgatada</span>' : m.done ? `<button data-claim="${m.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shrink-0">Resgatar</button>` : `<span class="text-[11px] font-mono font-bold text-stone-600 shrink-0">${fmtNum(m.cur)}/${fmtNum(m.goal)}</span>`}</div>
            <div class="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden"><div class="h-full ${m.done ? 'bg-emerald-500' : 'bg-amber-500'}" style="width:${pct}%"></div></div>
            <div class="text-[10px] text-stone-500">Recompensa: +${fmtNum(m.reward.wood)} de cada recurso</div></div>`;
        }).join('')}</div>`).join('');
    } else if (ui.progTab === 'ranking') {
      body = TI.xui.rankingHtml(now);
    } else {
      const s = state.stats;
      const card = (label, value, sub) => `<div class="p-2.5 rounded-xl bg-white border border-stone-200"><div class="text-[10px] font-bold uppercase text-stone-500">${label}</div><div class="font-mono font-black text-lg text-stone-800">${value}</div>${sub ? `<div class="text-[10px] text-stone-500">${sub}</div>` : ''}</div>`;
      const net = s.lootGained - s.lootLost;
      const h = state.history || [];
      const times = h.map((x) => x.t);
      const COL = { wood: '#059669', clay: '#ea580c', iron: '#475569', crop: '#d97706' };
      const prodSeries = TI.market.RES.map((r) => ({ name: RES_NAMES[r], color: COL[r], values: h.map((x) => Number(x.p[r]) || 0) }));
      const lootSeries = [{ name: 'Saque ganho', color: '#059669', values: h.map((x) => Number(x.lg) || 0) }, { name: 'Saque perdido', color: '#dc2626', values: h.map((x) => Number(x.ll) || 0) }];
      body = `<div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        ${card('Obras concluídas', fmtNum(s.built))}${card('Tropas treinadas', fmtNum(s.trained))}${card('Eventos vividos', fmtNum(s.eventsSeen))}
        ${card('Ataques', `${fmtNum(s.battlesWon)} / ${fmtNum(s.battlesLost)}`, 'vitórias / derrotas')}${card('Invasões', `${fmtNum(s.defended)} / ${fmtNum(s.breached)}`, 'repelidas / sofridas')}${card('Baixas', `${fmtNum(s.troopsLost)} / ${fmtNum(s.defLost)}`, 'atacando / defendendo')}
        ${card('Saque ganho', fmtNum(s.lootGained))}${card('Saque perdido', fmtNum(s.lootLost))}${card('Saldo de saques', `${net >= 0 ? '+' : ''}${fmtNum(net)}`)}
        ${card('Caravanas enviadas', fmtNum(s.caravansSent))}${card('Trocas no mercado', fmtNum(s.swaps))}${card('Ofertas aceitas', fmtNum(s.offersDone))}</div>
        <div class="p-3 rounded-xl bg-white border border-stone-200 space-y-1"><h3 class="font-bold text-sm text-stone-800">Produção por hora (todas as aldeias, últimas 24 h)</h3>${TI.stats.lineChart(times, prodSeries, { allowNegative: true, label: 'Produção por hora' })}</div>
        <div class="p-3 rounded-xl bg-white border border-stone-200 space-y-1"><h3 class="font-bold text-sm text-stone-800">Saques acumulados</h3>${TI.stats.lineChart(times, lootSeries, { label: 'Saques acumulados' })}</div>`;
    }
    return `<div class="bg-stone-50 rounded-2xl border border-stone-300 p-4 shadow-sm space-y-3">
      <div class="flex items-center justify-between gap-2"><h2 class="font-bold text-base text-stone-800">Progresso</h2><div class="flex gap-1.5">${tabBtn('missions', 'Missões')}${tabBtn('stats', 'Estatísticas')}${tabBtn('ranking', 'Ranking')}</div></div>${body}</div>`;
  }

  const RES_NAMES = { wood: 'Madeira', clay: 'Barro', iron: 'Ferro', crop: 'Cereal' };

  function marketPricesHtml(now, mBonus) {
    const cells = TI.market.RES.map((r) => {
      const p = TI.market.priceIndex(r, now);
      const tr = TI.market.trend(r, now);
      const cfg = FIELD_CONFIG[r];
      const arrow = tr > 0 ? '<span class="text-red-600" title="Subindo">▲</span>' : tr < 0 ? '<span class="text-emerald-600" title="Caindo">▼</span>' : '<span class="text-stone-400">▬</span>';
      const tone = p >= 1.1 ? 'text-red-700' : p <= 0.9 ? 'text-emerald-700' : 'text-stone-700';
      return `<div class="p-2 rounded-lg bg-stone-50 border border-stone-200 text-center">
        <div class="inline-flex items-center gap-1 font-bold text-[11px] ${cfg.text}">${svgIcon(cfg.iconName, 'w-3 h-3')}<span>${cfg.label}</span></div>
        <div class="font-mono font-black text-base ${tone}">${Math.round(p * 100)}% ${arrow}</div>
        <div class="text-[10px] text-stone-500">${p >= 1.1 ? 'Caro: bom para vender' : p <= 0.9 ? 'Barato: bom para comprar' : 'Preço normal'}</div>
      </div>`;
    }).join('');
    return `<div class="p-4 rounded-xl bg-white border border-stone-200 space-y-2.5 text-xs">
      <div class="flex items-center justify-between"><h3 class="font-bold text-sm text-stone-800">Preços do Mercado</h3>${mBonus > 1 ? '<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold text-[11px]">Mercadores raros: +30%</span>' : ''}</div>
      <p class="text-stone-500">Os preços oscilam ao longo das horas. Entregue o que está caro e receba o que está barato para render mais.</p>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${cells}</div>
    </div>`;
  }

  function npcOffersHtml(v, cap, now, mBonus) {
    const takenIds = (state.market && state.market.taken) || {};
    const list = TI.market.npcOffers(now, mBonus).filter((o) => !(takenIds[o.slot] || []).includes(o.id));
    const rem = Math.max(0, Math.ceil(((TI.market.slotOf(now) + 1) * TI.market.SLOT_MS - now) / 1000));
    const rows = list.length === 0
      ? '<p class="text-stone-500">Todas as ofertas desta rodada já foram aceitas.</p>'
      : list.map((o) => {
          const edge = TI.market.offerEdge(o, now);
          const pct = Math.round(edge * 100);
          const can = cap.marketLvl > 0 && Math.max(o.give.amt, o.want.amt) <= cap.merchantCap && v.resources[o.want.res] >= o.want.amt;
          return `<div class="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-stone-50 border border-stone-200">
            <div class="min-w-0"><div class="font-bold text-stone-800">${esc(o.who)}</div>
              <div class="text-stone-600">Dá <strong>${fmtNum(o.give.amt)} ${RES_NAMES[o.give.res]}</strong> por <strong>${fmtNum(o.want.amt)} ${RES_NAMES[o.want.res]}</strong>
              <span class="ml-1 px-1.5 py-0.5 rounded font-bold text-[10px] ${pct >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}">${pct >= 0 ? '+' : ''}${pct}% de valor</span></div></div>
            <button data-acceptoffer="${o.id}" ${can ? '' : 'disabled'} class="px-3 py-1.5 rounded-lg font-bold cursor-pointer ${can ? 'bg-cyan-700 hover:bg-cyan-600 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">Aceitar</button>
          </div>`;
        }).join('');
    return `<div class="p-4 rounded-xl bg-white border border-stone-200 space-y-2.5 text-xs">
      <div class="flex items-center justify-between"><h3 class="font-bold text-sm text-stone-800">Ofertas das Aldeias Vizinhas</h3><span class="px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-mono font-bold text-[11px]">Renova em ${fmtTime(rem)}</span></div>
      <p class="text-stone-500">Cada vizinha define seu próprio preço. O selo mostra se o negócio vale mais ou menos que o preço de mercado.</p>
      <div class="space-y-1.5">${rows}</div>
    </div>`;
  }

  function offerChanceText(ratio) {
    if (ratio <= 0.9) return ['Aceitação rápida (cerca de 2 a 6 min)', 'text-emerald-700'];
    if (ratio <= 1.0) return ['Boa chance (5 a 20 min)', 'text-emerald-700'];
    if (ratio <= 1.1) return ['Demorada (20 a 60 min)', 'text-amber-700'];
    if (ratio <= 1.25) return ['Incerta (1 h a 2,5 h, ou ninguém aceita)', 'text-amber-700'];
    return ['Improvável: você pede demais', 'text-red-700'];
  }

  function myOffersHtml(v, cap, now) {
    const give = { res: ui.offerGiveRes, amt: Math.max(0, Math.floor(Number(ui.offerGiveAmt) || 0)) };
    const want = { res: ui.offerWantRes, amt: Math.max(0, Math.floor(Number(ui.offerWantAmt) || 0)) };
    const fair = Math.round((give.amt * TI.market.priceIndex(give.res, now)) / TI.market.priceIndex(want.res, now));
    const ratio = TI.market.askRatio(give, want, now);
    const chance = offerChanceText(ratio);
    const free = Math.max(0, cap.merchantCap - merchantsBusy(state, v.id));
    const mine = ((state.market && state.market.offers) || []).filter((o) => o.villageId === v.id);
    const canPub = cap.marketLvl > 0 && give.res !== want.res && give.amt > 0 && want.amt > 0 && give.amt <= free && v.resources[give.res] >= give.amt && mine.length < 3;
    const opts = (sel) => TI.market.RES.map((r) => `<option value="${r}" ${sel === r ? 'selected' : ''}>${RES_NAMES[r]}</option>`).join('');
    const list = mine.length === 0 ? '<p class="text-stone-500">Nenhuma oferta publicada nesta aldeia.</p>' : mine.map((o) => {
      const left = Math.max(0, Math.ceil((o.expiresAt - now) / 1000));
      return `<div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-cyan-50/70 border border-cyan-200">
        <div class="min-w-0">Dou <strong>${fmtNum(o.give.amt)} ${RES_NAMES[o.give.res]}</strong> por <strong>${fmtNum(o.want.amt)} ${RES_NAMES[o.want.res]}</strong>
        <div class="text-[10px] text-stone-500">Expira em ${fmtTime(left)}${o.fillAt ? '' : ' • sem interessados'}</div></div>
        <button data-canceloffer="${o.id}" class="px-2.5 py-1 rounded-lg bg-stone-200 hover:bg-red-100 text-stone-800 font-bold cursor-pointer">Cancelar</button></div>`;
    }).join('');
    return `<div class="p-4 rounded-xl bg-white border border-stone-200 space-y-2.5 text-xs">
      <h3 class="font-bold text-sm text-stone-800">Minhas Ofertas (preço próprio)</h3>
      <p class="text-stone-500">Publique quanto entrega e quanto quer receber. Os recursos ficam reservados (e ocupam seus mercadores) até a oferta ser aceita, cancelada ou expirar em 3 h.</p>
      <div class="grid grid-cols-2 gap-2">
        <div class="space-y-1"><div class="font-bold">Eu dou</div><select data-offerinput="offerGiveRes" class="w-full px-2 py-1.5 rounded-lg border border-stone-300 font-bold">${opts(ui.offerGiveRes)}</select><input data-offerinput="offerGiveAmt" type="number" inputmode="numeric" min="0" max="${free}" value="${ui.offerGiveAmt}" class="w-full px-2 py-1.5 rounded-lg border border-stone-300 font-mono" /></div>
        <div class="space-y-1"><div class="font-bold">Eu quero</div><select data-offerinput="offerWantRes" class="w-full px-2 py-1.5 rounded-lg border border-stone-300 font-bold">${opts(ui.offerWantRes)}</select><input data-offerinput="offerWantAmt" type="number" inputmode="numeric" min="0" value="${ui.offerWantAmt}" class="w-full px-2 py-1.5 rounded-lg border border-stone-300 font-mono" /></div>
      </div>
      <div class="p-2 rounded-lg bg-stone-50 border border-stone-200 space-y-0.5">
        <div>Valor justo de mercado agora: <strong>${fmtNum(fair)} ${RES_NAMES[want.res]}</strong></div>
        <div class="${chance[1]} font-bold">${give.res === want.res ? 'Escolha recursos diferentes' : chance[0]}</div>
        <div class="text-[10px] text-stone-500">Capacidade livre dos mercadores: ${fmtNum(free)}${mine.length >= 3 ? ' • limite de 3 ofertas por aldeia' : ''}</div>
      </div>
      <button id="btnPublishOffer" ${canPub ? '' : 'disabled'} class="w-full py-2 rounded-xl font-bold cursor-pointer ${canPub ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">Publicar oferta</button>
      <div class="space-y-1.5">${list}</div>
    </div>`;
  }

  function renderTabContent(v, cap, prod, alBonus, now) {
    // ====================================================================
    // ABA MERCADO ENTRE ALDEIAS
    // ====================================================================
    if (ui.tab === 'market') {
      const otherVillages = state.villages.filter((vl) => vl.id !== v.id);
      const selectedDest = otherVillages.find((vl) => vl.id === ui.tradeTargetId) || otherVillages[0] || null;
      if (selectedDest && ui.tradeTargetId !== selectedDest.id) {
        ui.tradeTargetId = selectedDest.id;
      }

      const totalCargo =
        (Number(ui.tradeWood) || 0) +
        (Number(ui.tradeClay) || 0) +
        (Number(ui.tradeIron) || 0) +
        (Number(ui.tradeCrop) || 0);

      const hasMarket = cap.marketLvl > 0;
      const busyCap = merchantsBusy(state, v.id);
      const freeCap = Math.max(0, cap.merchantCap - busyCap);
      const canSendCargo =
        hasMarket &&
        selectedDest &&
        totalCargo > 0 &&
        totalCargo <= freeCap &&
        v.resources.wood >= (Number(ui.tradeWood) || 0) &&
        v.resources.clay >= (Number(ui.tradeClay) || 0) &&
        v.resources.iron >= (Number(ui.tradeIron) || 0) &&
        v.resources.crop >= (Number(ui.tradeCrop) || 0);

      const swapAmt = Math.max(4, Math.floor(Number(ui.swapAmount) || 200));
      const mBonus = TI.events.marketBonus(state.event, now);
      const swapReceived = TI.market.swapReceived(ui.swapFrom, ui.swapTo, swapAmt, now, mBonus);
      const canSwap =
        hasMarket &&
        ui.swapFrom !== ui.swapTo &&
        v.resources[ui.swapFrom] >= swapAmt &&
        swapAmt <= cap.merchantCap &&
        swapReceived > 0;

      return `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 bg-stone-50 rounded-2xl border border-stone-300 p-4 shadow-sm space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="flex items-center gap-2.5"><span class="relative w-12 h-12 shrink-0 rounded-lg overflow-hidden border border-stone-300" style="${ART_GROUND}">${buildingArtSvg('marketplace', Math.max(1, cap.marketLvl), now, null, 'absolute inset-0 w-full h-full')}</span><h2 class="font-bold text-base text-stone-800">Mercado &amp; Caravanas entre Aldeias</h2></div>
                <p class="text-xs text-stone-500">Mercado Nv.${cap.marketLvl} • Capacidade da Caravana: <strong>${fmtNum(cap.merchantCap)}</strong> recursos no total • Em trânsito: <strong>${fmtNum(busyCap)}</strong> • Disponível: <strong class="${freeCap > 0 ? 'text-emerald-700' : 'text-red-600'}">${fmtNum(freeCap)}</strong> (Bônus Aliança Vel.: +${alBonus.merchantPct}%)</p>
              </div>
            </div>

            ${
              !hasMarket
                ? `<div class="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
                    <div class="font-bold inline-flex items-center gap-1.5">${svgIcon('nav_market', 'w-4 h-4')}<span>Construa o Mercado no Centro da Aldeia</span></div>
                    <p>Vá na aba <strong>Aldeia</strong>, selecione um terreno vazio e construa o <strong>Mercado</strong> (requer Edifício Principal Nv.3, Armazém Nv.1 e Celeiro Nv.1).</p>
                  </div>`
                : otherVillages.length === 0
                ? `<div class="p-4 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs space-y-1">
                    <div class="font-bold inline-flex items-center gap-1.5">${svgIcon('settler', 'w-4 h-4')}<span>Você ainda possui apenas 1 aldeia</span></div>
                    <p>Treine 3 Colonizadores na Residência (Nv.5) e funde uma Colônia no Mapa para enviar caravanas de recursos entre suas aldeias! Enquanto isso, você pode usar a <strong>Troca de Mercadores (câmbio dinâmico)</strong> abaixo.</p>
                  </div>`
                : `<div class="p-4 rounded-xl bg-white border border-stone-200 space-y-3 text-xs">
                    <div>
                      <label class="font-bold text-stone-700 block mb-1">Aldeia de Destino</label>
                      <select id="tradeTargetSelect" class="w-full px-3 py-2 rounded-lg border border-stone-300 bg-stone-50 font-bold">
                        ${otherVillages
                          .map((ov) => {
                            const d = Math.hypot(ov.x - v.x, ov.y - v.y).toFixed(1);
                            return `<option value="${ov.id}" ${selectedDest && ov.id === selectedDest.id ? 'selected' : ''}>${ov.name} (${ov.x}|${ov.y}) — ${d} campos</option>`;
                          })
                          .join('')}
                      </select>
                    </div>

                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      ${[
                        { key: 'wood', stateKey: 'tradeWood', label: 'Madeira', icon: 'wood' },
                        { key: 'clay', stateKey: 'tradeClay', label: 'Barro', icon: 'clay' },
                        { key: 'iron', stateKey: 'tradeIron', label: 'Ferro', icon: 'iron' },
                        { key: 'crop', stateKey: 'tradeCrop', label: 'Cereal', icon: 'crop' },
                      ]
                        .map(
                          (item) => `
                          <div class="p-2 rounded-lg bg-stone-50 border border-stone-200 space-y-1">
                            <div class="flex items-center justify-between">
                              <span class="font-bold text-[11px] inline-flex items-center gap-1">${svgIcon(item.icon, 'w-3 h-3')}<span>${item.label}</span></span>
                              <button data-fillres="${item.stateKey}" class="btn-fill-res text-[10px] font-bold text-amber-700 hover:underline cursor-pointer">Máx</button>
                            </div>
                            <input data-tradeinput="${item.stateKey}" type="number" min="0" max="${freeCap}" value="${ui[item.stateKey]}" class="trade-input w-full px-2 py-1 rounded border border-stone-300 font-mono text-xs bg-white" />
                          </div>`
                        )
                        .join('')}
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span class="font-bold ${totalCargo > freeCap ? 'text-red-600' : 'text-stone-700'}">
                        Carga selecionada: ${fmtNum(totalCargo)} / ${fmtNum(freeCap)} disponíveis
                      </span>
                      <div class="flex gap-2">
                        <button id="btnClearTrade" class="px-3 py-2 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold cursor-pointer">Limpar</button>
                        <button id="btnSendCaravan" ${canSendCargo ? '' : 'disabled'} class="px-4 py-2 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer ${canSendCargo ? 'bg-cyan-700 hover:bg-cyan-600 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">
                          ${svgIcon('caravan', 'w-4 h-4')}
                          <span>Enviar Caravana</span>
                        </button>
                      </div>
                    </div>
                  </div>`
            }

            ${marketPricesHtml(now, mBonus)}

            <div class="p-4 rounded-xl bg-white border border-stone-200 space-y-2.5 text-xs">
              <div class="flex items-center justify-between">
                <h3 class="font-bold text-sm text-stone-800">Mercador Viajante (câmbio dinâmico)</h3>
                <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[11px]">Rende ${Math.round((swapReceived / Math.max(1, swapAmt)) * 100)}%</span>
              </div>
              <p class="text-stone-500">Troca imediata com os mercadores da estrada: taxa base de <strong>75%</strong> ajustada pelos preços atuais acima (limite por troca: ${fmtNum(cap.merchantCap)}).</p>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select id="swapFromSel" class="px-2.5 py-2 rounded-lg border border-stone-300 font-bold">
                  ${['wood', 'clay', 'iron', 'crop']
                    .map((rk) => `<option value="${rk}" ${ui.swapFrom === rk ? 'selected' : ''}>Entregar: ${FIELD_CONFIG[rk].label}</option>`)
                    .join('')}
                </select>
                <select id="swapToSel" class="px-2.5 py-2 rounded-lg border border-stone-300 font-bold">
                  ${['wood', 'clay', 'iron', 'crop']
                    .map((rk) => `<option value="${rk}" ${ui.swapTo === rk ? 'selected' : ''}>Receber: ${FIELD_CONFIG[rk].label}</option>`)
                    .join('')}
                </select>
                <input id="swapAmountInput" type="number" min="4" step="20" max="${Math.max(4, cap.merchantCap)}" value="${swapAmt}" class="px-2.5 py-2 rounded-lg border border-stone-300 font-mono font-bold" />
              </div>
              <button id="btnExecuteSwap" ${canSwap ? '' : 'disabled'} class="w-full py-2.5 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${canSwap ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">
                ${svgIcon('swap', 'w-4 h-4')}
                <span>Trocar ${fmtNum(swapAmt)} ${FIELD_CONFIG[ui.swapFrom].label} por ${fmtNum(swapReceived)} ${FIELD_CONFIG[ui.swapTo].label}</span>
              </button>
            </div>
            ${npcOffersHtml(v, cap, now, mBonus)}
            ${myOffersHtml(v, cap, now)}
          </div>

          <div class="lg:col-span-5 bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-2.5">
            <h3 class="font-bold text-sm text-stone-800">Caravanas em Trânsito (${(state.tradeCaravans || []).length})</h3>
            ${
              (state.tradeCaravans || []).length === 0
                ? `<p class="text-xs text-stone-500">Nenhuma caravana na estrada no momento.</p>`
                : state.tradeCaravans
                    .map((c) => {
                      const rem = Math.max(0, Math.ceil((c.arrivesAt - now) / 1000));
                      return `<div class="p-3 rounded-xl bg-cyan-50/70 border border-cyan-200 text-xs space-y-1">
                        <div class="flex justify-between font-bold text-cyan-950">
                          <span class="inline-flex items-center gap-1.5">${svgIcon('caravan', 'w-3.5 h-3.5')}<span>${c.fromName} → ${c.toName}</span></span>
                          <span class="font-mono">${fmtTime(rem)}</span>
                        </div>
                        <div class="text-stone-600">Carga: ${fmtNum(c.cargo.wood)} Mad • ${fmtNum(c.cargo.clay)} Bar • ${fmtNum(c.cargo.iron)} Fer • ${fmtNum(c.cargo.crop)} Cer</div>
                      </div>`;
                    })
                    .join('')
            }
          </div>
        </div>
      `;
    }

    // ====================================================================
    // ABA ALIANÇAS
    // ====================================================================
    if (ui.tab === 'alliance' && ui.allyTab === 'diplomacy') {
      return TI.xui.allyBar() + TI.xui.diploHtml(v, now);
    }
    if (ui.tab === 'alliance') {
      const hasEmbassy = cap.embassyLvl > 0;
      const al = state.alliance;
      const nextXp = al ? getAllianceNextXp(al.level) : 1500;
      const xpPct = al ? Math.min(100, Math.round((al.xp / Math.max(1, nextXp)) * 100)) : 0;
      const donAmt = Number(ui.donateAmount) || 500;
      const donCost = { wood: donAmt, clay: donAmt, iron: donAmt, crop: donAmt };
      const canDonate = al && canAfford(v.resources, donCost);
      const canRecruitNpc = al && al.members.length < ALLIANCE_NPCS.length && cap.embassyLvl >= al.members.length + 1;

      return `
        ${TI.xui.allyBar()}
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 bg-stone-50 rounded-2xl border border-stone-300 p-4 shadow-sm space-y-4">
            <div>
              <div class="flex items-center gap-2.5"><span class="relative w-12 h-12 shrink-0 rounded-lg overflow-hidden border border-stone-300" style="${ART_GROUND}">${buildingArtSvg('embassy', Math.max(1, cap.embassyLvl), now, null, 'absolute inset-0 w-full h-full')}</span><h2 class="font-bold text-base text-stone-800">Diplomacia &amp; Aliança</h2></div>
              <p class="text-xs text-stone-500">Embaixada Nv.${cap.embassyLvl} • Bônus globais aplicados a todas as suas aldeias.${cap.embassyLvl > 5 ? ` Reforço da Embaixada: <strong class="text-emerald-700">+${(Math.min(5, cap.embassyLvl - 5)) * 5}%</strong> nos bônus da Aliança.` : cap.embassyLvl > 0 ? ' Nv.6+ reforça os bônus da Aliança em +5% por nível.' : ''}</p>
            </div>

            ${
              !hasEmbassy && !al
                ? `<div class="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
                    <div class="font-bold inline-flex items-center gap-1.5">${svgIcon('nav_alliance', 'w-4 h-4')}<span>Construa a Embaixada para Fundar uma Aliança</span></div>
                    <p>Vá na aba <strong>Aldeia</strong> e construa a <strong>Embaixada</strong> (requer Edifício Principal Nv.2).</p>
                  </div>`
                : !al
                ? `<div class="p-4 rounded-xl bg-white border border-stone-200 space-y-3 text-xs">
                    <div class="font-bold text-sm text-stone-900">Fundar Nova Aliança</div>
                    <p class="text-stone-600">Escolha o nome e a sigla (Tag de até 4 letras) da sua Aliança para desbloquear bônus permanentes de produção, ataque e comércio.</p>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input id="allianceNameIn" type="text" maxlength="24" placeholder="Nome da Aliança" value="${esc(ui.allianceNameDraft)}" class="sm:col-span-2 px-3 py-2 rounded-lg border border-stone-300 font-semibold" />
                      <input id="allianceTagIn" type="text" maxlength="4" placeholder="TAG (ex: SPQR)" value="${esc(ui.allianceTagDraft)}" class="px-3 py-2 rounded-lg border border-stone-300 font-mono font-bold uppercase" />
                    </div>
                    <button id="btnCreateAlliance" class="w-full py-2.5 rounded-xl bg-sky-700 hover:bg-sky-600 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">${svgIcon('nav_alliance', 'w-4 h-4')}<span>Fundar Aliança</span></button>
                  </div>`
                : `<div class="p-4 rounded-xl bg-gradient-to-br from-sky-900 to-indigo-950 text-white space-y-3">
                    <div class="flex items-center justify-between">
                      <div>
                        <span class="text-xs font-mono text-sky-300">[${esc(al.tag)}]</span>
                        <h3 class="text-lg font-black">${esc(al.name)}</h3>
                      </div>
                      <span class="px-3 py-1 rounded-full bg-amber-400 text-stone-950 font-black text-xs">Nível ${al.level}</span>
                    </div>
                    <div class="space-y-1 text-xs">
                      <div class="flex justify-between text-sky-200">
                        <span>Experiência da Aliança</span>
                        <span class="font-mono font-bold">${fmtNum(al.xp)} / ${fmtNum(nextXp)} XP</span>
                      </div>
                      <div class="w-full h-2 bg-sky-950 rounded-full overflow-hidden">
                        <div class="h-full bg-amber-400" style="width:${xpPct}%"></div>
                      </div>
                    </div>
                    <div class="grid grid-cols-3 gap-2 text-center text-xs pt-1">
                      <div class="p-2 rounded-lg bg-white/10">
                        <div class="text-sky-200 text-[10px]">Produção</div>
                        <strong class="text-emerald-300">+${alBonus.prodPct}%</strong>
                      </div>
                      <div class="p-2 rounded-lg bg-white/10">
                        <div class="text-sky-200 text-[10px]">Ataque Tropas</div>
                        <strong class="text-amber-300">+${alBonus.atkPct}%</strong>
                      </div>
                      <div class="p-2 rounded-lg bg-white/10">
                        <div class="text-sky-200 text-[10px]">Vel. Mercadores</div>
                        <strong class="text-cyan-300">+${alBonus.merchantPct}%</strong>
                      </div>
                    </div>
                  </div>

                  <div class="p-4 rounded-xl bg-white border border-stone-200 space-y-3 text-xs">
                    <div class="font-bold text-sm text-stone-800">Tesouro da Aliança (Doar Recursos para Evoluir)</div>
                    <div class="flex flex-wrap gap-2">
                      ${[250, 500, 1500, 5000]
                        .map(
                          (amt) => `<button data-donamt="${amt}" class="btn-don-preset px-3 py-1.5 rounded-lg border font-bold cursor-pointer ${donAmt === amt ? 'bg-sky-700 text-white border-sky-600' : 'bg-stone-100 text-stone-700 border-stone-300'}">${fmtNum(amt)} de cada</button>`
                        )
                        .join('')}
                    </div>
                    <button id="btnDonateAlliance" ${canDonate ? '' : 'disabled'} class="w-full py-2.5 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${canDonate ? 'bg-emerald-700 hover:bg-emerald-600 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">
                      ${svgIcon('nav_center', 'w-4 h-4')}
                      <span>Doar ${fmtNum(donAmt)} Mad, Bar, Fer e Cer (+${fmtNum(donAmt * 4)} XP)</span>
                    </button>
                  </div>`
            }
          </div>

          <div class="lg:col-span-5 bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-3 text-xs">
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-sm text-stone-800">Membros &amp; Comandantes Aliados</h3>
              ${
                al && al.members.length < ALLIANCE_NPCS.length
                  ? `<button id="btnRecruitMember" ${canRecruitNpc ? '' : 'disabled'} class="px-2.5 py-1.5 rounded-lg font-bold cursor-pointer ${canRecruitNpc ? 'bg-sky-700 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">
                      ${canRecruitNpc ? '+ Recrutar Aliado' : `Req. Embaixada Nv.${al.members.length + 1}`}
                    </button>`
                  : ''
              }
            </div>
            ${
              !al
                ? `<p class="text-stone-500">Funde sua Aliança para convidar comandantes aliados e somar pontos de poder.</p>`
                : `<div class="space-y-2">
                    <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 flex justify-between items-center">
                      <div><strong>Você (Fundador)</strong> <span class="text-stone-500">• ${state.villages.length} aldeia(s)</span></div>
                      <span class="font-bold text-amber-800">Líder</span>
                    </div>
                    ${al.members
                      .map(
                        (m) => `<div class="p-2.5 rounded-lg bg-stone-50 border border-stone-200 flex justify-between items-center">
                          <div><strong>${m.name}</strong> <span class="text-stone-500">• ${m.role}</span></div>
                          <span class="font-mono font-bold text-sky-800">Poder ${m.power}</span>
                        </div>`
                      )
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      `;
    }

    // ====================================================================
    // ABA MAPA
    // ====================================================================
    if (ui.tab === 'map') {
      const cx = ui.mapCenter.x;
      const cy = ui.mapCenter.y;
      const radarLeft = ((cx - MAP_MIN) / (MAP_MAX - MAP_MIN)) * 100;
      const radarTop = ((MAP_MAX - cy) / (MAP_MAX - MAP_MIN)) * 100;

      return `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 bg-stone-50 rounded-2xl border border-stone-300 p-4 shadow-sm space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="font-bold text-stone-800 text-base">Mapa 151×151 (<span id="mapCoords">${Math.round(cx)} | ${Math.round(cy)}</span>)</h2>
                <p class="text-xs text-stone-500">Sua aldeia em (${v.x}|${v.y}) • arraste para mover, roda ou pinça para zoom</p>
              </div>
              <div class="flex items-center gap-1">
                <button id="mapZoomOut" aria-label="Diminuir zoom" class="w-8 h-8 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-base font-black cursor-pointer">−</button><button id="mapZoomIn" aria-label="Aumentar zoom" class="w-8 h-8 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-base font-black cursor-pointer">+</button><button id="mapHome" class="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">${svgIcon('locate', 'w-3.5 h-3.5')}<span>Minha Aldeia</span></button>
              </div>
            </div>

            <div class="space-y-2">
              <div id="mapCanvasHost" class="relative w-full rounded-xl overflow-hidden border border-stone-400 bg-stone-900 shadow-inner" style="height:clamp(320px,62vh,580px)"></div>
              <div id="mapInfo" class="text-xs text-stone-600 min-h-[2.4em] leading-snug" aria-live="polite"></div>
            </div>
          </div>

          <div class="lg:col-span-5 space-y-4">
            ${radarCardHtml(v, now, radarLeft, radarTop)}

            ${TI.xui.oasisPanelHtml()}
            <div class="bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-2 text-xs">
              <h3 class="font-bold text-sm text-stone-800">Legenda</h3>
              <div class="grid grid-cols-2 gap-2">
                <div class="p-2 rounded-lg bg-amber-50 border border-amber-200 inline-flex items-center gap-1.5">${svgIcon('map_village', 'w-4 h-4 text-amber-800')}<span>Suas Aldeias (${state.villages.length})</span></div>
                <div class="p-2 rounded-lg bg-red-50 border border-red-200 inline-flex items-center gap-1.5">${svgIcon('map_barbarian', 'w-4 h-4 text-red-800')}<span>Bárbaros (IA)</span></div>
                <div class="p-2 rounded-lg bg-teal-50 border border-teal-200 inline-flex items-center gap-1.5">${svgIcon('map_oasis', 'w-4 h-4 text-teal-800')}<span>Oásis (+25%/+50%)</span></div>
                <div class="p-2 rounded-lg bg-lime-50 border border-lime-300 inline-flex items-center gap-1.5">${svgIcon('crop', 'w-4 h-4 text-amber-700')}<span>Vales / 9-15 Cereais</span></div>
              </div>
              <div class="grid grid-cols-2 gap-1.5 pt-1 text-[11px] text-stone-700">
                ${Object.values(BIOMES)
                  .map((b) => `<div class="inline-flex items-center gap-1.5"><span class="inline-block w-3 h-3 rounded-sm border border-black/20" style="background:${b.mini}"></span><span><strong>${b.label}</strong> ${Object.keys(b.prod).map((k) => `${b.prod[k] > 0 ? '+' : '−'}${Math.abs(b.prod[k])}% ${RES_PT[k].slice(0, 3)}`).join(' ')}</span></div>`)
                  .join('')}
              </div>
              <div class="space-y-1 pt-1 text-[11px] text-stone-600">
                <div class="flex items-center gap-2"><span class="inline-block w-6 border-t-2 border-dashed border-red-400"></span>Saque (ida e volta)</div>
                <div class="flex items-center gap-2"><span class="inline-block w-6 border-t-2 border-dashed border-teal-400"></span>Conquista de oásis</div>
                <div class="flex items-center gap-2"><span class="inline-block w-6 border-t-2 border-dashed border-amber-400"></span>Colonização</div>
                <div class="flex items-center gap-2"><span class="inline-block w-6 border-t-2 border-dashed border-violet-400"></span>Espionagem</div>
                <div class="flex items-center gap-2"><span class="inline-block w-6 border-t-2 border-dashed border-sky-400"></span>Reforços</div>
                <div class="flex items-center gap-2"><span class="inline-block w-6 border-t-2 border-dotted border-yellow-500"></span>Caravana do mercado</div>
                <div class="flex items-center gap-2"><span class="inline-block w-3 h-3 rounded-full border-2 border-red-500"></span>Aldeia sob ataque</div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // ====================================================================
    // ABA QUARTEL & TROPAS (COM ÍCONES SVG, TEMPORIZADOR E LOTE)
    // ====================================================================
    if (ui.tab === 'barracks' && ui.milTab && ui.milTab !== 'troops') {
      return TI.xui.milPanel(v, now);
    }
    if (ui.tab === 'barracks') {
      const resLvl = cap.resLvl;
      const barLvl = cap.barracksLvl;
      const barSpeedMult = Math.max(0.4, 1 - Math.max(0, barLvl - 1) * 0.03);

      return `
        ${TI.xui.milBar()}
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 bg-stone-50 rounded-2xl border border-stone-300 p-4 shadow-sm space-y-3.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="flex items-center gap-2.5"><span class="relative w-12 h-12 shrink-0 rounded-lg overflow-hidden border border-stone-300" style="${ART_GROUND}">${buildingArtSvg('barracks', Math.max(1, barLvl), now, null, 'absolute inset-0 w-full h-full')}</span><span class="relative w-12 h-12 shrink-0 rounded-lg overflow-hidden border border-stone-300" style="${ART_GROUND}">${buildingArtSvg('residence', Math.max(1, resLvl), now, null, 'absolute inset-0 w-full h-full')}</span><h2 class="font-bold text-base text-stone-800">Quartel &amp; Colonização</h2></div>
                <p class="text-xs text-stone-500">Quartel Nv.${barLvl} • Residência Nv.${resLvl} • Bônus Ataque Aliança: <strong class="text-sky-700">+${alBonus.atkPct}%</strong> • Consumo: <strong class="text-red-700">-${prod.upkeep}/h</strong></p>
              </div>
            </div>

            <!-- Guarnição atual com ícones SVG -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              ${UNIT_ORDER.map((u) => {
                const uc = UNIT_CONFIG[u];
                return `
                  <div class="p-2.5 rounded-xl bg-white border border-stone-200 flex items-center gap-2.5">
                    <div class="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${uc.badgeBg}">
                      ${svgIcon(uc.iconName, 'w-5 h-5')}
                    </div>
                    <div class="min-w-0">
                      <div class="text-[11px] text-stone-500 truncate">${uc.name}</div>
                      <div class="text-base font-black text-stone-900 leading-tight">${fmtNum(v.troops[u] || 0)}</div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>

            <!-- Lista de recrutamento com ícones SVG e seletor de quantidade -->
            <div class="space-y-3">
              ${UNIT_ORDER.map((u) => {
                const c = UNIT_CONFIG[u];
                const unlocked =
                  c.reqBuilding === 'residence' ? resLvl >= c.reqLvl : barLvl >= c.reqLvl;
                const maxAfford = unlocked ? getMaxAffordableUnits(v.resources, c.cost) : 0;
                const qty = Math.max(1, Math.min(999, Math.floor(Number(ui.trainQty[u]) || 1)));
                const totalCost = multiplyCost(c.cost, qty);
                const unitSec = Math.max(1, Math.round(c.trainSec * (c.reqBuilding === 'residence' ? Math.max(0.5, 1 - Math.max(0, resLvl - 5) * 0.1) : barSpeedMult)));
                const totalSec = unitSec * qty;
                const ok = unlocked && canAfford(v.resources, totalCost);
                const reqText =
                  c.reqBuilding === 'residence'
                    ? `Req. Residência Nv.${c.reqLvl}`
                    : `Req. Quartel Nv.${c.reqLvl}`;

                return `
                  <div class="p-3.5 rounded-xl bg-white border border-stone-200 space-y-2.5 shadow-xs">
                    <div class="flex items-start justify-between gap-3">
                      <div class="flex items-start gap-3 min-w-0">
                        <div class="w-12 h-12 rounded-xl border-2 flex items-center justify-center shrink-0 shadow-xs ${c.badgeBg}">
                          ${svgIcon(c.iconName, 'w-6 h-6')}
                        </div>
                        <div class="min-w-0">
                          <div class="font-bold text-sm text-stone-900 flex flex-wrap items-center gap-1.5">
                            <span>${c.name}</span>
                            <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600">${c.role}</span>
                          </div>
                          <div class="text-[11px] text-stone-500 mt-0.5">
                            Atq: <strong>${c.atk}</strong> • Def: <strong>${c.def}</strong> • Vel: <strong>${c.speed}</strong> c/h • Carga: <strong>${c.carry}</strong> • ${fmtTime(unitSec)}/unid.
                          </div>
                          <div class="text-[11px] font-semibold text-stone-700 mt-1">
                            Custo (${qty}x): <span class="text-emerald-800">${fmtNum(totalCost.wood)} Mad</span> • <span class="text-orange-800">${fmtNum(totalCost.clay)} Bar</span> • <span class="text-slate-800">${fmtNum(totalCost.iron)} Fer</span> • <span class="text-amber-800">${fmtNum(totalCost.crop)} Cer</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    ${
                      unlocked
                        ? `<div class="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                            <div class="flex items-center gap-1.5">
                              <span class="text-[11px] font-bold text-stone-500">Qtd:</span>
                              <input data-qtyinput="${u}" type="number" min="1" max="999" value="${qty}" class="unit-qty-input w-16 px-2 py-1 rounded-lg border border-stone-300 font-mono font-bold text-xs text-center bg-stone-50" />
                              <button data-setqty="${u}:1" class="btn-set-qty px-2 py-1 rounded-md bg-stone-100 hover:bg-stone-200 border border-stone-300 text-[11px] font-bold cursor-pointer">1</button>
                              <button data-setqty="${u}:5" class="btn-set-qty px-2 py-1 rounded-md bg-stone-100 hover:bg-stone-200 border border-stone-300 text-[11px] font-bold cursor-pointer">+5</button>
                              <button data-setqty="${u}:10" class="btn-set-qty px-2 py-1 rounded-md bg-stone-100 hover:bg-stone-200 border border-stone-300 text-[11px] font-bold cursor-pointer">+10</button>
                              <button data-setqty="${u}:max" ${maxAfford > 0 ? '' : 'disabled'} class="btn-set-qty px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${maxAfford > 0 ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900' : 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed'}">
                                Máx (${maxAfford})
                              </button>
                            </div>

                            <button data-train="${u}" ${ok ? '' : 'disabled'} class="btn-train px-4 py-2 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${ok ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-xs' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">
                              ${svgIcon(c.iconName, 'w-4 h-4')}
                              <span>Treinar ${qty}x (${fmtTime(totalSec)})</span>
                            </button>
                          </div>`
                        : `<div class="pt-1.5 border-t border-stone-100 flex justify-end">
                            <span class="px-3 py-1.5 rounded-lg bg-stone-200 text-stone-500 text-xs font-bold">${reqText}</span>
                          </div>`
                    }
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Coluna lateral: Fila de Treinamento com Temporizadores + Marchas -->
          <div class="lg:col-span-5 space-y-4">
            <div class="bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-3">
              <div class="flex items-center justify-between">
                <h3 class="font-bold text-sm text-stone-800">Fila de Treinamento (${v.training.length})</h3>
                <span class="text-[11px] text-stone-500">Tempo real</span>
              </div>

              ${
                v.training.length === 0
                  ? `<p class="text-xs text-stone-500">Nenhum recruta em treinamento no momento. Selecione a quantidade ao lado para iniciar.</p>`
                  : v.training
                      .map((item) => {
                        const uc = UNIT_CONFIG[item.unitType];
                        const perMs = Math.max(250, item.perUnitMs);
                        const totalUnits = item.count;
                        const doneUnits = Math.min(totalUnits, item.completedCount);
                        const remainingUnits = Math.max(0, totalUnits - doneUnits);
                        const nextBirthAt = item.startedAt + (doneUnits + 1) * perMs;
                        const finishAllAt = item.startedAt + totalUnits * perMs;
                        const nextRemSec = Math.max(0, Math.ceil((nextBirthAt - now) / 1000));
                        const allRemSec = Math.max(0, Math.ceil((finishAllAt - now) / 1000));
                        const unitElapsedMs = Math.max(0, Math.min(perMs, now - (item.startedAt + doneUnits * perMs)));
                        const unitPct = Math.min(100, Math.round((unitElapsedMs / perMs) * 100));

                        return `
                          <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2 text-xs">
                            <div class="flex items-center justify-between gap-2">
                              <div class="flex items-center gap-2 min-w-0">
                                <span class="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${uc.badgeBg}">${svgIcon(uc.iconName, 'w-4 h-4')}</span>
                                <div class="min-w-0">
                                  <div class="font-bold text-stone-900 truncate">${remainingUnits}x ${uc.name}</div>
                                  <div class="text-[11px] text-stone-500">Concluídos: ${doneUnits}/${totalUnits}</div>
                                </div>
                              </div>
                              <div class="text-right shrink-0">
                                <div class="text-[10px] uppercase font-bold text-amber-800">Próximo nasce em</div>
                                <div class="font-mono font-black text-sm text-stone-900">${fmtTime(nextRemSec)}</div>
                              </div>
                            </div>

                            <div class="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
                              <div class="h-full bg-amber-500 transition-all duration-300" style="width:${unitPct}%"></div>
                            </div>

                            <div class="flex items-center justify-between text-[11px] text-stone-600">
                              <span>Progresso do recruta atual: <strong>${unitPct}%</strong></span>
                              <span>Lote total: <strong class="font-mono">${fmtTime(allRemSec)}</strong></span>
                            </div>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>

            <div class="bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-2.5">
              <h3 class="font-bold text-sm text-stone-800">Movimentos de Tropas (${state.marches.length})</h3>
              ${
                state.marches.length === 0
                  ? `<p class="text-xs text-stone-500">Nenhuma marcha ativa. Vá ao Mapa para atacar ou fundar aldeias.</p>`
                  : state.marches
                      .map((m) => `<div class="p-2.5 rounded-lg bg-stone-50 border border-stone-200 text-xs flex justify-between"><div><strong>${m.targetName}</strong> <span class="text-stone-500">(${m.status === 'returning' ? 'Retornando' : 'Indo'})</span></div><span class="font-mono font-bold">${fmtTime(Math.max(0, Math.ceil((m.arrivesAt - now) / 1000)))}</span></div>`)
                      .join('')
              }
            </div>
          </div>
        </div>
      `;
    }

    // ====================================================================
    // ABA RELATÓRIOS
    // ====================================================================
    if (ui.tab === 'progress') {
      return progressTabHtml(v, cap, now);
    }

    if (ui.tab === 'reports') {
      const newIds = new Set(state.reports.filter((r) => !r.read).map((r) => r.id));
      state.reports.forEach((r) => { r.read = true; });
      return `
        <div class="bg-white rounded-2xl border border-stone-300 p-4 shadow-sm space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-bold text-base text-stone-800">Relatórios de Batalha, Comércio e Colonização</h2>
            ${state.reports.length > 0 ? `<button id="btnClearAllReports" class="px-3 py-1.5 rounded-lg bg-stone-200 hover:bg-red-100 text-stone-800 hover:text-red-800 text-xs font-bold cursor-pointer">Apagar todos</button>` : ''}
          </div>
          <p class="text-[11px] text-stone-500">Relatórios lidos somem sozinhos após 24 h (não lidos, após 7 dias). Mantemos os 30 mais recentes.</p>
          ${
            state.reports.length === 0
              ? `<p class="text-xs text-stone-500">Nenhum relatório ainda.</p>`
              : state.reports
                  .map(
                    (r) => `<div class="p-3 rounded-xl border ${r.outcome === 'victory' ? 'bg-emerald-50/70 border-emerald-200' : 'bg-red-50/70 border-red-200'} space-y-1">
                      <div class="flex items-center justify-between gap-2 text-xs"><strong>${newIds.has(r.id) ? '<span class="px-1.5 py-0.5 mr-1 rounded bg-amber-500 text-white text-[9px] font-extrabold">NOVO</span>' : ''}${r.title}</strong><span class="flex items-center gap-2"><span class="font-bold uppercase">${r.outcome === 'victory' ? 'Concluído' : 'Derrota'}</span><button data-delreport="${r.id}" aria-label="Apagar relatório" class="w-6 h-6 rounded bg-white/70 hover:bg-red-200 text-stone-600 font-bold cursor-pointer">✕</button></span></div>
                      <p class="text-xs text-stone-700">${r.info}</p>
                    </div>`
                  )
                  .join('')
          }
        </div>
      `;
    }

    // ====================================================================
    // ABA CENTRO DA ALDEIA (24 TERRENOS)
    // ====================================================================
    if (ui.tab === 'center') {
      const slot = effectiveSlot(v, v.slots.find((s) => s.id === ui.selectedSlotId && s.id !== WALL_SLOT_ID) || v.slots[0]);
      const isOccupied = slot.buildingType !== null;

      return `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 bg-stone-50 rounded-2xl border border-stone-300 p-4 shadow-sm">
            <h2 class="font-bold text-base text-stone-800">Centro da Aldeia (24 Terrenos)</h2>
            <p class="text-[11px] text-stone-500 mb-3">A Muralha agora contorna os campos de recursos (aba Campos).</p>
            <div class="relative mx-auto w-full" style="max-width:680px">
              <div class="relative z-10 grid grid-cols-4 sm:grid-cols-6 gap-2 rounded-lg p-2" style="background:linear-gradient(180deg,#ecfccb55,#fef3c755)">
              ${v.slots
                .filter((s) => s.id !== WALL_SLOT_ID)
                .map((s) => {
                  const sel = s.id === slot.id;
                  const es = effectiveSlot(v, s);
                  if (!es.buildingType) {
                    return `<button data-slot="${s.id}" class="slot-btn relative aspect-square rounded-xl overflow-hidden border-2 cursor-pointer ${sel ? 'ring-4 ring-amber-400 border-amber-500' : 'border-stone-300'}" style="background:linear-gradient(180deg,#eef3e0,#d5dfb8)">${emptyPlotSvg('absolute left-0 top-0 w-full h-[84%]')}<span class="absolute bottom-0 inset-x-0 text-center text-[9px] font-bold bg-black/45 text-white py-0.5">Vazio #${s.id}</span></button>`;
                  }
                  const c = BUILDING_CONFIG[es.buildingType];
                  const cons = es.level > s.level ? (s.level === 0 ? 'new' : 'up') : null;
                  return `<button data-slot="${s.id}" class="slot-btn relative aspect-square rounded-xl overflow-hidden border-2 cursor-pointer ${sel ? 'ring-4 ring-amber-400 border-amber-500' : 'border-stone-400'}" style="${ART_GROUND}">${buildingArtSvg(es.buildingType, s.level, now, cons, 'absolute left-0 top-0 w-full h-[84%]')}<span class="absolute top-0.5 right-0.5 text-[9px] font-extrabold bg-black/65 text-white px-1 rounded">Nv.${s.level}${es.level > s.level ? '→' + es.level : ''}</span><span class="absolute bottom-0 inset-x-0 text-center text-[9px] font-bold bg-black/55 text-white py-0.5 px-0.5 truncate">${c.name}</span></button>`;
                })
                .join('')}
              </div>
            </div>
          </div>
          <div class="lg:col-span-5 bg-white rounded-2xl border border-stone-300 p-4 shadow-sm space-y-3">
            ${
              isOccupied
                ? (() => {
                    const c = BUILDING_CONFIG[slot.buildingType];
                    const nextLvl = Math.min(MAX_BUILDING_LEVEL, slot.level + 1);
                    const cost = bldCost(slot.buildingType, nextLvl);
                    const sec = bldSec(slot.buildingType, nextLvl, cap.speedMult);
                    const ok = slot.level < MAX_BUILDING_LEVEL && canAfford(v.resources, cost) && v.queue.length < queueLimit(v) && (slot.buildingType !== 'city_wall' || slot.level > 0 || checkReqs('city_wall', v).unlocked);
                    return `
                      <div class="relative h-40 rounded-xl overflow-hidden border border-stone-300" style="${ART_GROUND}">${buildingArtSvg(slot.buildingType, slot.builtLevel, now, slot.level > slot.builtLevel ? (slot.builtLevel === 0 ? 'new' : 'up') : null, 'absolute inset-0 w-full h-full')}</div>
                      <h3 class="font-bold text-lg text-stone-900">${c.name} (Nv.${slot.builtLevel}${slot.level > slot.builtLevel ? ` → ${slot.level} na fila` : ''})</h3>
                      <p class="text-xs text-stone-600">${c.desc}</p>
                      ${
                        slot.buildingType === 'city_wall'
                          ? (() => {
                              const cur = getWallEffects(slot.builtLevel);
                              const nx = getWallEffects(Math.min(MAX_BUILDING_LEVEL, slot.builtLevel + 1));
                              return `<div class="text-xs bg-stone-100 p-3 rounded-xl border border-stone-300 space-y-1">
                                <div>Agora (Nv.${cur.lvl}): <strong>+${cur.pct}% defesa • +${cur.flat} base • -${cur.loot}% perdas</strong></div>
                                ${cur.lvl >= 10 ? '<div class="text-emerald-700 font-bold">Nível máximo atingido</div>' : `<div>Próximo (Nv.${nx.lvl}): <strong class="text-emerald-700">+${nx.pct}% defesa • +${nx.flat} base • -${nx.loot}% perdas</strong></div>`}
                                <div>Defesa total da aldeia: <strong>${getVillageDefense(v).power}</strong>${biomeDefNote(v)}</div>
                                ${
                                  slot.level === 0
                                    ? checkReqs('city_wall', v)
                                        .reqStatus.map((rq) => `<div class="font-semibold inline-flex items-center gap-1 mr-2 ${rq.ok ? 'text-emerald-700' : 'text-red-700'}">${svgIcon(rq.ok ? 'check' : 'cross', 'w-3 h-3')}<span>${rq.label}</span></div>`)
                                        .join('')
                                    : ''
                                }
                              </div>`;
                            })()
                          : ''
                      }
                      <div class="text-xs bg-stone-50 p-3 rounded-xl border border-stone-200 space-y-1">
                        <div>Custo Nv.${nextLvl}: <strong>${cost.wood} Mad • ${cost.clay} Bar • ${cost.iron} Fer • ${cost.crop} Cer</strong></div>
                        <div>Tempo: <strong>${fmtTime(sec)}</strong></div>
                      </div>
                      <button id="btnUpgradeBld" ${ok ? '' : 'disabled'} class="w-full py-2.5 rounded-xl font-bold text-xs cursor-pointer ${ok ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">${slot.buildingType === 'city_wall' && slot.level === 0 ? 'Construir Muralha' : `Evoluir para Nível ${nextLvl}`}</button>
                    `;
                  })()
                : `<h3 class="font-bold text-base text-stone-900 mb-2">Construir no Terreno #${slot.id}</h3>
                   <div id="buildingCatalogList" class="space-y-2 max-h-[60vh] overflow-y-auto">
                     ${BUILDING_ORDER.map((bt) => {
                       const c = BUILDING_CONFIG[bt];
                       const av = checkReqs(bt, v);
                       const cost = bldCost(bt, 1);
                       const ok = av.canBuild && canAfford(v.resources, cost) && v.queue.length < queueLimit(v);
                       return `<div class="p-3 rounded-xl border border-stone-200 bg-stone-50 space-y-1.5">
                         <div class="flex items-center gap-2.5"><span class="relative w-14 h-14 shrink-0 rounded-lg overflow-hidden border border-stone-300" style="${ART_GROUND}">${buildingArtSvg(bt, 3, now, null, 'absolute inset-0 w-full h-full')}</span><div class="min-w-0"><strong class="text-xs text-stone-900 block">${c.name}</strong><span class="text-[11px] text-amber-800 font-semibold">${c.tagline}</span></div></div>
                         <div class="text-[11px] text-stone-600">${cost.wood} Mad • ${cost.clay} Bar • ${cost.iron} Fer • ${cost.crop} Cer</div>
                         ${av.reqStatus.map((rq) => `<div class="text-[11px] font-semibold inline-flex items-center gap-1 mr-2 ${rq.ok ? 'text-emerald-700' : 'text-red-700'}">${svgIcon(rq.ok ? 'check' : 'cross', 'w-3 h-3')}<span>${rq.label}</span></div>`).join('')}
                         <button data-build="${bt}" ${ok ? '' : 'disabled'} class="btn-build w-full py-1.5 rounded-lg text-xs font-bold cursor-pointer ${ok ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">${av.canBuild ? 'Construir' : av.reason}</button>
                       </div>`;
                     }).join('')}
                   </div>`
            }
          </div>
        </div>
      `;
    }

    // ====================================================================
    // ABA CAMPOS DE RECURSOS (PADRÃO)
    // ====================================================================
    const f = v.fields.find((x) => x.id === ui.selectedFieldId) || v.fields[0];
    const wallEsF = effectiveSlot(v, v.slots.find((s) => s.id === WALL_SLOT_ID));
    const wallBuiltF = wallEsF.builtLevel;
    const wallQueuedF = wallEsF.level > wallEsF.builtLevel;
    const fCfg = FIELD_CONFIG[f.type];
    const effLvl = effectiveFieldLevel(v, f);
    const nextLvl = Math.min(MAX_FIELD_LEVEL, effLvl + 1);
    const cost = fieldCost(f.type, nextLvl);
    const sec = fieldSec(f.type, nextLvl, cap.speedMult);
    const canUp = effLvl < MAX_FIELD_LEVEL && canAfford(v.resources, cost) && v.queue.length < queueLimit(v);

    return `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div class="lg:col-span-7 space-y-4">
          ${summaryHtml(v, cap, prod, now)}
          <div class="bg-stone-50 rounded-2xl border border-stone-300 p-4 shadow-sm">
            <div class="flex items-center justify-between mb-2">
              <h2 class="font-bold text-base text-stone-800">Campos de Recursos (${esc(v.name)})</h2>
              <span class="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">Máx Nv.10</span>
            </div>
            ${biomeChipHtml(v)}
            <div class="relative w-full max-w-md mx-auto my-2">
              ${renderFieldsScene(v, now, f, !!ui.wallSelected)}
            </div>
            <p class="text-center text-[11px] font-semibold text-stone-600">${wallBuiltF === 0 ? (wallQueuedF ? 'Muralha em obras…' : 'Muralha: sem proteção — toque no anel para construir') : `Muralha Nv.${wallBuiltF}${wallQueuedF ? ' → ' + wallEsF.level : ''} • +${getWallEffects(wallBuiltF).pct}% defesa`}</p>
            <p class="text-center text-[10px] text-stone-400">Toque num campo para evoluí-lo ou no anel externo para a Muralha.</p>
          </div>

          <div class="bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-2">
            <h3 class="font-bold text-sm text-stone-800">Fila de Construção (${v.queue.length}/${queueLimit(v)})</h3>
            ${
              v.queue.length === 0
                ? `<p class="text-xs text-stone-500">Nenhuma obra em andamento.</p>`
                : v.queue
                    .map((q) => {
                      const rem = Math.max(0, Math.ceil((q.endsAt - now) / 1000));
                      const tot = Math.max(1, (q.endsAt - q.startedAt) / 1000);
                      const pct = Math.min(100, Math.max(0, ((tot - rem) / tot) * 100));
                      const lbl = q.kind === 'field' ? `${FIELD_CONFIG[v.fields.find((x) => x.id === q.targetId).type].fieldName} #${q.targetId}` : BUILDING_CONFIG[q.bType].name;
                      return `<div class="p-2.5 rounded-lg bg-stone-50 border border-stone-200 space-y-1.5"><div class="flex justify-between text-xs"><strong>${lbl} → Nv.${q.targetLevel}</strong><span class="font-mono font-bold">${fmtTime(rem)}</span></div><div class="w-full h-2 bg-stone-200 rounded-full overflow-hidden"><div class="h-full bg-amber-500" style="width:${pct}%"></div></div></div>`;
                    })
                    .join('')
            }
          </div>
        </div>

        ${ui.wallSelected ? wallPanelHtml(v, cap) : `<div class="lg:col-span-5 bg-white rounded-2xl border border-stone-300 overflow-hidden shadow-sm">
          <div class="p-4 bg-gradient-to-r ${fCfg.tile} text-white flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <div class="w-10 h-10 rounded-xl bg-black/25 flex items-center justify-center">
                ${svgIcon(fCfg.iconName, 'w-5 h-5 text-white')}
              </div>
              <div>
                <span class="text-xs uppercase opacity-80">Campo #${f.id}</span>
                <h3 class="text-lg font-bold">${fCfg.fieldName}</h3>
              </div>
            </div>
            <div class="text-2xl font-black">Nv.${f.level}${effLvl > f.level ? ` <span class="text-xs font-bold opacity-80">→ ${effLvl}</span>` : ''}</div>
          </div>
          <div class="p-4 space-y-3">
            <div class="grid grid-cols-2 gap-2 text-xs bg-stone-50 p-3 rounded-xl border border-stone-200">
              <div><span class="text-stone-500 block">Produção Atual</span><strong>${FIELD_PROD_TABLE[f.level]}/h</strong></div>
              <div><span class="text-stone-500 block">Próximo Nível</span><strong class="text-emerald-700">${FIELD_PROD_TABLE[nextLvl]}/h</strong></div>
            </div>
            <div class="text-xs space-y-1">
              <div>Custo Nv.${nextLvl}: <strong>${cost.wood} Mad • ${cost.clay} Bar • ${cost.iron} Fer • ${cost.crop} Cer</strong></div>
              <div>Tempo de construção: <strong>${fmtTime(sec)}</strong></div>
            </div>
            <button id="btnUpgradeField" ${canUp ? '' : 'disabled'} class="w-full py-3 rounded-xl font-bold text-sm cursor-pointer ${canUp ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">
              ${effLvl >= MAX_FIELD_LEVEL ? 'Nível Máximo' : `Evoluir para Nível ${nextLvl}`}
            </button>
          </div>
        </div>`}
      </div>
    `;
  }

  function biomeEffectsText(b) {
    const parts = [];
    for (const k of ['wood', 'clay', 'iron', 'crop']) {
      const p = b.prod[k];
      if (p) parts.push(`<span class="font-semibold ${p > 0 ? 'text-emerald-700' : 'text-red-700'}">${RES_PT[k]} ${p > 0 ? '+' : '−'}${Math.abs(p)}%</span>`);
    }
    if (b.def) parts.push(`<span class="font-semibold ${b.def > 0 ? 'text-emerald-700' : 'text-red-700'}">Defesa da aldeia ${b.def > 0 ? '+' : '−'}${Math.abs(b.def)}%</span>`);
    return parts.join(' • ') || 'Sem efeitos';
  }

  function biomeChipHtml(v) {
    const b = biomeOfVillage(v);
    return `<div id="biomeChip" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] mb-1">
      <span class="inline-flex items-center gap-1.5 font-bold px-2.5 py-0.5 rounded-full text-white" style="background:hsl(${b.hue},${b.sat}%,${Math.max(16, b.lig - 8)}%)">Bioma: ${b.label}</span>
      <span class="text-stone-600">${biomeEffectsText(b)}</span>
    </div>`;
  }

  function biomeDefNote(v) {
    const b = biomeOfVillage(v);
    return b.def ? ` <span class="text-stone-500">(inclui ${b.label} ${b.def > 0 ? '+' : '−'}${Math.abs(b.def)}%)</span>` : '';
  }

  function biomeInfoHtml(x, y, type) {
    const b = BIOMES[biomeAt(state.worldSeed, x, y)];
    let extra = '';
    if (type === 'barbarian') extra = `<div>Inimigos neste terreno: defesa <strong>×${b.foeDef.toFixed(2)}</strong> • saque <strong>×${b.foeLoot.toFixed(2)}</strong></div>`;
    else if (type === 'oasis') extra = `<div>Feras neste terreno: defesa <strong>×${b.foeDef.toFixed(2)}</strong></div>`;
    else if (type === 'valley') extra = `<div class="text-stone-500">Estes efeitos valerão para a aldeia fundada aqui.</div>`;
    return `<div id="biomeInfo" class="p-2.5 rounded-xl border space-y-1" style="background:hsl(${b.hue},${b.sat}%,93%);border-color:hsl(${b.hue},${b.sat}%,72%)"><div class="font-bold" style="color:hsl(${b.hue},${Math.min(60, b.sat + 10)}%,22%)">Bioma: ${b.label}</div><div>${biomeEffectsText(b)}</div>${extra}</div>`;
  }

  let biomeRadarSeed = null;
  let biomeRadarUrlCache = '';
  // ====================================================================
  // Radar global, pontos de interesse e atalhos de navegação
  // ====================================================================
  function poiTiles() {
    const out = [];
    for (const k of poiMapOf(state.worldSeed).keys()) {
      const [x, y] = k.split(',').map(Number);
      out.push(generateTile(state.worldSeed, x, y));
    }
    return out;
  }

  function radarCardHtml(v, now, radarLeft, radarTop) {
    const R = ui.radar || { terr: false, poi: true };
    const pct = (x, y) => `left:${((x - MAP_MIN) / (MAP_MAX - MAP_MIN)) * 100}%;top:${((MAP_MAX - y) / (MAP_MAX - MAP_MIN)) * 100}%`;
    const pois = poiTiles()
      .map((t) => ({ t, d: Math.hypot(t.x - v.x, t.y - v.y), cd: TI.world.poiCooldownLeft(t.poi, (state.pois || {})[`${t.x},${t.y}`], now), open: ((state.markets || {})[`${t.x},${t.y}`] || {}).until > now }))
      .sort((a, b) => a.d - b.d);
    const nearest = (kind) => pois.find((p) => p.t.poi.kind === kind && (kind === 'market' || p.cd <= 0));
    const chip = (x, y, label, cls) => `<button data-goto="${x},${y}" class="px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${cls}">${label}</button>`;
    const chips = [];
    for (const vl of state.villages) chips.push(chip(vl.x, vl.y, `${svgIcon('map_village', 'w-3 h-3 inline')} ${esc(vl.name.length > 16 ? vl.name.slice(0, 15) + '…' : vl.name)}`, 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'));
    for (const [kind, lab, cls] of [['ruin', 'Ruína', 'bg-violet-50 border-violet-300 text-violet-900 hover:bg-violet-100'], ['fortress', 'Fortaleza', 'bg-red-50 border-red-300 text-red-900 hover:bg-red-100'], ['market', 'Mercado', 'bg-yellow-50 border-yellow-400 text-yellow-900 hover:bg-yellow-100']]) {
      const p = nearest(kind);
      if (p) chips.push(chip(p.t.x, p.t.y, `${lab} mais próxima • ${p.d.toFixed(0)} campos`, cls));
    }
    for (const a of state.incomingAttacks || []) if (a.originX != null) chips.push(chip(a.originX, a.originY, `Origem do ataque (${a.originX}|${a.originY})`, 'bg-red-100 border-red-400 text-red-900 animate-pulse hover:bg-red-200'));
    const rows = pois
      .map((p) => {
        const P = p.t.poi;
        const K = TI.world.POI_KINDS[P.kind];
        const st = P.kind === 'market' ? (p.open ? 'aberto' : 'fechado') : p.cd === Infinity ? 'explorada' : p.cd > 0 ? `volta em ${Math.ceil(p.cd / 3600000)}h` : `defesa ~${P.defense}`;
        return `<div class="flex items-center gap-2 py-1 border-t border-stone-100 text-[11px]"><span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${K.color}"></span><button data-goto="${p.t.x},${p.t.y}" class="flex-1 min-w-0 text-left truncate font-semibold text-stone-800 hover:underline cursor-pointer">${K.label}${P.kind === 'market' ? '' : ' Nv.' + P.level} <span class="font-mono text-stone-500">(${p.t.x}|${p.t.y})</span></button><span class="text-stone-500 shrink-0">${st} • ${p.d.toFixed(0)}c</span><button data-gotoopen="${p.t.x},${p.t.y}" class="px-1.5 py-0.5 rounded bg-stone-200 hover:bg-stone-300 text-[10px] font-bold cursor-pointer shrink-0">Abrir</button></div>`;
      })
      .join('');
    const relics = state.relics || 0;
    const tgl = (id, on, label) => `<button data-radar="${id}" aria-pressed="${on}" class="px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${on ? 'bg-stone-800 text-amber-200' : 'bg-stone-200 text-stone-700 hover:bg-stone-300'}">${label}</button>`;
    const legend = R.terr ? `<div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-stone-600">${TI.world.ALLIANCES.map((al) => `<span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm" style="background:${al.color};opacity:.7"></span>${al.tag}</span>`).join('')}<span>• território dos senhores NPC por aliança</span></div>` : '';
    return `<div class="bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-2.5">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h3 class="font-bold text-sm text-stone-800">Radar Global (151×151)</h3>
        <div class="flex gap-1">${tgl('poi', R.poi, 'Pontos raros')}${tgl('terr', R.terr, 'Territórios')}</div>
      </div>
      <div id="radarBox" class="relative w-full aspect-square max-w-[460px] mx-auto rounded-xl bg-stone-900 border border-stone-700 overflow-hidden cursor-crosshair" style="${biomeRadarUrl() ? `background-image:url(${biomeRadarUrl()});background-size:100% 100%;image-rendering:pixelated;` : ''}">
        <canvas id="radarOv" width="604" height="604" class="absolute inset-0 w-full h-full pointer-events-none"></canvas>
        ${state.villages.map((vl) => `<div style="${pct(vl.x, vl.y)}" class="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-amber-200 pointer-events-none"></div>`).join('')}
        <div id="radarMarker" style="left:${radarLeft}%;top:${radarTop}%" class="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 border-2 border-emerald-400 bg-emerald-400/20 pointer-events-none"></div>
      </div>
      ${legend}
      <p class="text-[11px] text-stone-500">Toque no radar para ir até lá. Roxo = ruínas, vermelho = fortalezas, dourado = mercados do deserto.</p>
      <div class="flex flex-wrap gap-1.5">${chips.join('')}</div>
      <div class="p-2 rounded-lg bg-violet-50 border border-violet-200 text-[11px] text-violet-950">Relíquias: <strong>${relics}</strong> ${relics ? `(+${TI.world.relicPct(relics)}% de produção em todas as aldeias)` : '— explore ruínas antigas para ganhar bônus permanente'}</div>
      <details class="rounded-lg border border-stone-200 p-2" ${ui.poiOpen ? 'open' : ''} data-poidet><summary class="cursor-pointer font-bold text-xs text-stone-800">Pontos de interesse do mundo (${pois.length})</summary><div class="max-h-60 overflow-y-auto mt-1">${rows}</div></details>
    </div>`;
  }

  function drawRadarOverlay() {
    const cv = document.getElementById('radarOv');
    if (!cv) return;
    const g = cv.getContext('2d');
    const S = cv.width / (MAP_MAX - MAP_MIN + 1);
    g.clearRect(0, 0, cv.width, cv.height);
    const px = (x) => (x - MAP_MIN + 0.5) * S;
    const py = (y) => (MAP_MAX - y + 0.5) * S;
    const R = ui.radar || { terr: false, poi: true };
    const now = Date.now();
    if (R.terr) {
      const own = TI.world.territories(state.worldSeed);
      const N = TI.world.NCELL, C = TI.world.CELL;
      for (let cy = 0; cy < N; cy++) {
        for (let cx = 0; cx < N; cx++) {
          const L = own[cy * N + cx];
          const al = TI.world.allianceById(L.allianceId);
          const x0 = (cx * C) * S, y0 = (MAP_MAX - MAP_MIN + 1 - Math.min((cy + 1) * C, MAP_MAX - MAP_MIN + 1)) * S;
          const w = (Math.min((cx + 1) * C, MAP_MAX - MAP_MIN + 1) - cx * C) * S;
          const h = (Math.min((cy + 1) * C, MAP_MAX - MAP_MIN + 1) - cy * C) * S;
          g.fillStyle = al.color;
          g.globalAlpha = 0.3;
          g.fillRect(x0, y0, w, h);
          g.globalAlpha = 0.5;
          g.strokeStyle = 'rgba(255,255,255,.5)';
          g.lineWidth = 1;
          g.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
        }
      }
      g.globalAlpha = 1;
    }
    for (const a of state.incomingAttacks || []) {
      const tv = state.villages.find((vl) => vl.id === a.targetVillageId);
      if (!tv || a.originX == null) continue;
      g.strokeStyle = '#ef4444';
      g.lineWidth = 2;
      g.setLineDash([8, 6]);
      g.beginPath();
      g.moveTo(px(a.originX), py(a.originY));
      g.lineTo(px(tv.x), py(tv.y));
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(px(a.originX), py(a.originY), 9, 0, 6.283);
      g.stroke();
      g.beginPath();
      g.moveTo(px(a.originX) - 6, py(a.originY) - 6);
      g.lineTo(px(a.originX) + 6, py(a.originY) + 6);
      g.moveTo(px(a.originX) + 6, py(a.originY) - 6);
      g.lineTo(px(a.originX) - 6, py(a.originY) + 6);
      g.stroke();
    }
    for (const m of state.marches || []) {
      const col = m.mission === 'raid' ? '#f87171' : m.mission === 'oasis' ? '#2dd4bf' : m.mission === 'visit' ? '#fbbf24' : m.mission === 'spy' ? '#a78bfa' : '#38bdf8';
      g.fillStyle = col;
      g.beginPath();
      g.arc(px(m.targetX), py(m.targetY), 5, 0, 6.283);
      g.fill();
    }
    if (R.poi) {
      for (const t of poiTiles()) {
        const P = t.poi;
        const cd = TI.world.poiCooldownLeft(P, (state.pois || {})[`${t.x},${t.y}`], now);
        const spent = P.kind !== 'market' && cd > 0;
        const col = TI.world.POI_KINDS[P.kind].color;
        const x = px(t.x), y = py(t.y);
        g.globalAlpha = spent ? 0.4 : 1;
        g.fillStyle = col;
        g.strokeStyle = '#111827';
        g.lineWidth = 2;
        g.beginPath();
        if (P.kind === 'ruin') {
          g.moveTo(x, y - 11); g.lineTo(x + 10, y); g.lineTo(x, y + 11); g.lineTo(x - 10, y);
        } else if (P.kind === 'fortress') {
          g.rect(x - 9, y - 9, 18, 18);
        } else {
          g.moveTo(x, y - 11); g.lineTo(x + 11, y + 9); g.lineTo(x - 11, y + 9);
        }
        g.closePath();
        g.fill();
        g.stroke();
        g.globalAlpha = 1;
      }
    }
  }

  function biomeRadarUrl() {
    if (biomeRadarSeed === state.worldSeed && biomeRadarUrlCache) return biomeRadarUrlCache;
    biomeRadarSeed = state.worldSeed;
    biomeRadarUrlCache = '';
    try {
      const c = document.createElement('canvas');
      const N = MAP_MAX - MAP_MIN + 1;
      c.width = N;
      c.height = N;
      const g = c.getContext('2d');
      for (let py = 0; py < N; py++) {
        for (let px = 0; px < N; px++) {
          g.fillStyle = BIOMES[biomeAt(state.worldSeed, MAP_MIN + px, MAP_MAX - py)].mini;
          g.fillRect(px, py, 1, 1);
        }
      }
      biomeRadarUrlCache = c.toDataURL('image/png');
    } catch (_) {}
    return biomeRadarUrlCache;
  }

  // Estimativa da defesa do alvo (a mesma regra usada na resolução do combate)
  function estimateTargetDefense(t, now) {
    if (t.type === 'barbarian' && t.barbarian) return Math.max(20, Math.round(t.barbarian.defense * getRegen(state.barbarianStates, t.x, t.y, now)));
    if (t.type === 'oasis' && t.oasis) return Math.round((70 + t.oasis.wildlifeLevel * 55) * (t.oasis.defMult || 1));
    if (t.type === 'poi' && t.poi) return Math.max(20, Math.round(t.poi.defense));
    return 60;
  }

  function attackSummaryData(v, t) {
    const sel = TI.combat.clampSelection(ui.attackSel, v.troops);
    const sum = TI.combat.COMBAT_UNITS.reduce((s, u) => s + sel[u], 0);
    const atk = TI.combat.attackPower(sel, UNIT_CONFIG, ((1 + getAllianceBonuses(state.alliance).atkPct / 100) * curTech.atk - 1) * 100);
    const carry = Math.round(TI.combat.carryCapacity(sel, UNIT_CONFIG) * curTech.carry);
    const speed = TI.combat.slowestSpeed(sel, UNIT_CONFIG) * curTech.speed;
    const dist = Math.hypot(t.x - v.x, t.y - v.y);
    const sec = speed > 0 ? Math.max(4, Math.round((Math.max(1, dist) / speed) * 3600)) : 0;
    const per = TI.xui.perceived(t, Date.now());
    const defEst = per.value;
    const defLabel = per.label;
    const remaining = {};
    for (const u of UNIT_ORDER) remaining[u] = Math.max(0, (v.troops[u] || 0) - (sel[u] || 0));
    const homeDef = getVillageDefense({ ...v, troops: remaining }, state.worldSeed).power;
    const ratio = atk / Math.max(1, defEst);
    const peaceful = t.type === 'poi' && t.poi && t.poi.kind === 'market';
    const verdict = sum === 0 ? ['Selecione tropas', 'text-stone-500'] : peaceful ? ['Comitiva pacífica: sem combate', 'text-emerald-700'] : ratio >= 1.3 ? ['Vitória provável', 'text-emerald-700'] : ratio >= 1 ? ['Disputada: vitória apertada', 'text-amber-700'] : ['Derrota provável', 'text-red-700'];
    const dMul = TI.world.distMult(dist);
    return { sel, sum, atk, carry, speed, sec, defEst, defLabel, homeDef, verdict, peaceful, dMul };
  }

  function refreshAttackSummary() {
    const v = getActiveVillage();
    const t = ui.inspectedTile;
    if (!t || ui.tileConfirm !== 'attack') return;
    const d = attackSummaryData(v, t);
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    set('atkSumPow', fmtNum(d.atk));
    set('atkSumCarry', fmtNum(d.carry));
    set('atkSumTime', d.sum > 0 ? fmtTime(d.sec) : '—');
    set('atkSumHome', fmtNum(d.homeDef));
    set('atkSumCount', fmtNum(d.sum));
    const vd = document.getElementById('atkSumVerdict');
    if (vd) { vd.textContent = d.verdict[0]; vd.className = 'font-bold ' + d.verdict[1]; }
    const btn = document.getElementById('btnAttackHere');
    if (btn) btn.disabled = d.sum === 0;
  }

  function attackConfirmHtml(v, t) {
    const d = attackSummaryData(v, t);
    const title = d.peaceful ? 'Escolha a comitiva para o mercado' : t.type === 'oasis' ? 'Escolha as tropas para o oásis' : 'Escolha as tropas para o saque';
    const rows = TI.combat.COMBAT_UNITS.filter((u) => (v.troops[u] || 0) > 0)
      .map((u) => {
        const c = UNIT_CONFIG[u];
        const have = v.troops[u] || 0;
        return `<div class="flex items-center gap-2 p-1.5 rounded-lg bg-white border border-amber-200">
          <div class="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${c.badgeBg}">${svgIcon(c.iconName, 'w-4 h-4')}</div>
          <div class="min-w-0 flex-1 leading-tight"><div class="font-bold text-[12px] truncate">${c.name} <span class="text-stone-500 font-semibold">(${fmtNum(have)} em casa)</span></div>
            <div class="text-[10px] text-stone-500">Atq ${c.atk} • Carga ${c.carry} • Vel ${c.speed}</div></div>
          <button data-atkzero="${u}" class="px-1.5 py-1 rounded bg-stone-200 hover:bg-stone-300 text-[10px] font-bold cursor-pointer" aria-label="Nenhuma">0</button>
          <input data-atkunit="${u}" type="number" inputmode="numeric" min="0" max="${have}" value="${d.sel[u]}" class="w-16 px-1.5 py-1 rounded border border-stone-300 font-mono text-xs text-right bg-white" aria-label="Quantidade de ${c.name}" />
          <button data-atkmax="${u}" class="px-1.5 py-1 rounded bg-amber-200 hover:bg-amber-300 text-[10px] font-bold cursor-pointer" aria-label="Todas">Todas</button>
        </div>`;
      })
      .join('');
    return `<div id="tileConfirm" class="p-3 rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-950 space-y-2">
      <div class="font-bold inline-flex items-center gap-1.5">${svgIcon('alert', 'w-4 h-4')}<span>${title}</span></div>
      <div class="flex gap-1.5 text-[11px]">
        <button id="btnAtkAll" class="px-2 py-1 rounded bg-amber-200 hover:bg-amber-300 font-bold cursor-pointer">Todas</button>
        <button id="btnAtkHalf" class="px-2 py-1 rounded bg-amber-200 hover:bg-amber-300 font-bold cursor-pointer">Metade</button>
        <button id="btnAtkNone" class="px-2 py-1 rounded bg-stone-200 hover:bg-stone-300 font-bold cursor-pointer">Nenhuma</button>
      </div>
      <div class="space-y-1.5">${rows}</div>
      <div class="grid grid-cols-2 gap-x-3 gap-y-0.5 p-2 rounded-lg bg-white border border-amber-200 text-[11px]">
        <span>Tropas enviadas: <strong id="atkSumCount">${fmtNum(d.sum)}</strong></span>
        <span>Ataque: <strong id="atkSumPow">${fmtNum(d.atk)}</strong></span>
        ${d.peaceful ? '<span class="col-span-2 text-stone-600">Basta 1 unidade: ela abre o mercado por 6 h e volta para casa.</span>' : `<span class="col-span-2">Defesa do alvo: <strong>${d.defLabel}</strong>${d.defLabel.includes('estimativa') && t.type !== 'poi' ? ' <span class="text-stone-500">— envie espiões para saber melhor</span>' : ''}</span>
        <span class="col-span-2">Bônus de distância no saque: <strong class="${d.dMul > 1.005 ? 'text-emerald-700' : ''}">×${d.dMul.toFixed(2)}</strong></span>`}
        <span>Carga: <strong id="atkSumCarry">${fmtNum(d.carry)}</strong></span>
        <span>Viagem (ida): <strong id="atkSumTime">${d.sum > 0 ? fmtTime(d.sec) : '—'}</strong></span>
        <span>Defesa em casa: <strong id="atkSumHome">${fmtNum(d.homeDef)}</strong></span>
        <span class="col-span-2">Previsão: <span id="atkSumVerdict" class="font-bold ${d.verdict[1]}">${d.verdict[0]}</span></span>
      </div>
      <p class="text-[10px] text-stone-600">A marcha anda na velocidade da tropa mais lenta. Quem ficar em casa continua defendendo a aldeia.</p>
      <div class="flex gap-2">
        <button id="btnConfirmCancel" class="flex-1 py-2 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold cursor-pointer">Voltar</button>
        <button id="btnAttackHere" ${d.sum === 0 ? 'disabled' : ''} class="flex-1 py-2 rounded-xl bg-red-700 hover:bg-red-600 disabled:bg-stone-300 disabled:text-stone-500 text-white font-bold cursor-pointer">Confirmar envio</button>
      </div>
    </div>`;
  }

  function tileConfirmHtml(v, t, kind) {
    if (kind === 'attack') return attackConfirmHtml(v, t);
    const dist = Math.hypot(t.x - v.x, t.y - v.y);
    const sec = Math.max(4, Math.round((Math.max(1, dist) / (kind === 'settle' ? 10 : 14)) * 3600));
    const combat = ['legionnaire', 'spearman', 'praetorian', 'equites', 'scout', 'catapult'].reduce((n, u) => n + (v.troops[u] || 0), 0);
    const title = kind === 'settle' ? 'Confirmar fundação de nova aldeia?' : t.type === 'oasis' ? 'Confirmar ataque ao oásis?' : 'Confirmar saque?';
    const body =
      kind === 'settle'
        ? `<strong>3 Colonizadores</strong> partirão de <strong>${esc(v.name)}</strong> para (${t.x}|${t.y}). Viagem de ida: <strong>${fmtTime(sec)}</strong>. Eles não voltam: a aldeia é fundada ao chegar.`
        : `<strong>Todas as tropas de combate (${combat} unidades)</strong> sairão de <strong>${esc(v.name)}</strong> para (${t.x}|${t.y}) e a aldeia ficará sem elas. Chegada em <strong>${fmtTime(sec)}</strong>.`;
    return `<div id="tileConfirm" class="p-3 rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-950 space-y-2">
      <div class="font-bold inline-flex items-center gap-1.5">${svgIcon('alert', 'w-4 h-4')}<span>${title}</span></div>
      <p>${body}</p>
      <div class="flex gap-2">
        <button id="btnConfirmCancel" class="flex-1 py-2 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold cursor-pointer">Voltar</button>
        <button id="${kind === 'settle' ? 'btnSettleHere' : 'btnAttackHere'}" class="flex-1 py-2 rounded-xl ${kind === 'settle' ? 'bg-purple-700 hover:bg-purple-600' : 'bg-red-700 hover:bg-red-600'} text-white font-bold cursor-pointer">Confirmar envio</button>
      </div>
    </div>`;
  }

  function renderTileModal(v, now) {
    const t = ui.inspectedTile;
    const dist = Math.hypot(t.x - v.x, t.y - v.y).toFixed(1);
    const isPeace = now < (state.peaceEndsAt || 0);
    const resLvl = v.slots.filter((s) => s.buildingType === 'residence').reduce((m, s) => Math.max(m, s.level), 0);
    const hasRes = resLvl >= 5;
    const hasSettlers = v.troops.settler >= 3;
    const canSettle = t.type === 'valley' && hasSettlers;
    const combatCount =
      v.troops.legionnaire +
      v.troops.spearman +
      v.troops.praetorian +
      v.troops.equites +
      v.troops.scout +
      v.troops.catapult;
    const pactBlock = t.type === 'barbarian' && t.lord ? TI.world.attackBlocked(state, t.lord) : null;
    const isMarket = t.type === 'poi' && t.poi && t.poi.kind === 'market';
    const poiCd = t.type === 'poi' && t.poi ? TI.world.poiCooldownLeft(t.poi, (state.pois || {})[`${t.x},${t.y}`], now) : 0;
    const poiRaidable = t.type === 'poi' && t.poi && !isMarket && poiCd <= 0;
    const canAttack = !isPeace && !pactBlock && (t.type === 'barbarian' || t.type === 'oasis' || poiRaidable) && combatCount > 0;
    const canVisit = isMarket && v.troops && UNIT_ORDER.some((u) => (v.troops[u] || 0) > 0 && u !== 'settler');

    return `
      <div id="tileModalBg" class="fixed inset-0 z-50 bg-stone-950/70 flex items-center justify-center p-3">
        <div id="tileModalCard" class="bg-white rounded-2xl max-w-md w-full border border-stone-300 shadow-2xl overflow-y-auto overscroll-contain" style="max-height:92vh;max-height:92dvh;-webkit-overflow-scrolling:touch">
          <div class="px-5 py-3.5 bg-stone-900 text-white flex items-center justify-between">
            <div><span class="font-mono text-xs text-amber-300">(${t.x} | ${t.y}) • ${dist} campos</span><h3 class="font-bold text-base">${t.type === 'player_village' ? esc((state.villages.find((vl) => vl.x === t.x && vl.y === t.y) || v).name) : t.type === 'barbarian' ? t.barbarian.name : t.type === 'oasis' ? `Oásis (${t.oasis.label})` : t.type === 'poi' ? esc(t.poi.name) : `Vale Abandonado (${t.valley.label})`}</h3></div>
            <button id="closeTileModal" class="text-stone-400 hover:text-white cursor-pointer">${svgIcon('cross', 'w-5 h-5')}</button>
          </div>
          <div class="p-5 space-y-3 text-xs">
            ${biomeInfoHtml(t.x, t.y, t.type)}
            ${TI.xui.tileExtraHtml(t, now)}
            ${t.type === 'barbarian' ? `<p class="text-stone-700">Recuperação atual: <strong>${Math.round(getRegen(state.barbarianStates, t.x, t.y, now) * 100)}%</strong> • Saque estimado: ~${t.barbarian.loot.wood} Mad, ~${t.barbarian.loot.clay} Bar, ~${t.barbarian.loot.iron} Fer, ~${t.barbarian.loot.crop} Cer.</p>` : ''}
            ${t.type === 'oasis' ? `<p class="text-teal-900 font-semibold">Conquistar este oásis adiciona ${t.oasis.label} à aldeia ativa.</p>` : ''}
            ${
              t.type === 'valley'
                ? `<div class="space-y-2.5">
                    <div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                      <strong>Terreno Neutro:</strong> Vales abandonados não são bloqueados pelo período de paz e podem ser colonizados para formar uma nova aldeia com estes 18 campos:
                    </div>
                    <div class="grid grid-cols-4 gap-1.5 text-center font-bold">
                      <div class="p-2 rounded-lg bg-emerald-100 text-emerald-900 inline-flex items-center justify-center gap-1">${svgIcon('wood', 'w-3.5 h-3.5')}<span>${t.valley.wood} Mad</span></div>
                      <div class="p-2 rounded-lg bg-orange-100 text-orange-900 inline-flex items-center justify-center gap-1">${svgIcon('clay', 'w-3.5 h-3.5')}<span>${t.valley.clay} Bar</span></div>
                      <div class="p-2 rounded-lg bg-slate-200 text-slate-900 inline-flex items-center justify-center gap-1">${svgIcon('iron', 'w-3.5 h-3.5')}<span>${t.valley.iron} Fer</span></div>
                      <div class="p-2 rounded-lg bg-amber-100 text-amber-900 inline-flex items-center justify-center gap-1">${svgIcon('crop', 'w-3.5 h-3.5')}<span>${t.valley.crop} Cer</span></div>
                    </div>
                    <div class="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                      <div class="font-bold text-stone-800">Requisitos para Fundar Nova Aldeia:</div>
                      <div class="inline-flex items-center gap-1.5 ${hasRes ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}">${svgIcon(hasRes ? 'check' : 'cross', 'w-3.5 h-3.5')}<span>Residência Nv. 5+ (Atual: Nv.${resLvl})</span></div>
                      <div class="inline-flex items-center gap-1.5 ${hasSettlers ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}">${svgIcon(hasSettlers ? 'check' : 'cross', 'w-3.5 h-3.5')}<span>3 Colonizadores treinados no Quartel (Atual: ${v.troops.settler}/3)</span></div>
                    </div>
                    ${ui.tileConfirm === 'settle' && canSettle ? tileConfirmHtml(v, t, 'settle') : `<button id="btnAskSettle" ${canSettle ? '' : 'disabled'} class="w-full py-2.5 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${canSettle ? 'bg-purple-700 hover:bg-purple-600 text-white' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">
                      ${svgIcon('settler', 'w-4 h-4')}
                      <span>${canSettle ? 'Enviar 3 Colonizadores e Fundar Aldeia' : 'Treine 3 Colonizadores para Fundar'}</span>
                    </button>`}
                  </div>`
                : ''
            }
            ${pactBlock ? `<div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 font-semibold">${pactBlock} Rompa o pacto na aba Aliança > Diplomacia para atacar.</div>` : ''}
            ${
              isPeace && (t.type === 'barbarian' || t.type === 'oasis' || poiRaidable)
                ? `<div class="p-2.5 rounded-xl bg-sky-50 border border-sky-300 text-sky-900 font-semibold inline-flex items-center gap-1.5">${svgIcon('peace', 'w-4 h-4 shrink-0')}<span>Período de paz ativo (faltam ${Math.floor((state.peaceEndsAt - now) / 86400000)}d ${Math.floor(((state.peaceEndsAt - now) % 86400000) / 3600000)}h ${Math.floor(((state.peaceEndsAt - now) % 3600000) / 60000)}min): ataques e conquistas estão bloqueados. Espionagem e reforços continuam liberados.</span></div>
                  ${ui.peaceConfirm ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-400 text-amber-950 space-y-1.5"><div class="font-semibold">Encerrar a paz agora? Não dá para voltar atrás: senhores vizinhos poderão atacar suas aldeias.</div><div class="flex gap-2"><button id="btnEndPeaceYes" class="flex-1 py-2 rounded-lg bg-red-700 hover:bg-red-600 text-white font-bold cursor-pointer">Sim, encerrar</button><button id="btnEndPeaceNo" class="flex-1 py-2 rounded-lg bg-stone-200 hover:bg-stone-300 font-bold cursor-pointer">Cancelar</button></div></div>` : `<button id="btnEndPeace" class="w-full py-2 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-bold cursor-pointer">Encerrar o período de paz agora</button>`}`
                : ''
            }
            ${
              canAttack
                ? `${ui.tileConfirm === 'attack' ? tileConfirmHtml(v, t, 'attack') : `<button id="btnAskAttack" class="w-full py-2.5 rounded-xl bg-red-700 hover:bg-red-600 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">${svgIcon('nav_barracks', 'w-4 h-4')}<span>Enviar Tropas (${t.type === 'oasis' ? 'Conquistar Oásis' : t.type === 'poi' && t.poi.kind === 'ruin' ? 'Explorar Ruínas' : 'Saquear'})</span></button>`}`
                : ''
            }
            ${
              canVisit
                ? `${ui.tileConfirm === 'attack' ? tileConfirmHtml(v, t, 'attack') : `<button id="btnAskAttack" class="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">${svgIcon('nav_market', 'w-4 h-4')}<span>Enviar comitiva ao mercado</span></button>`}`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderSaveModal() {
    const lastSyncStr = cloud.lastSyncedAt ? new Date(cloud.lastSyncedAt).toLocaleTimeString('pt-BR') : 'Ainda não sincronizado';
    return `
      <div id="saveModalBg" class="fixed inset-0 z-50 bg-stone-950/70 flex items-center justify-center p-4">
        <div class="bg-white rounded-2xl max-w-md w-full border border-stone-300 shadow-2xl overflow-y-auto overscroll-contain" style="max-height:92vh;max-height:92dvh">
          <div class="px-5 py-3.5 bg-stone-900 text-white flex items-center justify-between">
            <h3 class="font-bold text-base">Conta na Nuvem (Supabase) &amp; Save</h3>
            <button id="closeSaveModal" class="text-stone-400 hover:text-white cursor-pointer">${svgIcon('cross', 'w-5 h-5')}</button>
          </div>
          <div class="p-5 space-y-3.5 text-xs">
            <div class="p-3.5 rounded-xl border ${cloud.user ? 'bg-emerald-50 border-emerald-200' : 'bg-stone-50 border-stone-200'} space-y-2.5">
              ${
                !isSupabaseConfigured
                  ? `<div class="font-bold text-amber-900 inline-flex items-center gap-1.5">${svgIcon('alert', 'w-4 h-4')}<span>Falta apenas colar a Publishable Key</span></div>
                     <p class="text-stone-600">Abra o arquivo e cole sua chave <code>sb_publishable_...</code> na constante da chave do Supabase, no início do script.</p>`
                  : cloud.user
                  ? `<div class="flex items-center justify-between">
                       <div>
                         <div class="font-bold text-emerald-900 inline-flex items-center gap-1.5">${svgIcon('cloud', 'w-4 h-4')}<span>Conta Conectada</span></div>
                         <div class="text-emerald-700 font-semibold">${esc(cloud.user.email)}</div>
                         <div class="text-[11px] text-stone-500">Último sync: ${lastSyncStr}</div>
                       </div>
                       <button id="btnLogoutAccount" class="px-2.5 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-800 font-bold cursor-pointer">Sair</button>
                     </div>
                     <div class="grid grid-cols-2 gap-2">
                       <button id="btnForceSync" class="py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">${svgIcon('upload', 'w-3.5 h-3.5')}<span>Enviar p/ Nuvem</span></button>
                       <button id="btnPullSync" class="py-2 rounded-lg bg-sky-700 hover:bg-sky-600 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">${svgIcon('download', 'w-3.5 h-3.5')}<span>Baixar da Nuvem</span></button>
                     </div>`
                  : `<div class="font-bold text-stone-900 text-sm">Salvar progresso na nuvem (Grátis)</div>
                     <p class="text-stone-600">Entre com a mesma conta no PC e no celular para sincronizar sua aldeia automaticamente.</p>
                     <input id="authEmailInput" type="email" autocomplete="email" placeholder="Seu e-mail" value="${esc(ui.authEmail)}" class="w-full px-3 py-2 rounded-lg border border-stone-300 text-xs" />
                     <input id="authPassInput" type="password" autocomplete="current-password" placeholder="Sua senha (mín. 6 caracteres)" value="${esc(ui.authPassword)}" class="w-full px-3 py-2 rounded-lg border border-stone-300 text-xs" />
                     <div class="grid grid-cols-2 gap-2 pt-1">
                       <button id="btnEmailLogin" ${ui.authLoading ? 'disabled' : ''} class="py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer">${ui.authLoading ? 'Aguarde...' : 'Entrar'}</button>
                       <button id="btnEmailSignUp" ${ui.authLoading ? 'disabled' : ''} class="py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-white font-bold cursor-pointer">Criar Conta</button>
                     </div>`
              }
              ${
                cloud.lastError
                  ? `<div class="p-2 rounded-lg bg-red-100 border border-red-300 text-red-900 text-[11px] font-mono break-all">Detalhe: ${esc(cloud.lastError)}</div>`
                  : ''
              }
            </div>

            <div class="space-y-2 p-3 rounded-xl bg-stone-50 border border-stone-200">
              <div class="font-bold text-stone-900 text-sm">App e notificações</div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span class="px-2 py-0.5 rounded-full font-bold ${TI.pwa.isOnline() ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-700 text-stone-100'}">${TI.pwa.isOnline() ? 'Online' : 'Offline'}</span>
                <span class="px-2 py-0.5 rounded-full font-bold ${TI.pwa.swActive() ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'}">${TI.pwa.swActive() ? 'Pronto para jogar offline' : 'Modo offline indisponível aqui'}</span>
                ${TI.pwa.isStandalone() ? '<span class="px-2 py-0.5 rounded-full font-bold bg-sky-100 text-sky-800">App instalado</span>' : ''}
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button id="btnToggleNotify" ${TI.pwa.notifySupported() && TI.pwa.notifyPermission() !== 'denied' ? '' : 'disabled'} class="py-2 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${TI.pwa.notifyEnabled() ? 'bg-emerald-700 hover:bg-emerald-600 text-white' : 'bg-stone-800 hover:bg-stone-700 text-white'} disabled:bg-stone-300 disabled:text-stone-500">${svgIcon('bell', 'w-3.5 h-3.5')}<span>${TI.pwa.notifyEnabled() ? 'Notificações ativas' : 'Ativar notificações'}</span></button>
                <button id="btnTestNotify" ${TI.pwa.notifyEnabled() ? '' : 'disabled'} class="py-2 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold cursor-pointer disabled:text-stone-400">Testar aviso</button>
              </div>
              ${TI.pwa.canInstall() && !TI.pwa.isStandalone() ? '<button id="btnInstallApp2" class="w-full py-2 rounded-lg bg-sky-700 hover:bg-sky-600 text-white font-bold cursor-pointer">Instalar como app</button>' : ''}
              <p class="text-[11px] text-stone-500">${TI.pwa.notifyPermission() === 'denied' ? 'As notificações estão bloqueadas neste navegador: libere nas configurações do site. ' : ''}Os avisos (obra pronta, treino, invasão, estoque cheio) chegam com o jogo aberto, mesmo em segundo plano. Com o app totalmente fechado, nenhum navegador consegue avisar sem um servidor. No iPhone, use Compartilhar → Adicionar à Tela de Início.</p>
            </div>

            <div class="space-y-1.5">
              <label class="font-bold text-stone-600 block">Backup Manual (Base64)</label>
              <textarea id="saveArea" rows="3" class="w-full rounded-lg border border-stone-300 p-2 font-mono text-[11px]">${esc(ui.saveText)}</textarea>
              <div class="grid grid-cols-2 gap-2">
                <button id="btnCopySave" class="py-2 rounded-lg bg-stone-800 text-white font-bold cursor-pointer">Copiar Base64</button>
                <button id="btnImportSave" class="py-2 rounded-lg bg-amber-600 text-white font-bold cursor-pointer">Importar Save</button>
              </div>
            </div>

            <div class="pt-2 border-t border-stone-200 space-y-2">
              ${hasBackup() ? '<button id="btnRestoreBackup" class="w-full py-2 rounded-lg bg-sky-100 hover:bg-sky-200 border border-sky-300 text-sky-900 font-bold cursor-pointer">Restaurar último backup automático</button>' : ''}
              <label class="font-bold text-stone-600 block">Nova Seed (Mapa 151×151)</label>
              <div class="flex gap-2">
                <input id="seedInput" value="${esc(state.worldSeed)}" class="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-300 font-mono font-bold uppercase" />
                <button id="btnNewSeed" class="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer">Gerar</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function bindEvents(v, cap, now) {
    TI.xui.bind();
    const bEP = document.getElementById('btnEndPeace');
    if (bEP) bEP.onclick = () => { ui.peaceConfirm = true; render(); };
    const bEPN = document.getElementById('btnEndPeaceNo');
    if (bEPN) bEPN.onclick = () => { ui.peaceConfirm = false; render(); };
    const bEPY = document.getElementById('btnEndPeaceYes');
    if (bEPY) bEPY.onclick = () => {
      const t0 = Date.now();
      state.peaceEndsAt = t0;
      state.nextRaidCheckAt = t0 + 2 * 3600000;
      ui.peaceConfirm = false;
      saveNow();
      setToast('Período de paz encerrado. Ataques e conquistas liberados!', false);
      render();
    };
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.onclick = () => {
        ui.tab = btn.dataset.tab;
        render();
      };
    });

    const btnCloudLogin = document.getElementById('btnCloudLogin');
    if (btnCloudLogin) {
      btnCloudLogin.onclick = () => {
        ui.saveText = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
        ui.showSave = true;
        render();
      };
    }

    const btnCloudMenu = document.getElementById('btnCloudMenu');
    if (btnCloudMenu) {
      btnCloudMenu.onclick = () => {
        ui.saveText = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
        ui.showSave = true;
        render();
      };
    }

    const vSel = document.getElementById('villageSelect');
    if (vSel) {
      vSel.onchange = (e) => {
        state.activeVillageId = e.target.value;
        const tv = getActiveVillage();
        ui.mapCenter = { x: tv.x, y: tv.y };
        ui.tradeTargetId = '';
        saveNow();
        render();
      };
    }

    document.getElementById('btnSound').onclick = () => {
      state.soundEnabled = !state.soundEnabled;
      saveNow();
      render();
    };

    document.getElementById('btnSave').onclick = () => {
      ui.saveText = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
      ui.showSave = true;
      render();
    };

    // Eventos do Mercado
    const tradeTargetSel = document.getElementById('tradeTargetSelect');
    if (tradeTargetSel) {
      tradeTargetSel.onchange = (e) => {
        ui.tradeTargetId = e.target.value;
        render();
      };
    }

    document.querySelectorAll('.trade-input').forEach((inp) => {
      inp.oninput = (e) => {
        ui[inp.dataset.tradeinput] = Math.max(0, Math.floor(Number(e.target.value) || 0));
      };
      inp.onchange = () => render();
    });

    document.querySelectorAll('.btn-fill-res').forEach((btn) => {
      btn.onclick = () => {
        const sk = btn.dataset.fillres;
        const resMap = { tradeWood: 'wood', tradeClay: 'clay', tradeIron: 'iron', tradeCrop: 'crop' };
        const rk = resMap[sk];
        const others = ['tradeWood', 'tradeClay', 'tradeIron', 'tradeCrop']
          .filter((k) => k !== sk)
          .reduce((s, k) => s + (Number(ui[k]) || 0), 0);
        const remCap = Math.max(0, cap.merchantCap - merchantsBusy(state, v.id) - others);
        ui[sk] = Math.min(Math.floor(v.resources[rk]), remCap);
        render();
      };
    });

    document.querySelectorAll('[data-delreport]').forEach((b) => {
      b.onclick = () => {
        state.reports = state.reports.filter((r) => r.id !== b.dataset.delreport);
        saveNow();
        render();
      };
    });
    const btnClearAllReports = document.getElementById('btnClearAllReports');
    if (btnClearAllReports) {
      btnClearAllReports.onclick = () => {
        state.reports = [];
        saveNow();
        render();
      };
    }

    const btnClearTrade = document.getElementById('btnClearTrade');
    if (btnClearTrade) {
      btnClearTrade.onclick = () => {
        ui.tradeWood = 0;
        ui.tradeClay = 0;
        ui.tradeIron = 0;
        ui.tradeCrop = 0;
        render();
      };
    }

    const btnSendCaravan = document.getElementById('btnSendCaravan');
    if (btnSendCaravan) {
      btnSendCaravan.onclick = () => {
        const dest = state.villages.find((vl) => vl.id === ui.tradeTargetId && vl.id !== v.id);
        if (!dest) return;
        const cargo = {
          wood: Math.floor(Number(ui.tradeWood) || 0),
          clay: Math.floor(Number(ui.tradeClay) || 0),
          iron: Math.floor(Number(ui.tradeIron) || 0),
          crop: Math.floor(Number(ui.tradeCrop) || 0),
        };
        const sum = cargo.wood + cargo.clay + cargo.iron + cargo.crop;
        const freeNow = cap.merchantCap - merchantsBusy(state, v.id);
        if (sum <= 0 || sum > freeNow || !canAfford(v.resources, cargo)) {
          if (sum > freeNow) setToast(`Mercadores ocupados! Capacidade livre: ${fmtNum(Math.max(0, freeNow))}.`);
          return;
        }
        v.resources = subRes(v.resources, cargo);
        const dist = Math.hypot(dest.x - v.x, dest.y - v.y);
        const bonusSpd = 1 + getAllianceBonuses(state.alliance).merchantPct / 100;
        const travelMs = Math.max(3000, Math.round((Math.max(1, dist) / (20 * bonusSpd)) * 3600000));
        state.tradeCaravans = state.tradeCaravans || [];
        state.tradeCaravans.push({
          id: `car_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          fromVillageId: v.id,
          fromName: v.name,
          toVillageId: dest.id,
          toName: dest.name,
          cargo,
          departedAt: Date.now(),
          arrivesAt: Date.now() + travelMs,
        });
        state.stats.caravansSent++;
        ui.tradeWood = 0;
        ui.tradeClay = 0;
        ui.tradeIron = 0;
        ui.tradeCrop = 0;
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        setToast(`Caravana enviada para ${dest.name}!`);
      };
    }

    const swapFromSel = document.getElementById('swapFromSel');
    if (swapFromSel) {
      swapFromSel.onchange = (e) => {
        ui.swapFrom = e.target.value;
        render();
      };
    }

    const swapToSel = document.getElementById('swapToSel');
    if (swapToSel) {
      swapToSel.onchange = (e) => {
        ui.swapTo = e.target.value;
        render();
      };
    }

    const swapAmountInput = document.getElementById('swapAmountInput');
    if (swapAmountInput) {
      swapAmountInput.oninput = (e) => {
        ui.swapAmount = Math.max(4, Math.floor(Number(e.target.value) || 4));
      };
      swapAmountInput.onchange = () => render();
    }

    // Progresso, resumo e instalação
    document.querySelectorAll('[data-progtab]').forEach((b) => { b.onclick = () => { ui.progTab = b.dataset.progtab; render(); }; });
    document.querySelectorAll('[data-claim]').forEach((b) => {
      b.onclick = () => {
        const m = TI.missions.get(b.dataset.claim);
        if (claimMission(b.dataset.claim)) { sfx.play(state.soundEnabled, 'victory'); saveNow(); setToast(`Missão cumprida: ${m.title}! Recompensa recebida.`); }
      };
    });
    const btnClaimAll = document.getElementById('btnClaimAll');
    if (btnClaimAll) {
      btnClaimAll.onclick = () => {
        const n = TI.missions.claimable(state).filter((m) => claimMission(m.id)).length;
        if (n > 0) { sfx.play(state.soundEnabled, 'victory'); saveNow(); setToast(`${n} recompensa(s) resgatada(s)!`); }
      };
    }
    const btnToggleSummary = document.getElementById('btnToggleSummary');
    if (btnToggleSummary) btnToggleSummary.onclick = () => { ui.summaryOpen = !ui.summaryOpen; render(); };
    const btnInstallApp = document.getElementById('btnInstallApp');
    if (btnInstallApp) btnInstallApp.onclick = () => TI.pwa.promptInstall();

    // Mercado: ofertas das vizinhas e ofertas próprias
    document.querySelectorAll('[data-offerinput]').forEach((el) => {
      const k = el.dataset.offerinput;
      const isNum = el.tagName === 'INPUT';
      const apply = (e) => { ui[k] = isNum ? Math.max(0, Math.floor(Number(e.target.value) || 0)) : e.target.value; };
      el.oninput = isNum ? apply : null;
      el.onchange = (e) => { apply(e); render(); };
    });
    document.querySelectorAll('[data-acceptoffer]').forEach((btn) => {
      btn.onclick = () => {
        const tNow = Date.now();
        const bonus = TI.events.marketBonus(state.event, tNow);
        const o = TI.market.npcOffers(tNow, bonus).find((x) => x.id === btn.dataset.acceptoffer);
        const takenList = (state.market.taken[o && o.slot] || []);
        if (!o || takenList.includes(o.id) || cap.marketLvl <= 0) { setToast('Esta oferta não está mais disponível.', true); return; }
        if (Math.max(o.give.amt, o.want.amt) > cap.merchantCap || v.resources[o.want.res] < o.want.amt) return;
        v.resources[o.want.res] -= o.want.amt;
        const maxG = o.give.res === 'crop' ? cap.granary : cap.warehouse;
        v.resources[o.give.res] = Math.min(maxG, v.resources[o.give.res] + o.give.amt);
        state.market.taken[o.slot] = takenList.concat([o.id]);
        state.stats.swaps++;
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        setToast(`Negócio fechado: +${fmtNum(o.give.amt)} ${RES_NAMES[o.give.res]}, -${fmtNum(o.want.amt)} ${RES_NAMES[o.want.res]}.`);
      };
    });
    const btnPublishOffer = document.getElementById('btnPublishOffer');
    if (btnPublishOffer) {
      btnPublishOffer.onclick = () => {
        const tNow = Date.now();
        const give = { res: ui.offerGiveRes, amt: Math.max(0, Math.floor(Number(ui.offerGiveAmt) || 0)) };
        const want = { res: ui.offerWantRes, amt: Math.max(0, Math.floor(Number(ui.offerWantAmt) || 0)) };
        const mine = state.market.offers.filter((o) => o.villageId === v.id);
        const free = cap.merchantCap - merchantsBusy(state, v.id);
        if (cap.marketLvl <= 0 || give.res === want.res || give.amt <= 0 || want.amt <= 0 || give.amt > free || v.resources[give.res] < give.amt || mine.length >= 3) return;
        v.resources[give.res] -= give.amt;
        const delay = TI.market.fillDelay(TI.market.askRatio(give, want, tNow), Math.random);
        const expiresAt = tNow + TI.market.OFFER_TTL;
        state.market.offers.push({ id: `off_${tNow}_${Math.random().toString(36).slice(2, 5)}`, villageId: v.id, give, want, createdAt: tNow, expiresAt, fillAt: delay != null && tNow + delay < expiresAt ? Math.round(tNow + delay) : null });
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        setToast('Oferta publicada! Aguarde uma vizinha aceitar.');
      };
    }
    document.querySelectorAll('[data-canceloffer]').forEach((btn) => {
      btn.onclick = () => {
        const i = state.market.offers.findIndex((o) => o.id === btn.dataset.canceloffer);
        if (i < 0) return;
        const o = state.market.offers[i];
        const ov = state.villages.find((x) => x.id === o.villageId) || v;
        const oc = getCapacities(ov);
        ov.resources[o.give.res] = Math.min(o.give.res === 'crop' ? oc.granary : oc.warehouse, ov.resources[o.give.res] + o.give.amt);
        state.market.offers.splice(i, 1);
        saveNow();
        setToast('Oferta cancelada: recursos devolvidos.');
      };
    });

    const btnExecuteSwap = document.getElementById('btnExecuteSwap');
    if (btnExecuteSwap) {
      btnExecuteSwap.onclick = () => {
        const amt = Math.max(4, Math.floor(Number(ui.swapAmount) || 200));
        const tNow = Date.now();
        const received = TI.market.swapReceived(ui.swapFrom, ui.swapTo, amt, tNow, TI.events.marketBonus(state.event, tNow));
        if (ui.swapFrom === ui.swapTo || v.resources[ui.swapFrom] < amt || amt > cap.merchantCap || received <= 0) return;
        const maxDest = ui.swapTo === 'crop' ? cap.granary : cap.warehouse;
        v.resources[ui.swapFrom] -= amt;
        v.resources[ui.swapTo] = Math.min(maxDest, v.resources[ui.swapTo] + received);
        state.stats.swaps++;
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        setToast(`Troca concluída: ${fmtNum(amt)} ${FIELD_CONFIG[ui.swapFrom].label} → ${fmtNum(received)} ${FIELD_CONFIG[ui.swapTo].label}!`);
      };
    }

    // Eventos da Aliança
    const allianceNameIn = document.getElementById('allianceNameIn');
    if (allianceNameIn) allianceNameIn.oninput = (e) => { ui.allianceNameDraft = e.target.value; };

    const allianceTagIn = document.getElementById('allianceTagIn');
    if (allianceTagIn) allianceTagIn.oninput = (e) => { ui.allianceTagDraft = e.target.value.toUpperCase(); };

    const btnCreateAlliance = document.getElementById('btnCreateAlliance');
    if (btnCreateAlliance) {
      btnCreateAlliance.onclick = () => {
        const name = ui.allianceNameDraft.trim();
        const tag = ui.allianceTagDraft.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (name.length < 3 || tag.length < 2) {
          setToast('Digite um nome (mín. 3 letras) e uma Tag (2 a 4 letras).', true);
          return;
        }
        state.alliance = {
          name,
          tag: tag.slice(0, 4),
          level: 1,
          xp: 0,
          members: [ALLIANCE_NPCS[0]],
          donatedTotal: 0,
        };
        sfx.play(state.soundEnabled, 'victory');
        saveNow();
        setToast(`Aliança [${state.alliance.tag}] ${state.alliance.name} fundada!`);
      };
    }

    document.querySelectorAll('.btn-don-preset').forEach((btn) => {
      btn.onclick = () => {
        ui.donateAmount = Number(btn.dataset.donamt);
        render();
      };
    });

    const btnDonateAlliance = document.getElementById('btnDonateAlliance');
    if (btnDonateAlliance) {
      btnDonateAlliance.onclick = () => {
        if (!state.alliance) return;
        const amt = Math.max(100, Number(ui.donateAmount) || 500);
        const cost = { wood: amt, clay: amt, iron: amt, crop: amt };
        if (!canAfford(v.resources, cost)) return;
        v.resources = subRes(v.resources, cost);
        state.alliance.xp += amt * 4;
        state.alliance.donatedTotal += amt * 4;
        let leveled = false;
        while (state.alliance.level < 10 && state.alliance.xp >= getAllianceNextXp(state.alliance.level)) {
          state.alliance.xp -= getAllianceNextXp(state.alliance.level);
          state.alliance.level += 1;
          leveled = true;
        }
        sfx.play(state.soundEnabled, leveled ? 'victory' : 'build');
        saveNow();
        setToast(
          leveled
            ? `Aliança subiu para o Nível ${state.alliance.level}! Bônus aumentados!`
            : `Doação concluída (+${fmtNum(amt * 4)} XP para a Aliança)!`
        );
      };
    }

    const btnRecruitMember = document.getElementById('btnRecruitMember');
    if (btnRecruitMember) {
      btnRecruitMember.onclick = () => {
        if (!state.alliance) return;
        const nextIdx = state.alliance.members.length;
        if (nextIdx >= ALLIANCE_NPCS.length) return;
        const npc = ALLIANCE_NPCS[nextIdx];
        state.alliance.members.push(npc);
        state.alliance.xp += 350;
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        setToast(`${npc.name} (${npc.role}) juntou-se à sua Aliança!`);
      };
    }

    // Eventos dos Campos e Edifícios
    document.querySelectorAll('.field-btn').forEach((b) => {
      b.onclick = () => {
        ui.selectedFieldId = Number(b.dataset.field);
        ui.wallSelected = false;
        render();
      };
    });
    document.querySelectorAll('.wall-btn').forEach((b) => {
      b.onclick = () => {
        ui.wallSelected = true;
        render();
      };
    });
    document.querySelectorAll('.field-btn, .wall-btn, #goCenterCircle').forEach((b) => {
      b.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          b.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
      };
    });

    const goCenter = document.getElementById('goCenterCircle');
    if (goCenter) {
      goCenter.onclick = () => {
        ui.tab = 'center';
        render();
      };
    }

    const upField = document.getElementById('btnUpgradeField');
    if (upField) {
      upField.onclick = () => {
        const f = v.fields.find((x) => x.id === ui.selectedFieldId) || v.fields[0];
        const nextLvl = effectiveFieldLevel(v, f) + 1;
        if (nextLvl > MAX_FIELD_LEVEL || v.queue.length >= queueLimit(v)) return;
        const cost = fieldCost(f.type, nextLvl);
        if (!canAfford(v.resources, cost)) return;
        const sec = fieldSec(f.type, nextLvl, cap.speedMult);
        const tNow = Date.now();
        const start = v.queue.length > 0 ? Math.max(tNow, v.queue[v.queue.length - 1].endsAt) : tNow;
        v.resources = subRes(v.resources, cost);
        v.queue.push({ id: `q_${tNow}`, kind: 'field', targetId: f.id, targetLevel: nextLvl, startedAt: start, endsAt: start + sec * 1000 });
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        render();
      };
    }

    document.querySelectorAll('.slot-btn').forEach((b) => {
      b.onclick = () => {
        ui.selectedSlotId = Number(b.dataset.slot);
        ui.catalogScrollTop = 0;
        render();
      };
    });

    const upWall = document.getElementById('btnUpgradeWall');
    if (upWall) {
      upWall.onclick = () => {
        const s = effectiveSlot(v, v.slots.find((x) => x.id === WALL_SLOT_ID));
        if (s.level >= MAX_BUILDING_LEVEL || v.queue.length >= queueLimit(v)) return;
        if (s.level === 0 && !checkReqs('city_wall', v).unlocked) return;
        const nextLvl = s.level + 1;
        const cost = bldCost('city_wall', nextLvl);
        if (!canAfford(v.resources, cost)) return;
        const sec = bldSec('city_wall', nextLvl, cap.speedMult);
        const tNow = Date.now();
        const start = v.queue.length > 0 ? Math.max(tNow, v.queue[v.queue.length - 1].endsAt) : tNow;
        v.resources = subRes(v.resources, cost);
        v.queue.push({ id: `q_${tNow}`, kind: 'building', targetId: WALL_SLOT_ID, bType: 'city_wall', targetLevel: nextLvl, startedAt: start, endsAt: start + sec * 1000 });
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        render();
      };
    }

    const upBld = document.getElementById('btnUpgradeBld');
    if (upBld) {
      upBld.onclick = () => {
        const s = effectiveSlot(v, v.slots.find((x) => x.id === ui.selectedSlotId && x.id !== WALL_SLOT_ID) || v.slots[0]);
        if (!s.buildingType || s.level >= MAX_BUILDING_LEVEL || v.queue.length >= queueLimit(v)) return;
        if (s.buildingType === 'city_wall' && s.level === 0 && !checkReqs('city_wall', v).unlocked) return;
        const nextLvl = s.level + 1;
        const cost = bldCost(s.buildingType, nextLvl);
        if (!canAfford(v.resources, cost)) return;
        const sec = bldSec(s.buildingType, nextLvl, cap.speedMult);
        const tNow = Date.now();
        const start = v.queue.length > 0 ? Math.max(tNow, v.queue[v.queue.length - 1].endsAt) : tNow;
        v.resources = subRes(v.resources, cost);
        v.queue.push({ id: `q_${tNow}`, kind: 'building', targetId: s.id, bType: s.buildingType, targetLevel: nextLvl, startedAt: start, endsAt: start + sec * 1000 });
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        render();
      };
    }

    document.querySelectorAll('.btn-build').forEach((b) => {
      b.onclick = () => {
        const bt = b.dataset.build;
        const s = v.slots.find((x) => x.id === ui.selectedSlotId) || v.slots[0];
        if (effectiveSlot(v, s).buildingType || !checkReqs(bt, v).canBuild || v.queue.length >= queueLimit(v)) return;
        const cost = bldCost(bt, 1);
        if (!canAfford(v.resources, cost)) return;
        const sec = bldSec(bt, 1, cap.speedMult);
        const tNow = Date.now();
        const start = v.queue.length > 0 ? Math.max(tNow, v.queue[v.queue.length - 1].endsAt) : tNow;
        v.resources = subRes(v.resources, cost);
        v.queue.push({ id: `q_${tNow}`, kind: 'building', targetId: s.id, bType: bt, targetLevel: 1, startedAt: start, endsAt: start + sec * 1000 });
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        render();
      };
    });

    // Eventos de Recrutamento em Lote no Quartel
    document.querySelectorAll('.unit-qty-input').forEach((inp) => {
      inp.oninput = (e) => {
        const u = inp.dataset.qtyinput;
        ui.trainQty[u] = Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1)));
      };
      inp.onchange = () => render();
    });

    document.querySelectorAll('.btn-set-qty').forEach((btn) => {
      btn.onclick = () => {
        const [u, mode] = btn.dataset.setqty.split(':');
        const cfg = UNIT_CONFIG[u];
        if (mode === 'max') {
          const maxA = getMaxAffordableUnits(v.resources, cfg.cost);
          ui.trainQty[u] = Math.max(1, maxA);
        } else if (mode === '1') {
          ui.trainQty[u] = 1;
        } else {
          const add = Number(mode) || 1;
          const cur = Number(ui.trainQty[u]) || 1;
          ui.trainQty[u] = Math.min(999, cur === 1 ? add : cur + add);
        }
        render();
      };
    });

    document.querySelectorAll('.btn-train').forEach((b) => {
      b.onclick = () => {
        const u = b.dataset.train;
        const cfg = UNIT_CONFIG[u];
        const qty = Math.max(1, Math.min(999, Math.floor(Number(ui.trainQty[u]) || 1)));
        const totalCost = multiplyCost(cfg.cost, qty);
        if (!canAfford(v.resources, totalCost)) return;
        const barLvl = v.slots.filter((s) => s.buildingType === 'barracks').reduce((m, s) => Math.max(m, s.level), 0);
        const resLvlNow = v.slots.filter((s) => s.buildingType === 'residence').reduce((m, s) => Math.max(m, s.level), 0);
        const mult = cfg.reqBuilding === 'residence' ? Math.max(0.5, 1 - Math.max(0, resLvlNow - 5) * 0.1) : Math.max(0.4, 1 - Math.max(0, barLvl - 1) * 0.03);
        const tNow = Date.now();
        const trainStart = v.training
          .filter((t) => UNIT_CONFIG[t.unitType] && UNIT_CONFIG[t.unitType].reqBuilding === cfg.reqBuilding)
          .reduce((m, t) => Math.max(m, t.startedAt + t.count * Math.max(250, t.perUnitMs)), tNow);
        v.resources = subRes(v.resources, totalCost);
        v.training.push({
          id: `t_${tNow}_${Math.random()}`,
          unitType: u,
          count: qty,
          completedCount: 0,
          startedAt: trainStart,
          perUnitMs: Math.max(1000, Math.round(cfg.trainSec * 1000 * mult)),
        });
        ui.trainQty[u] = 1;
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        setToast(`Treinando ${qty}x ${cfg.name}!`);
      };
    });

    // Eventos do Mapa (o canvas cuida do arrastar, zoom e cliques)
    const mapHome = document.getElementById('mapHome');
    if (mapHome) {
      mapHome.onclick = () => {
        mapGlideTo(v.x, v.y);
        render();
      };
    }

    const zIn = document.getElementById('mapZoomIn');
    const zOut = document.getElementById('mapZoomOut');
    if (zIn) zIn.onclick = () => mapZoomBy(1.25);
    if (zOut) zOut.onclick = () => mapZoomBy(1 / 1.25);

    drawRadarOverlay();
    document.querySelectorAll('[data-goto]').forEach((b) => {
      b.onclick = () => {
        const [gx, gy] = b.dataset.goto.split(',').map(Number);
        mapGlideTo(gx, gy);
        render();
      };
    });
    document.querySelectorAll('[data-gotoopen]').forEach((b) => {
      b.onclick = () => {
        const [gx, gy] = b.dataset.gotoopen.split(',').map(Number);
        mapGlideTo(gx, gy);
        mapOpenTile({ x: gx, y: gy });
      };
    });
    document.querySelectorAll('[data-radar]').forEach((b) => {
      b.onclick = () => {
        ui.radar = ui.radar || { terr: false, poi: true };
        ui.radar[b.dataset.radar] = !ui.radar[b.dataset.radar];
        render();
      };
    });
    const poiDet = document.querySelector('details[data-poidet]');
    if (poiDet) poiDet.ontoggle = () => { ui.poiOpen = poiDet.open; };
    const radarBox = document.getElementById('radarBox');
    if (radarBox) {
      radarBox.onclick = (e) => {
        const rect = radarBox.getBoundingClientRect();
        const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        mapGlideTo(Math.round(MAP_MIN + rx * (MAP_MAX - MAP_MIN)), Math.round(MAP_MAX - ry * (MAP_MAX - MAP_MIN)));
        render();
      };
    }

    const closeTile = document.getElementById('closeTileModal');
    if (closeTile) closeTile.onclick = () => { ui.inspectedTile = null; ui.tileConfirm = null; render(); };

    const askGuard = () => Date.now() < (ui.modalOpenedAt || 0);
    const askSettle = document.getElementById('btnAskSettle');
    if (askSettle) askSettle.onclick = () => { if (askGuard()) return; ui.tileConfirm = 'settle'; ui.confirmArmedAt = Date.now() + 600; render(); };
    const askAttack = document.getElementById('btnAskAttack');
    if (askAttack) askAttack.onclick = () => { if (askGuard()) return; ui.tileConfirm = 'attack'; ui.attackSel = TI.combat.clampSelection(v.troops, v.troops); ui.confirmArmedAt = Date.now() + 600; render(); };
    document.querySelectorAll('[data-atkunit]').forEach((inp) => {
      inp.oninput = (e) => {
        ui.attackSel = ui.attackSel || {};
        ui.attackSel[inp.dataset.atkunit] = Math.max(0, Math.floor(Number(e.target.value) || 0));
        refreshAttackSummary();
      };
      inp.onchange = () => { ui.attackSel = TI.combat.clampSelection(ui.attackSel, getActiveVillage().troops); inp.value = ui.attackSel[inp.dataset.atkunit]; render(); };
    });
    document.querySelectorAll('[data-atkmax]').forEach((b) => { b.onclick = () => { ui.attackSel[b.dataset.atkmax] = getActiveVillage().troops[b.dataset.atkmax] || 0; render(); }; });
    document.querySelectorAll('[data-atkzero]').forEach((b) => { b.onclick = () => { ui.attackSel[b.dataset.atkzero] = 0; render(); }; });
    const setAtk = (f) => () => { const hv = getActiveVillage(); const o = {}; for (const u of TI.combat.COMBAT_UNITS) o[u] = f(hv.troops[u] || 0); ui.attackSel = o; render(); };
    const bAll = document.getElementById('btnAtkAll'); if (bAll) bAll.onclick = setAtk((n) => n);
    const bHalf = document.getElementById('btnAtkHalf'); if (bHalf) bHalf.onclick = setAtk((n) => Math.floor(n / 2));
    const bNone = document.getElementById('btnAtkNone'); if (bNone) bNone.onclick = setAtk(() => 0);
    const cancelConfirm = document.getElementById('btnConfirmCancel');
    if (cancelConfirm) cancelConfirm.onclick = () => { ui.tileConfirm = null; render(); };

    const btnSettle = document.getElementById('btnSettleHere');
    if (btnSettle) {
      btnSettle.onclick = () => {
        if (Date.now() < (ui.confirmArmedAt || 0)) return;
        ui.tileConfirm = null;
        const t = ui.inspectedTile;
        const alreadyVillage = state.villages.some((vl) => vl.x === t.x && vl.y === t.y);
        const alreadySettling = state.marches.some(
          (m) => m.mission === 'settle' && m.targetX === t.x && m.targetY === t.y
        );
        if (!t || t.type !== 'valley' || v.troops.settler < 3 || alreadyVillage || alreadySettling) {
          if (alreadyVillage || alreadySettling) {
            setToast('Este vale já possui uma aldeia ou uma expedição de colonização a caminho!', true);
          }
          return;
        }
        const dist = Math.hypot(t.x - v.x, t.y - v.y);
        const travelMs = Math.max(4000, Math.round((Math.max(1, dist) / 10) * 3600000));
        v.troops.settler = Math.max(0, v.troops.settler - 3);
        state.marches.push({
          id: `m_${Date.now()}`,
          originVillageId: v.id,
          mission: 'settle',
          targetX: t.x,
          targetY: t.y,
          targetName: `Fundação (${t.x}|${t.y})`,
          troops: makeTroops({ settler: 3 }),
          status: 'outgoing',
          departedAt: Date.now(),
          arrivesAt: Date.now() + travelMs,
          travelMs,
          loot: { wood: 0, clay: 0, iron: 0, crop: 0 },
        });
        ui.inspectedTile = null;
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        setToast('3 Colonizadores enviados para fundar nova aldeia!');
      };
    }

    const btnAtk = document.getElementById('btnAttackHere');
    if (btnAtk) {
      btnAtk.onclick = () => {
        if (Date.now() < (ui.confirmArmedAt || 0)) return;
        ui.tileConfirm = null;
        const t = ui.inspectedTile;
        const visiting = t && t.type === 'poi' && t.poi && t.poi.kind === 'market';
        if (!visiting && Date.now() < (state.peaceEndsAt || 0)) {
          setToast('Período de paz de 21 dias ativo!', true);
          return;
        }
        const selNow = TI.combat.clampSelection(ui.attackSel, v.troops);
        if (TI.combat.COMBAT_UNITS.reduce((s, u) => s + selNow[u], 0) === 0) { setToast('Selecione ao menos uma tropa.', true); return; }
        const sent = makeTroops(selNow);
        for (const u of TI.combat.COMBAT_UNITS) v.troops[u] -= selNow[u];
        const dist = Math.hypot(t.x - v.x, t.y - v.y);
        const travelMs = Math.max(4000, Math.round((Math.max(1, dist) / (TI.combat.slowestSpeed(selNow, UNIT_CONFIG) * curTech.speed)) * 3600000));
        state.marches.push({
          id: `m_${Date.now()}`,
          originVillageId: v.id,
          mission: t.type === 'oasis' ? 'oasis' : visiting ? 'visit' : 'raid',
          targetX: t.x,
          targetY: t.y,
          targetName: t.type === 'oasis' ? `Oásis (${t.oasis.label})` : t.type === 'poi' ? t.poi.name : t.barbarian.name,
          troops: sent,
          status: 'outgoing',
          departedAt: Date.now(),
          arrivesAt: Date.now() + travelMs,
          travelMs,
          loot: { wood: 0, clay: 0, iron: 0, crop: 0 },
        });
        ui.inspectedTile = null;
        sfx.play(state.soundEnabled, 'build');
        saveNow();
        setToast('Expedição enviada!');
      };
    }

    // Eventos do Modal Cloud Save
    const closeSave = document.getElementById('closeSaveModal');
    if (closeSave) closeSave.onclick = () => { ui.showSave = false; render(); };

    const emailIn = document.getElementById('authEmailInput');
    if (emailIn) emailIn.oninput = (e) => { ui.authEmail = e.target.value; };

    const passIn = document.getElementById('authPassInput');
    if (passIn) passIn.oninput = (e) => { ui.authPassword = e.target.value; };

    const btnEmailLogin = document.getElementById('btnEmailLogin');
    if (btnEmailLogin) btnEmailLogin.onclick = () => signInWithEmail(ui.authEmail, ui.authPassword);

    const btnEmailSignUp = document.getElementById('btnEmailSignUp');
    if (btnEmailSignUp) btnEmailSignUp.onclick = () => signUpWithEmail(ui.authEmail, ui.authPassword);

    const btnLogout = document.getElementById('btnLogoutAccount');
    if (btnLogout) btnLogout.onclick = () => logoutAccount();

    const btnForceSync = document.getElementById('btnForceSync');
    if (btnForceSync) btnForceSync.onclick = () => pushCloudSave(true);

    const btnPullSync = document.getElementById('btnPullSync');
    if (btnPullSync) btnPullSync.onclick = () => pullCloudSave(true);

    const btnCopy = document.getElementById('btnCopySave');
    if (btnCopy) {
      btnCopy.onclick = () => {
        const area = document.getElementById('saveArea');
        area.select();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(area.value).then(() => setToast('Save Base64 copiado!')).catch(() => {
            document.execCommand('copy');
            setToast('Save Base64 copiado!');
          });
        } else {
          document.execCommand('copy');
          setToast('Save Base64 copiado!');
        }
      };
    }

    const btnToggleNotify = document.getElementById('btnToggleNotify');
    if (btnToggleNotify) btnToggleNotify.onclick = async () => { await TI.pwa.setNotify(!TI.pwa.notifyEnabled()); render(); };
    const btnTestNotify = document.getElementById('btnTestNotify');
    if (btnTestNotify) btnTestNotify.onclick = () => TI.pwa.notify('Travian Idle', 'As notificações estão funcionando!', 'test', true);
    const btnInstallApp2 = document.getElementById('btnInstallApp2');
    if (btnInstallApp2) btnInstallApp2.onclick = () => TI.pwa.promptInstall();
    const btnImp = document.getElementById('btnImportSave');
    if (btnImp) {
      btnImp.onclick = () => {
        try {
          const raw = decodeURIComponent(escape(atob(document.getElementById('saveArea').value.trim())));
          const imported = migrateState(JSON.parse(raw));
          if (!imported) throw new Error('save inválido');
          makeBackup();
          state = stepSimulation(imported, Date.now()).state;
          const av = getActiveVillage();
          ui.mapCenter = { x: av.x, y: av.y };
          ui.showSave = false;
          saveNow();
          setToast('Save importado e sincronizado!');
        } catch (_) {
          setToast('Código Base64 inválido.', true);
        }
      };
    }

    const btnRestore = document.getElementById('btnRestoreBackup');
    if (btnRestore) {
      btnRestore.onclick = () => {
        try {
          const bk = migrateState(JSON.parse(localStorage.getItem(STORAGE_KEY + '_backup')));
          if (!bk) throw new Error('backup inválido');
          state = stepSimulation(bk, Date.now()).state;
          const av = getActiveVillage();
          ui.mapCenter = { x: av.x, y: av.y };
          ui.showSave = false;
          saveNow();
          setToast('Backup restaurado!');
        } catch (_) {
          setToast('Nenhum backup válido encontrado.', true);
        }
      };
    }

    const btnSeed = document.getElementById('btnNewSeed');
    if (btnSeed) {
      btnSeed.onclick = () => {
        const sVal = document.getElementById('seedInput').value.trim().toUpperCase() || DEFAULT_SEED;
        if (!window.confirm('Criar um novo mundo APAGA o progresso atual (e, se estiver conectado, o da nuvem será sobrescrito). Um backup local fica guardado e pode ser restaurado neste mesmo menu. Continuar?')) return;
        makeBackup();
        state = createInitialState(sVal, 'Roma (Capital)');
        const spawnV = state.villages[0];
        ui = {
          ...ui,
          tab: 'fields',
          selectedFieldId: 1,
          selectedSlotId: 1,
          mapCenter: { x: spawnV.x, y: spawnV.y },
          inspectedTile: null,
          toast: null,
          showSave: false,
          saveText: '',
          catalogScrollTop: 0,
          tradeTargetId: '',
          tradeWood: 0,
          tradeClay: 0,
          tradeIron: 0,
          tradeCrop: 0,
        };
        saveNow();
        setToast(`Novo mundo (${sVal}) criado em (${spawnV.x}|${spawnV.y})!`);
      };
    }
  }

  setInterval(() => {
    try {
      gameTick();
    } catch (err) {
      console.error('Erro no tick do jogo:', err);
    }
  }, 1000);

  function gameTick() {
    const res = stepSimulation(state, Date.now());
    state = res.state;
    for (const n of res.notes || []) TI.pwa.notify(n.title, n.body, n.tag, !!n.urgent);
    const alertMsg = checkStorageAlerts();
    // Missões recém-concluídas
    const readyIds = TI.missions.claimable(state).map((m) => m.id);
    if (ui.missionSeen === null) ui.missionSeen = new Set(readyIds);
    const newly = readyIds.filter((id) => !ui.missionSeen.has(id));
    newly.forEach((id) => ui.missionSeen.add(id));
    if (newly.length && !res.event) {
      const mm = TI.missions.get(newly[0]);
      TI.pwa.notify('Missão concluída', mm.title + ': resgate sua recompensa!', 'mission');
      res.event = { sound: 'victory', toast: `Missão concluída: ${mm.title}! Resgate na aba Progresso.` };
    } else if (alertMsg && !res.event) {
      res.event = { sound: 'alert', toast: alertMsg };
    }
    saveLocal();
    const isEditingForm =
      document.activeElement &&
      (document.activeElement.tagName === 'INPUT' ||
        document.activeElement.tagName === 'SELECT' ||
        document.activeElement.tagName === 'TEXTAREA');

    // Quando a paz acaba com a janela de um terreno aberta, atualiza a janela na hora
    const peaceNow = Date.now() < (state.peaceEndsAt || 0);
    const peaceJustEnded = ui.peaceWas === true && !peaceNow;
    ui.peaceWas = peaceNow;
    if (peaceJustEnded && ui.inspectedTile) {
      render();
    } else if (res.event && res.event.toast) {
      sfx.play(state.soundEnabled, res.event.sound);
      setToast(res.event.toast, res.event.sound === 'alert' || res.event.sound === 'defeat');
    } else if (!ui.showSave && !ui.inspectedTile && !isEditingForm && !mapInteracting) {
      render();
    } else {
      // Render pulado (modal aberto ou campo em edição): reaponta os handlers para o estado novo,
      // senão eles agiriam sobre uma aldeia "velha" e a ação se perderia.
      const av = getActiveVillage();
      bindEvents(av, getCapacities(av), Date.now());
    }
  }

  setInterval(() => {
    if (cloud.user && cloud.dirty) {
      pushCloudSave(false);
    }
  }, 60000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && cloud.user && cloud.dirty) {
      pushCloudSave(false);
    }
  });

  // Ao voltar a conexão, sincroniza o que ficou pendente; muda o aviso de Offline/Online
  window.addEventListener('online', () => {
    if (cloud.user && cloud.dirty) pushCloudSave(false);
  });
  TI.pwa.onChange(() => render());

  TI.xui.init({
    state: () => state,
    get ui() { return ui; },
    UNIT_CONFIG, UNIT_ORDER, svgIcon, fmtNum, fmtTime, esc, RES_NAMES, getCapacities, getActiveVillage, canAfford, subRes, makeTroops,
    saveNow: () => saveNow(), setToast: (m, e) => setToast(m, e), render: () => render(),
    play: (k) => sfx.play(state.soundEnabled, k),
    generateTile: (a, b, c) => generateTile(a, b, c),
    curTech: () => curTech,
    estimateTrue: (t, n) => estimateTargetDefense(t, n),
  });
  TI.debug = { get state() { return state; }, get ui() { return ui; }, render: () => render(), FIELD_PROD_TABLE, STORAGE_BONUS_TABLE, UNIT_CONFIG, BUILDING_CONFIG, FIELD_CONFIG, fieldCost, fieldSec, bldCost, bldSec, getHourlyProd, getCapacities, getVillageDefense, generateTile, stepSimulation, createInitialState, migrateState, makeTroops, getRegen };

  render();
})();

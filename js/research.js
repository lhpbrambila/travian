/* Travian Idle — árvore de pesquisa da Academia (funções puras) */
(function (root) {
  const TI = (root.TI = root.TI || {});

  // base: custo do nível 1; sec: tempo do nível 1 (segundos); per: efeito por nível
  const TECHS = {
    weapons: { name: 'Armamento', icon: 'catapult', max: 10, per: 5, effect: 'atk', unit: '% de ataque', desc: 'Armas melhores: mais ataque para todas as tropas.', base: { wood: 260, clay: 200, iron: 380, crop: 90 }, sec: 600 },
    armor: { name: 'Armadura', icon: 'praetorian', max: 10, per: 5, effect: 'def', unit: '% de defesa', desc: 'Escudos e couraças: mais defesa em casa e em reforços.', base: { wood: 240, clay: 300, iron: 340, crop: 90 }, sec: 600 },
    logistics: { name: 'Logística', icon: 'equites', max: 5, per: 6, effect: 'speed', unit: '% de velocidade', desc: 'Estradas e provisões: marchas e expedições mais rápidas.', base: { wood: 300, clay: 280, iron: 160, crop: 140 }, sec: 840 },
    plunder: { name: 'Pilhagem', icon: 'legionnaire', max: 5, per: 6, effect: 'carry', unit: '% de carga', desc: 'Sacos e carroças: cada soldado carrega mais saque.', base: { wood: 260, clay: 240, iron: 200, crop: 120 }, sec: 780 },
    espionage: { name: 'Espionagem', icon: 'scout', max: 5, per: 12, effect: 'spy', unit: '% de habilidade dos espiões', desc: 'Disfarces e códigos: espiões falham menos e informam melhor.', base: { wood: 200, clay: 180, iron: 120, crop: 80 }, sec: 720 },
    medicine: { name: 'Medicina', icon: 'spearman', max: 5, per: 6, effect: 'loss', unit: '% menos baixas', desc: 'Curandeiros: menos baixas em ataques e expedições.', base: { wood: 220, clay: 260, iron: 140, crop: 220 }, sec: 780 },
    cartography: { name: 'Cartografia', icon: 'nav_map', max: 5, per: 8, effect: 'adv', unit: '% de recompensa em expedições', desc: 'Mapas melhores: expedições rendem mais.', base: { wood: 280, clay: 260, iron: 180, crop: 120 }, sec: 780 },
  };
  const ORDER = ['weapons', 'armor', 'logistics', 'plunder', 'espionage', 'medicine', 'cartography'];

  const lvlOf = (tech, id) => Math.max(0, Math.min(TECHS[id] ? TECHS[id].max : 0, Math.floor(Number(tech && tech[id]) || 0)));

  TI.research = {
    TECHS,
    ORDER,
    level: lvlOf,
    // Custo para evoluir DO nível atual para o próximo
    cost(id, curLvl) {
      const t = TECHS[id];
      const L = curLvl + 1;
      const k = Math.pow(L, 1.55);
      return { wood: Math.round(t.base.wood * k), clay: Math.round(t.base.clay * k), iron: Math.round(t.base.iron * k), crop: Math.round(t.base.crop * k) };
    },
    // Tempo (s) com a Academia: cada nível além do 1 reduz 4% (mínimo 50%)
    seconds(id, curLvl, acadLvl) {
      const t = TECHS[id];
      const L = curLvl + 1;
      const speed = Math.max(0.5, 1 - Math.max(0, (acadLvl || 1) - 1) * 0.04);
      return Math.max(5, Math.round(t.sec * Math.pow(L, 1.4) * speed));
    },
    // Multiplicadores globais (1 = sem pesquisa)
    mults(tech) {
      const m = (id) => 1 + (lvlOf(tech, id) * TECHS[id].per) / 100;
      return {
        atk: m('weapons'),
        def: m('armor'),
        speed: m('logistics'),
        carry: m('plunder'),
        spy: m('espionage'),
        loss: Math.max(0.3, 1 - (lvlOf(tech, 'medicine') * TECHS.medicine.per) / 100),
        adv: m('cartography'),
      };
    },
    // Por que não pode começar? Devolve texto ou null
    blocker(id, tech, acadLvl, research, res) {
      const t = TECHS[id];
      if (!t) return 'Pesquisa desconhecida.';
      if (!acadLvl) return 'Construa a Academia.';
      const cur = lvlOf(tech, id);
      if (cur >= t.max) return 'Nível máximo.';
      if (research) return 'Já há uma pesquisa em andamento.';
      if (cur + 1 > acadLvl) return `Requer Academia Nv.${cur + 1}.`;
      const c = TI.research.cost(id, cur);
      if (res && (res.wood < c.wood || res.clay < c.clay || res.iron < c.iron || res.crop < c.crop)) return 'Recursos insuficientes.';
      return null;
    },
    // Pergaminho: reduz 2 h do tempo restante
    SCROLL_SEC: 2 * 3600,
  };
})(typeof window !== 'undefined' ? window : globalThis);

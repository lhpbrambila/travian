/* Travian Idle — missões e conquistas (funções puras) */
(function (root) {
  const TI = (root.TI = root.TI || {});

  const r = (n) => ({ wood: n, clay: n, iron: n, crop: n });

  function maxLvl(state, type) {
    let m = 0;
    for (const v of state.villages || []) for (const s of v.slots || []) if (s && s.buildingType === type) m = Math.max(m, s.level || 0);
    return m;
  }
  function fieldTotal(state) {
    let t = 0;
    for (const v of state.villages || []) for (const f of v.fields || []) t += f.level || 0;
    return t;
  }

  // cur(state) devolve o progresso atual; goal é a meta. Recompensa: mesma quantia de cada recurso.
  const DEFS = [
    // Construção e economia
    { id: 'fields8', cat: 'Economia', title: 'Lavrador', desc: 'Some 8 níveis nos campos de recursos.', goal: 8, reward: r(150), cur: fieldTotal },
    { id: 'fields30', cat: 'Economia', title: 'Fazendeiro', desc: 'Some 30 níveis nos campos de recursos.', goal: 30, reward: r(400), cur: fieldTotal },
    { id: 'fields80', cat: 'Economia', title: 'Latifundiário', desc: 'Some 80 níveis nos campos de recursos.', goal: 80, reward: r(1200), cur: fieldTotal },
    { id: 'mb3', cat: 'Economia', title: 'Administração', desc: 'Edifício Principal Nv.3.', goal: 3, reward: r(300), cur: (s) => maxLvl(s, 'main_building') },
    { id: 'mb8', cat: 'Economia', title: 'Grande Administrador', desc: 'Edifício Principal Nv.8 (libera a 4ª vaga na fila de obras).', goal: 8, reward: r(1200), cur: (s) => maxLvl(s, 'main_building') },
    { id: 'wh3', cat: 'Economia', title: 'Celeiros Cheios', desc: 'Armazém Nv.3.', goal: 3, reward: r(400), cur: (s) => maxLvl(s, 'warehouse') },
    { id: 'gr3', cat: 'Economia', title: 'Despensa Farta', desc: 'Celeiro Nv.3.', goal: 3, reward: r(400), cur: (s) => maxLvl(s, 'granary') },
    { id: 'built25', cat: 'Economia', title: 'Mestre de Obras', desc: 'Conclua 25 obras.', goal: 25, reward: r(700), cur: (s) => s.stats.built },
    // Militar
    { id: 'bar1', cat: 'Militar', title: 'Recrutamento', desc: 'Construa o Quartel.', goal: 1, reward: r(250), cur: (s) => maxLvl(s, 'barracks') },
    { id: 'wall5', cat: 'Militar', title: 'Cidade Fortificada', desc: 'Muralha Nv.5.', goal: 5, reward: r(900), cur: (s) => maxLvl(s, 'city_wall') },
    { id: 'train20', cat: 'Militar', title: 'Pequeno Exército', desc: 'Treine 20 tropas.', goal: 20, reward: r(500), cur: (s) => s.stats.trained },
    { id: 'win1', cat: 'Militar', title: 'Primeiro Sangue', desc: 'Vença 1 ataque.', goal: 1, reward: r(350), cur: (s) => s.stats.battlesWon },
    { id: 'win10', cat: 'Militar', title: 'Conquistador', desc: 'Vença 10 ataques.', goal: 10, reward: r(1500), cur: (s) => s.stats.battlesWon },
    { id: 'loot3k', cat: 'Militar', title: 'Saqueador', desc: 'Saqueie 3.000 recursos no total.', goal: 3000, reward: r(900), cur: (s) => s.stats.lootGained },
    { id: 'def3', cat: 'Militar', title: 'Muralha Viva', desc: 'Repila 3 invasões.', goal: 3, reward: r(800), cur: (s) => s.stats.defended },
    // Expansão
    { id: 'res5', cat: 'Expansão', title: 'Pioneiros', desc: 'Residência Nv.5 (libera Colonizadores).', goal: 5, reward: r(700), cur: (s) => maxLvl(s, 'residence') },
    { id: 'vil2', cat: 'Expansão', title: 'Segunda Aldeia', desc: 'Funde uma nova aldeia.', goal: 2, reward: r(1500), cur: (s) => (s.villages || []).length },
    { id: 'oasis1', cat: 'Expansão', title: 'Senhor do Oásis', desc: 'Conquiste um oásis.', goal: 1, reward: r(800), cur: (s) => (s.villages || []).reduce((n, v) => n + (v.oases || []).length, 0) },
    { id: 'ally', cat: 'Expansão', title: 'Diplomata', desc: 'Funde uma Aliança.', goal: 1, reward: r(600), cur: (s) => (s.alliance ? 1 : 0) },
    // Comércio e eventos
    { id: 'car3', cat: 'Comércio', title: 'Rota Comercial', desc: 'Envie 3 caravanas entre aldeias.', goal: 3, reward: r(450), cur: (s) => s.stats.caravansSent },
    { id: 'swap5', cat: 'Comércio', title: 'Bom Negociante', desc: 'Faça 5 trocas ou ofertas no mercado.', goal: 5, reward: r(500), cur: (s) => s.stats.swaps + s.stats.offersDone },
    // Mundo vivo (v1.9)
    { id: 'acad1', cat: 'Mundo', title: 'Estudioso', desc: 'Construa a Academia.', goal: 1, reward: r(500), cur: (s) => maxLvl(s, 'academy') },
    { id: 'tech3', cat: 'Mundo', title: 'Pesquisador', desc: 'Conclua 3 pesquisas.', goal: 3, reward: r(900), cur: (s) => s.stats.researched },
    { id: 'spy1', cat: 'Mundo', title: 'Olhos no Alvo', desc: 'Conclua 1 missão de espionagem.', goal: 1, reward: r(300), cur: (s) => s.stats.spies },
    { id: 'spy5', cat: 'Mundo', title: 'Mestre Espião', desc: 'Conclua 5 missões de espionagem.', goal: 5, reward: r(800), cur: (s) => s.stats.spies },
    { id: 'exp1', cat: 'Mundo', title: 'Aventureiro', desc: 'Vença 1 expedição.', goal: 1, reward: r(400), cur: (s) => s.stats.expWon },
    { id: 'exp10', cat: 'Mundo', title: 'Lenda das Estradas', desc: 'Vença 10 expedições.', goal: 10, reward: r(2000), cur: (s) => s.stats.expWon },
    { id: 'rein1', cat: 'Mundo', title: 'Solidariedade', desc: 'Envie reforços a outra aldeia sua.', goal: 1, reward: r(400), cur: (s) => s.stats.reinforced },
    { id: 'gift3', cat: 'Mundo', title: 'Mão Aberta', desc: 'Presenteie senhores 3 vezes.', goal: 3, reward: r(450), cur: (s) => s.stats.gifts },
    { id: 'pact1', cat: 'Mundo', title: 'Pacto Firmado', desc: 'Firme um pacto de não agressão.', goal: 1, reward: r(900), cur: (s) => s.stats.pacts },
    { id: 'oasis2', cat: 'Mundo', title: 'Dono dos Oásis', desc: 'Tenha 2 oásis conquistados.', goal: 2, reward: r(1000), cur: (s) => (s.villages || []).reduce((n, v) => n + (v.oases || []).length, 0) },
    { id: 'rel1', cat: 'Mundo', title: 'Caçador de Relíquias', desc: 'Encontre 1 relíquia nas Ruínas Antigas do mapa.', goal: 1, reward: r(1200), cur: (s) => (s.stats && s.stats.relics) || 0 },
    { id: 'rel3', cat: 'Mundo', title: 'Arqueólogo', desc: 'Encontre 3 relíquias.', goal: 3, reward: r(4000), cur: (s) => (s.stats && s.stats.relics) || 0 },
    { id: 'mkt1', cat: 'Mundo', title: 'Rota do Deserto', desc: 'Abra um Mercado do Deserto com uma comitiva.', goal: 1, reward: r(800), cur: (s) => (s.stats && s.stats.markets) || 0 },
    { id: 'ren1', cat: 'Mundo', title: 'Novo Nome', desc: 'Renomeie uma colônia.', goal: 1, reward: r(200), cur: (s) => ((s.villages || []).some((v) => v.renamed) ? 1 : 0) },
    { id: 'rank10', cat: 'Mundo', title: 'Entre os Dez', desc: 'Chegue ao top 10 do ranking.', goal: 1, reward: r(1500), cur: (s) => { const me = TI.world && TI.world.ranking(s, Date.now()).find((x) => x.you); return me && me.rank <= 10 ? 1 : 0; } },
    { id: 'rank1', cat: 'Mundo', title: 'Senhor do Mundo', desc: 'Seja o número 1 do ranking.', goal: 1, reward: r(6000), cur: (s) => { const me = TI.world && TI.world.ranking(s, Date.now()).find((x) => x.you); return me && me.rank === 1 ? 1 : 0; } },
    { id: 'ev5', cat: 'Eventos', title: 'Testemunha do Destino', desc: 'Presencie 5 eventos aleatórios.', goal: 5, reward: r(500), cur: (s) => s.stats.eventsSeen },
  ];

  TI.missions = {
    DEFS,
    // Lista completa com progresso. claimed: { id: timestamp }
    list(state) {
      const claimed = state.missionsClaimed || {};
      return DEFS.map((d) => {
        const cur = Math.max(0, Math.floor(d.cur(state) || 0));
        return { id: d.id, cat: d.cat, title: d.title, desc: d.desc, goal: d.goal, reward: d.reward, cur: Math.min(cur, d.goal), done: cur >= d.goal, claimed: !!claimed[d.id] };
      });
    },
    claimable(state) {
      return this.list(state).filter((m) => m.done && !m.claimed);
    },
    get(id) {
      return DEFS.find((d) => d.id === id) || null;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

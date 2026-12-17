/* Travian Idle — telas e ações da v1.9: pesquisa, expedições, reforços, espionagem,
   diplomacia, ranking, oásis e renomear aldeia. Recebe o "contexto" do jogo via TI.xui.init(ctx). */
(function (root) {
  const TI = (root.TI = root.TI || {});
  let X = null;
  const UNITS = ['legionnaire', 'spearman', 'praetorian', 'equites', 'scout', 'catapult'];
  const RES = ['wood', 'clay', 'iron', 'crop'];
  const GIFT_EACH = 250;

  const S = () => X.state();
  const fmt = (n) => X.fmtNum(n);
  const esc = (t) => X.esc(t);
  const maxLvl = (type) => {
    let m = 0;
    for (const v of S().villages) for (const sl of v.slots) if (sl.buildingType === type) m = Math.max(m, sl.level || 0);
    return m;
  };
  const costChips = (c, res) =>
    RES.map((r) => `<span class="px-1.5 py-0.5 rounded ${res && res[r] < c[r] ? 'bg-red-100 text-red-800' : 'bg-stone-100 text-stone-700'} font-mono text-[10px] font-bold">${fmt(c[r])} ${X.RES_NAMES[r].slice(0, 3)}</span>`).join(' ');
  const card = (inner, cls) => `<div class="p-3 rounded-xl bg-white border border-stone-200 ${cls || ''}">${inner}</div>`;
  const btn = (id, label, ok, extra, cls) =>
    `<button ${id} ${ok ? '' : 'disabled'} class="px-3 py-1.5 rounded-lg text-xs font-bold ${ok ? (cls || 'bg-amber-600 hover:bg-amber-500 text-white cursor-pointer') : 'bg-stone-200 text-stone-400 cursor-not-allowed'}" ${extra || ''}>${label}</button>`;
  const spend = (res, c) => Object.assign(res, X.subRes(res, c));
  const sumTroops = (t) => UNITS.reduce((n, u) => n + (t[u] || 0), 0);

  // ------------------------------------------------------------------ barras de sub-aba
  function milBar() {
    const s = S();
    const ui = X.ui;
    const garr = s.villages.reduce((n, v) => n + (v.garrison || []).length, 0);
    const tabs = [
      ['troops', 'Tropas', ''],
      ['research', 'Pesquisa', s.research ? '1' : ''],
      ['adv', 'Expedições', (s.expeditions || []).length ? String((s.expeditions || []).length) : ''],
      ['reinf', 'Reforços', garr ? String(garr) : ''],
    ];
    return `<div class="flex flex-wrap gap-1.5 mb-3">${tabs
      .map(([id, label, badge]) => `<button data-miltab="${id}" class="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${(ui.milTab || 'troops') === id ? 'bg-amber-600 text-white' : 'bg-stone-200 text-stone-700 hover:bg-stone-300'}">${label}${badge ? ` <span class="ml-1 px-1 rounded-full bg-stone-900/80 text-amber-300 text-[9px]">${badge}</span>` : ''}</button>`)
      .join('')}</div>`;
  }
  function allyBar() {
    const ui = X.ui;
    const pacts = Object.values(S().diplomacy || {}).filter((d) => d.status === 'pact').length;
    const tabs = [['alliance', 'Aliança', ''], ['diplomacy', 'Diplomacia', pacts ? String(pacts) : '']];
    return `<div class="flex flex-wrap gap-1.5 mb-3">${tabs
      .map(([id, label, badge]) => `<button data-allytab="${id}" class="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${(ui.allyTab || 'alliance') === id ? 'bg-sky-700 text-white' : 'bg-stone-200 text-stone-700 hover:bg-stone-300'}">${label}${badge ? ` <span class="ml-1 px-1 rounded-full bg-stone-900/80 text-amber-300 text-[9px]">${badge}</span>` : ''}</button>`)
      .join('')}</div>`;
  }

  // ------------------------------------------------------------------ Pesquisa
  function researchHtml(v, now) {
    const s = S();
    const R = TI.research;
    const acad = maxLvl('academy');
    if (!acad) {
      return card(`<div class="space-y-2 text-sm"><div class="font-bold text-stone-800">Construa a Academia para pesquisar</div>
        <p class="text-xs text-stone-600">A Academia libera sete pesquisas: Armamento, Armadura, Logística, Pilhagem, Espionagem, Medicina e Cartografia. Requisitos: Edifício Principal Nv.4 e Quartel Nv.2. Construa na aba Aldeia.</p></div>`);
    }
    const act = s.research;
    let actHtml = '<p class="text-xs text-stone-500">Nenhuma pesquisa em andamento.</p>';
    if (act) {
      const T = R.TECHS[act.id];
      const left = Math.max(0, Math.ceil((act.endsAt - now) / 1000));
      const pct = Math.min(100, Math.round(((now - act.startedAt) / Math.max(1, act.endsAt - act.startedAt)) * 100));
      actHtml = `<div class="space-y-1.5"><div class="flex justify-between text-xs"><strong>${T.name} → Nv.${act.level}</strong><span class="font-mono font-bold">${X.fmtTime(left)}</span></div>
        <div class="w-full h-2 bg-stone-200 rounded-full overflow-hidden"><div class="h-full bg-violet-500" style="width:${pct}%"></div></div>
        <div class="flex items-center justify-between gap-2"><span class="text-[11px] text-stone-500">Cada pergaminho reduz 2 h do tempo restante.</span>${btn('id="btnUseScroll"', `Usar pergaminho (${s.scrolls || 0})`, (s.scrolls || 0) > 0, '', 'bg-violet-600 hover:bg-violet-500 text-white cursor-pointer')}</div></div>`;
    }
    const rows = R.ORDER.map((id) => {
      const T = R.TECHS[id];
      const cur = R.level(s.tech, id);
      const maxed = cur >= T.max;
      const cost = maxed ? null : R.cost(id, cur);
      const sec = maxed ? 0 : R.seconds(id, cur, acad);
      const block = R.blocker(id, s.tech, acad, s.research, v.resources);
      const bar = Array.from({ length: T.max }, (_, i) => `<span class="inline-block w-2 h-2 rounded-sm ${i < cur ? 'bg-violet-500' : 'bg-stone-200'}"></span>`).join('');
      return card(`<div class="flex items-start gap-2.5">
          <div class="w-9 h-9 shrink-0 rounded-lg bg-violet-100 border border-violet-300 text-violet-900 flex items-center justify-center">${X.svgIcon(T.icon, 'w-5 h-5')}</div>
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex items-center justify-between gap-2"><span class="font-bold text-sm text-stone-800">${T.name} <span class="text-stone-500 font-semibold">Nv.${cur}/${T.max}</span></span><span class="text-[11px] font-bold text-violet-800">+${cur * T.per}${T.unit}</span></div>
            <div class="text-[11px] text-stone-600">${T.desc} Cada nível: +${T.per}${T.unit}.</div>
            <div class="flex gap-0.5">${bar}</div>
            ${maxed ? '<div class="text-[11px] font-bold text-emerald-700">Nível máximo</div>' : `<div class="flex flex-wrap items-center gap-1">${costChips(cost, v.resources)}<span class="text-[10px] text-stone-500 font-mono">${X.fmtTime(sec)}</span></div>
              <div class="flex items-center justify-between gap-2">${btn(`data-research="${id}"`, `Pesquisar Nv.${cur + 1}`, !block, '', 'bg-violet-600 hover:bg-violet-500 text-white cursor-pointer')}<span class="text-[10px] text-stone-500">${block ? esc(block) : ''}</span></div>`}
          </div></div>`);
    }).join('');
    return `<div class="space-y-3">
      ${card(`<div class="flex items-center justify-between gap-2"><h3 class="font-bold text-sm text-stone-800">Academia Nv.${acad}</h3><span class="px-2 py-0.5 rounded-full bg-violet-100 text-violet-900 text-[11px] font-bold">${s.scrolls || 0} pergaminho(s)</span></div>
        <p class="text-[11px] text-stone-500 mb-2">As pesquisas valem para todas as aldeias. O nível não pode passar do nível da Academia. Os custos saem da aldeia ativa (${esc(v.name)}).</p>${actHtml}`, 'bg-violet-50/50')}
      ${rows}</div>`;
  }

  // ------------------------------------------------------------------ seletor de tropas (compartilhado)
  function selRows(v, sel, kind) {
    return UNITS.filter((u) => (v.troops[u] || 0) > 0)
      .map((u) => {
        const c = X.UNIT_CONFIG[u];
        const have = v.troops[u] || 0;
        return `<div class="flex items-center gap-2 p-1.5 rounded-lg bg-white border border-stone-200">
          <div class="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${c.badgeBg}">${X.svgIcon(c.iconName, 'w-4 h-4')}</div>
          <div class="min-w-0 flex-1 leading-tight text-[12px] font-bold truncate">${c.name} <span class="text-stone-500 font-semibold">(${fmt(have)})</span></div>
          <button data-xzero="${kind}:${u}" class="px-1.5 py-1 rounded bg-stone-200 hover:bg-stone-300 text-[10px] font-bold cursor-pointer">0</button>
          <input data-xunit="${kind}:${u}" type="number" inputmode="numeric" min="0" max="${have}" value="${sel[u] || 0}" class="w-16 px-1.5 py-1 rounded border border-stone-300 font-mono text-xs text-right bg-white" aria-label="Quantidade de ${c.name}" />
          <button data-xmax="${kind}:${u}" class="px-1.5 py-1 rounded bg-amber-200 hover:bg-amber-300 text-[10px] font-bold cursor-pointer">Todas</button></div>`;
      })
      .join('');
  }
  const selOf = (kind) => (kind === 'adv' ? (X.ui.advSel = X.ui.advSel || {}) : (X.ui.reinfSel = X.ui.reinfSel || {}));

  // ------------------------------------------------------------------ Expedições
  function advHtml(v, now) {
    const s = S();
    const A = TI.adv;
    const cap = X.getCapacities(v);
    const slot = A.slotOf(now);
    const taken = s.advTaken[slot] || [];
    const opts = A.options(s.worldSeed, slot).filter((o) => !taken.includes(o.idx));
    const sel = TI.combat.clampSelection(selOf('adv'), v.troops);
    const pow = A.power(sel, X.UNIT_CONFIG, X.curTech().atk, X.curTech().def);
    const active = (s.expeditions || []).length;
    const maxA = A.maxActive(cap.barracksLvl);
    const nextSec = Math.max(0, Math.ceil(((slot + 1) * A.SLOT_MS - now) / 1000));
    const running = (s.expeditions || [])
      .map((e) => {
        const T = A.TYPES[e.opt.type];
        const ov = s.villages.find((x) => x.id === e.villageId);
        return `<div class="flex justify-between gap-2 text-xs"><span class="truncate">${T.name} (${A.TIERS[e.opt.tier - 1].tag}) • ${esc(ov ? ov.name : '?')} • ${sumTroops(e.troops)} tropas</span><span class="font-mono font-bold shrink-0">${X.fmtTime(Math.max(0, Math.ceil((e.endsAt - now) / 1000)))}</span></div>`;
      })
      .join('');
    const optCards = opts.length
      ? opts
          .map((o) => {
            const T = A.TYPES[o.type];
            const ch = Math.round(A.successChance(pow / o.req) * 100);
            const focus = RES.filter((r) => T.focus[r] >= 0.3).map((r) => X.RES_NAMES[r]).join(' e ') || 'todos os recursos';
            return card(`<div class="flex items-start gap-2.5">
              <div class="w-9 h-9 shrink-0 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 flex items-center justify-center">${X.svgIcon(T.icon, 'w-5 h-5')}</div>
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center justify-between gap-2"><span class="font-bold text-sm text-stone-800">${T.name}</span><span class="px-1.5 py-0.5 rounded bg-stone-100 text-[10px] font-bold">${A.TIERS[o.tier - 1].tag}</span></div>
                <div class="text-[11px] text-stone-600">${T.blurb}</div>
                <div class="grid grid-cols-2 gap-x-3 text-[11px] text-stone-700"><span>Duração: <strong>${X.fmtTime(Math.round(A.durationMs(o, X.curTech().speed) / 1000))}</strong></span><span>Exige força: <strong>${fmt(o.req)}</strong> (mín. ${fmt(A.minPower(o))})</span>
                  <span>Butim: <strong>~${fmt(o.total)}</strong> (${focus})</span><span>Pergaminho: <strong>${Math.round(T.scroll * 100)}%</strong></span></div>
                <div class="flex items-center justify-between gap-2"><span class="text-[11px]">Chance de sucesso: <strong data-chance="${o.id}" class="${ch >= 60 ? 'text-emerald-700' : ch >= 30 ? 'text-amber-700' : 'text-red-700'}">${ch}%</strong></span>
                  ${btn(`data-sendadv="${o.idx}"`, 'Enviar', pow >= A.minPower(o) && active < maxA, `data-need="${A.minPower(o)}"`, 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer')}</div>
              </div></div>`);
          })
          .join('')
      : card('<p class="text-xs text-stone-500">Você já enviou todas as aventuras desta rodada. Novas aparecem em breve.</p>');
    return `<div class="space-y-3">
      ${card(`<div class="flex items-center justify-between gap-2"><h3 class="font-bold text-sm text-stone-800">Expedições (${active}/${maxA})</h3><span class="text-[11px] text-stone-500">Novas aventuras em <strong class="font-mono">${X.fmtTime(nextSec)}</strong></span></div>
        <p class="text-[11px] text-stone-500 mb-1.5">Mande tropas de ${esc(v.name)} em aventuras. Elas ficam fora durante todo o tempo (ida e volta) e as baixas dependem da força enviada. Mais vagas simultâneas: Quartel Nv.4 e Nv.8.</p>
        ${running || '<p class="text-xs text-stone-500">Nenhuma expedição em andamento.</p>'}`, 'bg-amber-50/50')}
      ${card(`<div class="flex items-center justify-between gap-2 mb-1.5"><h3 class="font-bold text-sm text-stone-800">Tropas da expedição</h3>
        <div class="flex gap-1 text-[11px]"><button data-xall="adv" class="px-2 py-1 rounded bg-amber-200 hover:bg-amber-300 font-bold cursor-pointer">Todas</button><button data-xnone="adv" class="px-2 py-1 rounded bg-stone-200 hover:bg-stone-300 font-bold cursor-pointer">Nenhuma</button></div></div>
        <div class="space-y-1.5">${selRows(v, sel, 'adv') || '<p class="text-xs text-stone-500">Sem tropas em casa. Treine no Quartel.</p>'}</div>
        <div class="mt-2 text-[11px]">Força enviada: <strong id="advPow" class="font-mono">${fmt(pow)}</strong> <span class="text-stone-500">(média de ataque e defesa, com pesquisas)</span></div>`)}
      ${optCards}</div>`;
  }

  function refreshAdv() {
    const v = X.getActiveVillage();
    const sel = TI.combat.clampSelection(selOf('adv'), v.troops);
    const pow = TI.adv.power(sel, X.UNIT_CONFIG, X.curTech().atk, X.curTech().def);
    const el = document.getElementById('advPow');
    if (el) el.textContent = fmt(pow);
    const slot = TI.adv.slotOf(Date.now());
    const opts = TI.adv.options(S().worldSeed, slot);
    const active = (S().expeditions || []).length;
    const maxA = TI.adv.maxActive(X.getCapacities(v).barracksLvl);
    for (const o of opts) {
      const c = document.querySelector(`[data-chance="${o.id}"]`);
      if (c) {
        const ch = Math.round(TI.adv.successChance(pow / o.req) * 100);
        c.textContent = ch + '%';
        c.className = ch >= 60 ? 'text-emerald-700' : ch >= 30 ? 'text-amber-700' : 'text-red-700';
      }
      const b = document.querySelector(`[data-sendadv="${o.idx}"]`);
      if (b) b.disabled = !(pow >= TI.adv.minPower(o) && active < maxA);
    }
  }

  // ------------------------------------------------------------------ Reforços
  function reinfHtml(v, now) {
    const s = S();
    const ui = X.ui;
    const others = s.villages.filter((x) => x.id !== v.id);
    const sel = TI.combat.clampSelection(selOf('reinf'), v.troops);
    if (!ui.reinfDest || !others.some((o) => o.id === ui.reinfDest)) ui.reinfDest = others[0] ? others[0].id : '';
    const dest = others.find((o) => o.id === ui.reinfDest);
    const n = sumTroops(sel);
    const spd = TI.combat.slowestSpeed(sel, X.UNIT_CONFIG) * X.curTech().speed;
    const sec = dest && spd > 0 ? Math.max(4, Math.round((Math.max(1, Math.hypot(dest.x - v.x, dest.y - v.y)) / spd) * 3600)) : 0;
    const form = others.length
      ? card(`<h3 class="font-bold text-sm text-stone-800 mb-1">Enviar reforços de ${esc(v.name)}</h3>
          <p class="text-[11px] text-stone-500 mb-2">As tropas ficam estacionadas na aldeia de destino e somam à defesa dela (e sofrem baixas nos ataques). Você pode chamá-las de volta quando quiser.</p>
          <div class="flex items-center gap-2 mb-2 text-xs"><span class="font-bold">Destino:</span>
            <select id="reinfDest" class="flex-1 px-2 py-1.5 rounded-lg border border-stone-300 bg-white text-xs">${others.map((o) => `<option value="${o.id}" ${o.id === ui.reinfDest ? 'selected' : ''}>${esc(o.name)} (${o.x}|${o.y})</option>`).join('')}</select></div>
          <div class="space-y-1.5">${selRows(v, sel, 'reinf') || '<p class="text-xs text-stone-500">Sem tropas em casa.</p>'}</div>
          <div class="mt-2 flex items-center justify-between gap-2 text-[11px]"><span>Tropas: <strong id="reinfCount">${fmt(n)}</strong> • Viagem: <strong id="reinfTime">${n > 0 ? X.fmtTime(sec) : '—'}</strong></span>
            ${btn('id="btnSendReinf"', 'Enviar reforços', n > 0, '', 'bg-sky-700 hover:bg-sky-600 text-white cursor-pointer')}</div>`)
      : card('<p class="text-xs text-stone-600">Você precisa de ao menos duas aldeias para mandar reforços. Funde uma colônia com Colonizadores.</p>');
    const gl = s.villages
      .filter((x) => (x.garrison || []).length > 0)
      .map(
        (x) => `<div class="space-y-1"><div class="font-bold text-xs text-stone-800">Defendendo ${esc(x.name)} (${x.x}|${x.y})</div>${x.garrison
          .map(
            (g) => `<div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-stone-50 border border-stone-200 text-[11px]"><span class="min-w-0">De <strong>${esc(g.fromName)}</strong>: ${UNITS.filter((u) => g.troops[u] > 0).map((u) => `${g.troops[u]} ${X.UNIT_CONFIG[u].name}`).join(', ')}</span>
              <button data-recall="${x.id}|${g.id}" class="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-white font-bold cursor-pointer shrink-0">Chamar de volta</button></div>`
          )
          .join('')}</div>`
      )
      .join('');
    return `<div class="space-y-3">${form}${card(`<h3 class="font-bold text-sm text-stone-800 mb-1.5">Tropas estacionadas</h3>${gl || '<p class="text-xs text-stone-500">Nenhum reforço estacionado.</p>'}`)}</div>`;
  }

  // ------------------------------------------------------------------ Diplomacia
  function diploHtml(v, now) {
    const s = S();
    const W = TI.world;
    const days = W.worldDays(s, now);
    const hasAl = !!s.alliance;
    const pc = W.pactCost(s);
    const pactCostObj = { wood: pc, clay: pc, iron: pc, crop: pc };
    const peaceObj = { wood: W.PEACE_COST, clay: W.PEACE_COST, iron: W.PEACE_COST, crop: W.PEACE_COST };
    const cards = W.ALLIANCES.map((a) => {
      const st = W.stanceOf(s, a.id);
      const members = W.lords(s.worldSeed).filter((l) => l.allianceId === a.id);
      const strength = W.allianceStrength(s.worldSeed, a.id, days);
      const stTxt = st === 'pact' ? ['Pacto de não agressão', 'bg-emerald-100 text-emerald-800'] : st === 'war' ? ['Em guerra', 'bg-red-100 text-red-800'] : ['Neutra', 'bg-stone-100 text-stone-700'];
      const nxt = s.diplomacy[a.id] && s.diplomacy[a.id].nextTributeAt;
      let actions = '';
      if (st === 'neutral') {
        actions = `${btn(`data-pact="${a.id}"`, `Assinar pacto (${fmt(pc)} de cada)`, hasAl && X.canAfford(v.resources, pactCostObj), '', 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer')} ${btn(`data-war="${a.id}"`, 'Declarar guerra', true, '', 'bg-red-700 hover:bg-red-600 text-white cursor-pointer')}`;
      } else if (st === 'pact') {
        actions = btn(`data-breakpact="${a.id}"`, 'Romper pacto', true, '', 'bg-stone-700 hover:bg-stone-600 text-white cursor-pointer');
      } else {
        actions = btn(`data-peace="${a.id}"`, `Pedir paz (${fmt(W.PEACE_COST)} de cada)`, X.canAfford(v.resources, peaceObj), '', 'bg-sky-700 hover:bg-sky-600 text-white cursor-pointer');
      }
      const effect =
        st === 'pact'
          ? `Seus membros não atacam você nem podem ser atacados por você. Ajuda na defesa: até +${fmt(Math.round(strength * 0.12))} de força. Tributo a cada 8 h${nxt ? ` (próximo em ${X.fmtTime(Math.max(0, Math.ceil((nxt - now) / 1000)))})` : ''}.`
          : st === 'war'
          ? `Os membros atacam você com +20% de força, mas saquear aldeias deles rende +25%.`
          : `Sem acordos. Presentes melhoram a relação com cada senhor individualmente.`;
      const rows = members
        .map((l) => {
          const rel = W.relation(s, l);
          const lb = W.relLabel(rel);
          const P = W.PERS[l.pers];
          const gift = { wood: GIFT_EACH, clay: GIFT_EACH, iron: GIFT_EACH, crop: GIFT_EACH };
          const gain = W.giftGain(GIFT_EACH * 4, l.pers);
          return `<div class="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-stone-50 border border-stone-200 text-[11px]">
            <div class="min-w-0"><div class="font-bold text-stone-800 truncate">${esc(l.name)}</div><div class="text-stone-500">${P.label} • ${fmt(W.lordPoints(l, days))} pts • <span class="font-bold ${lb.c}">${lb.t} (${rel})</span></div></div>
            ${btn(`data-gift="${l.id}"`, `Presente +${gain}`, X.canAfford(v.resources, gift) && rel < 100, '', 'bg-amber-500 hover:bg-amber-400 text-stone-900 cursor-pointer')}</div>`;
        })
        .join('');
      return card(`<div class="flex items-start justify-between gap-2"><div><div class="font-bold text-sm text-stone-800"><span style="color:${a.color}">[${a.tag}]</span> ${a.name}</div><div class="text-[11px] text-stone-500">Aliança ${a.tone} • ${members.length} senhores • ${fmt(strength)} pontos</div></div><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${stTxt[1]}">${stTxt[0]}</span></div>
        <p class="text-[11px] text-stone-600 my-1.5">${effect}</p><div class="flex flex-wrap gap-1.5 mb-2">${actions}</div>
        <details class="text-xs" data-dopen="${a.id}" ${(X.ui.diploOpen || {})[a.id] ? 'open' : ''}><summary class="cursor-pointer font-bold text-stone-700">Senhores desta aliança (${members.length}) — presentes custam ${GIFT_EACH} de cada recurso</summary><div class="mt-1.5 space-y-1">${rows}</div></details>`);
    }).join('');
    return `<div class="space-y-3">${card(`<h3 class="font-bold text-sm text-stone-800">Diplomacia do mundo</h3><p class="text-[11px] text-stone-600">${hasAl ? 'Sua aliança pode firmar pactos e declarar guerras.' : '<strong>Funde sua própria aliança (aba Aliança) para firmar pactos.</strong> Guerras e presentes não exigem aliança.'} Atacar um senhor piora a relação com ele; senhores hostis ou em guerra com você passam a atacar suas aldeias. Presentes e pactos trazem paz.</p>`, 'bg-sky-50/50')}${cards}</div>`;
  }

  // ------------------------------------------------------------------ Ranking
  function rankingHtml(now) {
    const s = S();
    const W = TI.world;
    const rows = W.ranking(s, now);
    const me = rows.find((r) => r.you);
    const above = rows[me.rank - 2];
    const top = rows.slice(0, 12);
    if (me.rank > 12) top.push(me);
    const pers = (id) => (id ? W.PERS[id].label : 'Jogador');
    const body = top
      .map(
        (r) => `<tr class="${r.you ? 'bg-amber-100 font-bold' : 'border-t border-stone-100'}"><td class="py-1 px-2 font-mono text-stone-500">${r.rank}</td><td class="py-1 px-2 truncate">${esc(r.name)} ${r.you ? '' : `<span class="text-stone-400 text-[10px]">${pers(r.pers)}</span>`}</td><td class="py-1 px-2 text-[11px]">${r.you ? esc(r.allianceTag || '—') : `[${(W.allianceById(r.allianceId) || {}).tag}]`}</td><td class="py-1 px-2 text-right font-mono">${fmt(r.points)}</td></tr>`
      )
      .join('');
    const ar = W.allianceRanking(s, now)
      .map((r) => `<tr class="${r.you ? 'bg-sky-100 font-bold' : 'border-t border-stone-100'}"><td class="py-1 px-2 font-mono text-stone-500">${r.rank}</td><td class="py-1 px-2 truncate">[${esc(r.tag)}] ${esc(r.name)}</td><td class="py-1 px-2 text-right">${r.members}</td><td class="py-1 px-2 text-right font-mono">${fmt(r.points)}</td></tr>`)
      .join('');
    return `<div class="space-y-3">
      ${card(`<div class="flex items-center justify-between gap-2"><div><div class="text-[10px] font-bold uppercase text-stone-500">Sua posição</div><div class="font-black text-2xl text-amber-700">#${me.rank} <span class="text-sm text-stone-600 font-bold">de ${rows.length}</span></div></div>
        <div class="text-right text-xs"><div><strong class="font-mono">${fmt(me.points)}</strong> pontos</div>${above ? `<div class="text-stone-500">Faltam <strong>${fmt(Math.max(1, above.points - me.points + 1))}</strong> para passar ${esc(above.name)}</div>` : '<div class="font-bold text-emerald-700">Você lidera o mundo!</div>'}</div></div>
        <p class="text-[11px] text-stone-500 mt-1">Pontos: 1 por nível de campo e construção, +25 por aldeia extra, +12 por oásis, +6 por nível de pesquisa, +3 por vitória, +4 por expedição bem-sucedida. Os senhores NPC crescem com o tempo.</p>`)}
      ${card(`<h3 class="font-bold text-sm text-stone-800 mb-1">Ranking de jogadores</h3><table class="w-full text-xs"><thead><tr class="text-left text-stone-500 text-[10px] uppercase"><th class="px-2">#</th><th class="px-2">Senhor</th><th class="px-2">Aliança</th><th class="px-2 text-right">Pontos</th></tr></thead><tbody>${body}</tbody></table>`)}
      ${card(`<h3 class="font-bold text-sm text-stone-800 mb-1">Ranking de alianças</h3><table class="w-full text-xs"><thead><tr class="text-left text-stone-500 text-[10px] uppercase"><th class="px-2">#</th><th class="px-2">Aliança</th><th class="px-2 text-right">Membros</th><th class="px-2 text-right">Pontos</th></tr></thead><tbody>${ar}</tbody></table>`)}</div>`;
  }

  // ------------------------------------------------------------------ Oásis
  const nearCache = {};
  function nearOases(v) {
    const key = `${S().worldSeed}|${v.x},${v.y}`;
    if (nearCache[key]) return nearCache[key];
    const out = [];
    const R = 20;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = v.x + dx, y = v.y + dy;
        if (Math.abs(x) > 75 || Math.abs(y) > 75) continue;
        const d = Math.hypot(dx, dy);
        if (d > R) continue;
        const t = X.generateTile(S().worldSeed, x, y);
        if (t.type === 'oasis' && !S().villages.some((vl) => vl.x === x && vl.y === y)) out.push({ t, d });
      }
    }
    out.sort((a, b) => a.d - b.d);
    nearCache[key] = out.slice(0, 40);
    return nearCache[key];
  }
  function oasisPanelHtml() {
    const s = S();
    const v = X.getActiveVillage();
    const cap = X.getCapacities(v);
    const slots = TI.world.oasisSlots(cap.resLvl);
    const mineAll = new Set();
    for (const vl of s.villages) for (const k of vl.oases || []) mineAll.add(k);
    const mine = (v.oases || [])
      .map((k) => {
        const [x, y] = k.split(',').map(Number);
        const t = X.generateTile(s.worldSeed, x, y);
        return `<div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-teal-50 border border-teal-200 text-[11px]"><span class="min-w-0"><strong>${t.oasis ? esc(t.oasis.label) : 'Oásis'}</strong> <span class="text-stone-500">(${x}|${y})</span></span>
          <button data-abandon="${k}" class="px-2 py-1 rounded bg-stone-200 hover:bg-red-100 text-stone-800 hover:text-red-800 font-bold cursor-pointer shrink-0">Abandonar</button></div>`;
      })
      .join('');
    const near = nearOases(v)
      .filter((o) => !mineAll.has(`${o.t.x},${o.t.y}`))
      .slice(0, 6)
      .map((o) => {
        const def = Math.round((70 + o.t.oasis.wildlifeLevel * 55) * (o.t.oasis.defMult || 1));
        return `<div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-stone-200 text-[11px]"><span class="min-w-0"><strong>${esc(o.t.oasis.label)}</strong><br><span class="text-stone-500">(${o.t.x}|${o.t.y}) • ${o.d.toFixed(1)} campos • feras ~${def} de defesa</span></span>
          <button data-gooasis="${o.t.x},${o.t.y}" class="px-2 py-1 rounded bg-teal-700 hover:bg-teal-600 text-white font-bold cursor-pointer shrink-0">Ver</button></div>`;
      })
      .join('');
    return `<div class="bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-2 text-xs">
      <div class="flex items-center justify-between gap-2"><h3 class="font-bold text-sm text-stone-800">Oásis de ${esc(v.name)}</h3><span class="px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 text-[10px] font-bold">${(v.oases || []).length}/${slots} vagas</span></div>
      <p class="text-[11px] text-stone-500">Vagas por Residência: 1 base, 2 no Nv.3, 3 no Nv.6 e 4 no Nv.10. Oásis dourados (dois recursos) são raros e mais bem guardados.</p>
      ${mine || '<p class="text-stone-500">Nenhum oásis conquistado nesta aldeia.</p>'}
      <div class="font-bold text-stone-700 pt-1">Oásis livres mais próximos</div>${near || '<p class="text-stone-500">Nenhum oásis livre por perto.</p>'}</div>`;
  }

  // ------------------------------------------------------------------ Terreno (modal do mapa)
  function perceived(t, now) {
    const s = S();
    const key = `${t.x},${t.y}`;
    const it = s.intel && s.intel[key];
    const truth = X.estimateTrue(t, now);
    if (TI.world.intelFresh(it, now)) return { value: it.def, label: `≈ ${fmt(it.def)} (espiões, ${it.acc}%)`, fresh: true };
    const h = TI.world.hashSeed(`${s.worldSeed}|P|${key}|${Math.floor(now / (3 * 3600000))}`) / 4294967296;
    const val = Math.round(truth * (0.8 + 0.5 * h));
    return { value: val, label: `${fmt(Math.round(truth * 0.75))} – ${fmt(Math.round(truth * 1.3))} (estimativa)`, fresh: false };
  }
  function tileExtraHtml(t, now) {
    const s = S();
    const v = X.getActiveVillage();
    let h = '';
    if (t.type === 'barbarian' && t.lord) {
      const L = t.lord;
      const P = TI.world.PERS[L.pers];
      const AL = TI.world.allianceById(L.allianceId);
      const rel = TI.world.relation(s, L);
      const lb = TI.world.relLabel(rel);
      const st = TI.world.stanceOf(s, L.allianceId);
      h += `<div class="p-2.5 rounded-xl bg-violet-50 border border-violet-200 text-violet-950 space-y-0.5"><div class="font-bold">${esc(L.name)} <span class="text-[10px] px-1.5 py-0.5 rounded bg-violet-200">${P.label}</span></div>
        <div>[${AL.tag}] ${AL.name} • Relação: <strong class="${lb.c}">${lb.t} (${rel})</strong>${st !== 'neutral' ? ` • <strong>${st === 'pact' ? 'Pacto' : 'Guerra'}</strong>` : ''}</div><div class="text-[11px]">${P.blurb}</div></div>`;
    }
    if (t.type === 'oasis' && t.oasis) {
      const mine = s.villages.some((vl) => (vl.oases || []).includes(`${t.x},${t.y}`));
      const slots = TI.world.oasisSlots(X.getCapacities(v).resLvl);
      h += `<div class="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-950 space-y-0.5"><div><strong>Feras:</strong> ${TI.world.animalsOf(t.oasis.wildlifeLevel)} (nível ${t.oasis.wildlifeLevel})</div>
        ${t.oasis.res2 ? '<div class="font-bold text-amber-700">Oásis dourado: bônus em dois recursos!</div>' : ''}
        <div>Vagas de oásis em ${esc(v.name)}: <strong>${(v.oases || []).length}/${slots}</strong> ${mine ? '• <strong>Este oásis já é seu</strong>' : (v.oases || []).length >= slots ? '• <span class="text-red-700 font-bold">sem vaga: suba a Residência ou abandone um oásis</span>' : ''}</div></div>`;
    }
    if (t.type === 'barbarian' || t.type === 'oasis') {
      const dm0 = TI.world.distMult(Math.hypot(t.x - v.x, t.y - v.y));
      if (dm0 > 1.005) h += `<div class="px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px]">Bônus de distância: <strong>×${dm0.toFixed(2)}</strong> no saque (partindo de ${esc(v.name)}).</div>`;
      const it = s.intel && s.intel[`${t.x},${t.y}`];
      if (TI.world.intelFresh(it, now)) {
        const ageMin = Math.max(0, Math.round((now - it.at) / 60000));
        h += `<div class="p-2.5 rounded-xl bg-stone-100 border border-stone-300 text-stone-800 space-y-0.5"><div class="font-bold inline-flex items-center gap-1.5">${X.svgIcon('scout', 'w-4 h-4')}Relatório dos espiões (há ${ageMin} min)</div>
          <div>Defesa ≈ <strong>${fmt(it.def)}</strong> (precisão ${it.acc}%)${it.regen != null && t.type === 'barbarian' ? ` • recursos ${it.regen}%` : ''}</div>${it.loot ? `<div class="text-[11px]">Saque: ~${fmt(it.loot.wood)} Mad, ~${fmt(it.loot.clay)} Bar, ~${fmt(it.loot.iron)} Fer, ~${fmt(it.loot.crop)} Cer</div>` : ''}</div>`;
      }
      const sc = v.troops.scout || 0;
      const q = Math.max(1, Math.min(sc, Math.floor(Number(X.ui.spyQty) || 1)));
      const counter = TI.world.counterIntel(t);
      const esp = X.curTech().spy;
      const pr = Math.round(Math.min(0.97, 0.15 + 0.85 * ((q * esp) / (q * esp + counter))) * 100);
      const dist = Math.hypot(t.x - v.x, t.y - v.y);
      const sec = Math.max(4, Math.round((Math.max(1, dist) / (X.UNIT_CONFIG.scout.speed * X.curTech().speed)) * 3600));
      h += `<div class="p-2.5 rounded-xl bg-white border border-stone-300 space-y-1.5"><div class="font-bold text-stone-800">Espionagem</div>
        ${sc > 0 ? `<div class="flex items-center gap-2"><span>Espiões (${sc} em casa):</span><input id="spyQty" type="number" inputmode="numeric" min="1" max="${sc}" value="${q}" class="w-16 px-1.5 py-1 rounded border border-stone-300 font-mono text-xs text-right bg-white" /><span id="spyOdds" class="text-[11px] text-stone-600">sucesso ~${pr}% • ${X.fmtTime(sec)}</span></div>
          ${X.ui.spyConfirm === `${t.x},${t.y}` ? `<div id="spyConfirm" class="p-2.5 rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-950 space-y-1.5"><div class="font-semibold">Enviar ${q} espião(ões) para (${t.x}|${t.y})? Chance de sucesso ~${pr}%; viagem de ${X.fmtTime(sec)}. Espiões descobertos morrem.</div><div class="flex gap-2"><button id="btnSpyYes" class="flex-1 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-white font-bold cursor-pointer">Confirmar envio</button><button id="btnSpyNo" class="flex-1 py-2 rounded-lg bg-stone-200 hover:bg-stone-300 font-bold cursor-pointer">Cancelar</button></div></div>` : `<button id="btnSendSpy" class="w-full py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold cursor-pointer">Enviar espiões</button>`}` : '<p class="text-stone-500">Treine Espiões no Quartel para saber a defesa real antes de atacar.</p>'}</div>`;
    }
    if (t.type === 'poi' && t.poi) h += poiHtml(t, v, now);
    if (t.type === 'player_village') {
      const pv = s.villages.find((vl) => vl.x === t.x && vl.y === t.y);
      if (pv && pv.id !== v.id) h += `<button id="btnGoReinforce" data-dest="${pv.id}" class="w-full py-2.5 rounded-xl bg-sky-700 hover:bg-sky-600 text-white font-bold cursor-pointer">Enviar reforços para ${esc(pv.name)}</button>`;
    }
    return h;
  }

  // ------------------------------------------------------------------ Pontos de interesse
  const MKT = { tradeGive: 500, tradeGet: 700, tradeMax: 4, scrollCost: 600, scrollMax: 2 };
  function poiHtml(t, v, now) {
    const s = S();
    const W = TI.world;
    const P = t.poi;
    const key = `${t.x},${t.y}`;
    const dist = Math.hypot(t.x - v.x, t.y - v.y);
    const dm = W.distMult(dist);
    const cd = W.poiCooldownLeft(P, (s.pois || {})[key], now);
    const chip = (txt, c) => `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${c}">${txt}</span>`;
    if (P.kind === 'market') {
      const mk = (s.markets || {})[key];
      const open = mk && mk.until > now;
      let h = `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1"><div class="font-bold">Mercado do Deserto ${open ? chip('ABERTO', 'bg-emerald-200 text-emerald-900') : chip('FECHADO', 'bg-stone-200 text-stone-700')}</div>
        <div class="text-[11px]">Mercadores nômades com taxas melhores que as da sua cidade. Para negociar, envie uma comitiva (qualquer tropa): ao chegar, o mercado abre por ${W.POI_KINDS.market.windowH} h e a comitiva volta para casa.</div>`;
      if (open) {
        const used = mk.used || {};
        const tl = Math.max(0, MKT.tradeMax - (used.trade || 0));
        const sl = Math.max(0, MKT.scrollMax - (used.scroll || 0));
        const give = X.ui.mktGive || 'wood';
        const want = X.ui.mktWant || 'crop';
        const opts = (sel) => RES.map((r) => `<option value="${r}" ${r === sel ? 'selected' : ''}>${X.RES_NAMES[r]}</option>`).join('');
        const capW = X.getCapacities(v);
        const room = (want === 'crop' ? capW.granary : capW.warehouse) - v.resources[want] >= MKT.tradeGet;
        const okT = tl > 0 && give !== want && v.resources[give] >= MKT.tradeGive && room;
        const sc = Object.fromEntries(RES.map((r) => [r, MKT.scrollCost]));
        const okS = sl > 0 && RES.every((r) => v.resources[r] >= MKT.scrollCost);
        h += `<div class="text-[11px] font-semibold text-emerald-800">Fecha em ${X.fmtTime(Math.ceil((mk.until - now) / 1000))} • negociando com ${esc(v.name)}</div>
          <div class="p-2 rounded-lg bg-white border border-amber-200 space-y-1.5">
            <div class="font-bold text-[12px]">Troca vantajosa <span class="text-stone-500 font-semibold">(${tl} restantes)</span></div>
            <div class="flex flex-wrap items-center gap-1.5 text-[11px]"><span>Dar ${fmt(MKT.tradeGive)}</span><select id="mktGive" class="px-1.5 py-1 rounded border border-stone-300 bg-white">${opts(give)}</select><span>→ receber ${fmt(MKT.tradeGet)}</span><select id="mktWant" class="px-1.5 py-1 rounded border border-stone-300 bg-white">${opts(want)}</select>
            ${btn('id="btnMktTrade"', 'Trocar', okT)}</div></div>
          <div class="p-2 rounded-lg bg-white border border-amber-200 space-y-1.5">
            <div class="font-bold text-[12px]">Pergaminho de pesquisa (-2 h) <span class="text-stone-500 font-semibold">(${sl} restantes)</span></div>
            <div class="flex flex-wrap items-center gap-1.5">${costChips(sc, v.resources)} ${btn('id="btnMktScroll"', 'Comprar', okS)}</div></div>`;
      }
      return h + '</div>';
    }
    const st = cd === Infinity ? chip('JÁ EXPLORADA', 'bg-stone-300 text-stone-700') : cd > 0 ? chip(`reabastece em ${X.fmtTime(Math.ceil(cd / 1000))}`, 'bg-amber-200 text-amber-900') : chip('DISPONÍVEL', 'bg-emerald-200 text-emerald-900');
    const per = perceived(t, now);
    const L = P.loot;
    const e = (n) => fmt(Math.round(n * dm));
    return `<div class="p-2.5 rounded-xl ${P.kind === 'ruin' ? 'bg-violet-50 border border-violet-300 text-violet-950' : 'bg-red-50 border border-red-300 text-red-950'} space-y-1">
      <div class="font-bold">${esc(P.name)} ${st}</div>
      <div class="text-[11px]">${P.kind === 'ruin' ? 'Templo em ruínas guardado por feras e espíritos. Rende uma <strong>relíquia</strong>: +' + W.RELIC_PCT + '% de produção em todas as aldeias, para sempre. Só pode ser explorada uma vez.' : 'Fortaleza de bandidos cheia de tesouros. Defesa alta, butim enorme; reabastece ' + W.POI_KINDS.fortress.respawnH + ' h depois de saqueada.'}</div>
      <div>Defesa: <strong>${per.label}</strong></div>
      <div class="text-[11px]">Butim${dm > 1.005 ? ` (com bônus de distância ×${dm.toFixed(2)})` : ''}: ~${e(L.wood)} Mad, ~${e(L.clay)} Bar, ~${e(L.iron)} Fer, ~${e(L.crop)} Cer${P.kind === 'ruin' ? ' + 1 relíquia' : ''}</div></div>`;
  }

  // ------------------------------------------------------------------ Renomear aldeia
  function renameHtml(v) {
    const s = S();
    if (v.id === s.villages[0].id) return '';
    if (v.renamed) return `<div class="text-[11px] text-stone-500">Nome definido (renomeação única já usada).</div>`;
    return `<div class="flex flex-wrap items-center gap-2 p-2 rounded-lg bg-white border border-stone-200 text-[11px]"><span class="font-bold text-stone-700">Renomear (uma única vez):</span>
      <input id="renameIn" type="text" maxlength="24" value="${esc(X.ui.renameDraft != null ? X.ui.renameDraft : v.name)}" class="flex-1 min-w-[8rem] px-2 py-1 rounded border border-stone-300 bg-white text-xs" />
      <button id="btnRename" class="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer">Renomear</button></div>`;
  }

  // ------------------------------------------------------------------ painéis completos
  function milPanel(v, now) {
    const t = X.ui.milTab;
    return milBar() + (t === 'research' ? researchHtml(v, now) : t === 'adv' ? advHtml(v, now) : reinfHtml(v, now));
  }

  // ------------------------------------------------------------------ ações
  const done = (msg, err, snd) => {
    if (snd) X.play(snd);
    X.saveNow();
    X.setToast(msg, !!err);
  };
  function aliveTroops(v) {
    return v.troops;
  }
  function bind() {
    const s = S();
    const ui = X.ui;
    const v = X.getActiveVillage();
    const on = (sel, fn) => document.querySelectorAll(sel).forEach((el) => (el.onclick = () => fn(el)));
    document.querySelectorAll('details[data-dopen]').forEach((d) => { d.ontoggle = () => { ui.diploOpen = ui.diploOpen || {}; ui.diploOpen[d.dataset.dopen] = d.open; }; });
    on('[data-miltab]', (el) => { ui.milTab = el.dataset.miltab; X.render(); });
    on('[data-allytab]', (el) => { ui.allyTab = el.dataset.allytab; X.render(); });

    // Pesquisa
    on('[data-research]', (el) => {
      const id = el.dataset.research;
      const acad = maxLvl('academy');
      const block = TI.research.blocker(id, s.tech, acad, s.research, v.resources);
      if (block) return X.setToast(block, true);
      const cur = TI.research.level(s.tech, id);
      const cost = TI.research.cost(id, cur);
      spend(v.resources, cost);
      const sec = TI.research.seconds(id, cur, acad);
      const now = Date.now();
      s.research = { id, level: cur + 1, startedAt: now, endsAt: now + sec * 1000 };
      done(`Pesquisa iniciada: ${TI.research.TECHS[id].name} Nv.${cur + 1}`, false, 'build');
      X.render();
    });
    const mg = document.getElementById('mktGive');
    if (mg) mg.onchange = () => { ui.mktGive = mg.value; X.render(); };
    const mw = document.getElementById('mktWant');
    if (mw) mw.onchange = () => { ui.mktWant = mw.value; X.render(); };
    const marketOf = () => {
      const t = ui.inspectedTile;
      const mk = t && t.type === 'poi' ? (s.markets || {})[`${t.x},${t.y}`] : null;
      return mk && mk.until > Date.now() ? mk : null;
    };
    const btr = document.getElementById('btnMktTrade');
    if (btr) btr.onclick = () => {
      const mk = marketOf();
      if (!mk) return X.setToast('O mercado fechou.', true);
      mk.used = mk.used || {};
      const give = ui.mktGive || 'wood', want = ui.mktWant || 'crop';
      const cap = X.getCapacities(v);
      if ((mk.used.trade || 0) >= MKT.tradeMax || give === want || v.resources[give] < MKT.tradeGive) return X.setToast('Troca indisponível.', true);
      if ((want === 'crop' ? cap.granary : cap.warehouse) - v.resources[want] < MKT.tradeGet) return X.setToast('Armazém cheio: não cabe o que você receberia.', true);
      v.resources[give] -= MKT.tradeGive;
      v.resources[want] = Math.min(want === 'crop' ? cap.granary : cap.warehouse, v.resources[want] + MKT.tradeGet);
      mk.used.trade = (mk.used.trade || 0) + 1;
      s.stats.bought = (s.stats.bought || 0) + 1;
      done(`Troca feita: -${MKT.tradeGive} ${X.RES_NAMES[give]}, +${MKT.tradeGet} ${X.RES_NAMES[want]}.`, false, 'build');
      X.render();
    };
    const bsc = document.getElementById('btnMktScroll');
    if (bsc) bsc.onclick = () => {
      const mk = marketOf();
      if (!mk) return X.setToast('O mercado fechou.', true);
      mk.used = mk.used || {};
      const cost = Object.fromEntries(RES.map((r) => [r, MKT.scrollCost]));
      if ((mk.used.scroll || 0) >= MKT.scrollMax || RES.some((r) => v.resources[r] < MKT.scrollCost)) return X.setToast('Compra indisponível.', true);
      spend(v.resources, cost);
      s.scrolls = (s.scrolls || 0) + 1;
      mk.used.scroll = (mk.used.scroll || 0) + 1;
      s.stats.bought = (s.stats.bought || 0) + 1;
      done('Pergaminho de pesquisa comprado.', false, 'build');
      X.render();
    };
    const sc = document.getElementById('btnUseScroll');
    if (sc) sc.onclick = () => {
      if (!s.research || (s.scrolls || 0) < 1) return;
      s.scrolls -= 1;
      s.research.endsAt -= TI.research.SCROLL_SEC * 1000;
      done('Pergaminho usado: -2 h de pesquisa.', false, 'build');
      X.render();
    };

    // Seletores de tropas (expedição e reforço)
    document.querySelectorAll('[data-xunit]').forEach((inp) => {
      const [kind, u] = inp.dataset.xunit.split(':');
      const apply = (commit) => {
        const have = X.getActiveVillage().troops[u] || 0;
        const val = Math.max(0, Math.min(have, Math.floor(Number(inp.value) || 0)));
        selOf(kind)[u] = val;
        if (commit) inp.value = val;
        kind === 'adv' ? refreshAdv() : refreshReinf();
      };
      inp.oninput = () => apply(false);
      inp.onchange = () => apply(true);
    });
    const setAll = (kind, fn) => {
      const vv = X.getActiveVillage();
      const sel = selOf(kind);
      for (const u of UNITS) sel[u] = fn(vv.troops[u] || 0);
      X.render();
    };
    on('[data-xall]', (el) => setAll(el.dataset.xall, (n) => n));
    on('[data-xnone]', (el) => setAll(el.dataset.xnone, () => 0));
    on('[data-xmax]', (el) => { const [k, u] = el.dataset.xmax.split(':'); selOf(k)[u] = X.getActiveVillage().troops[u] || 0; X.render(); });
    on('[data-xzero]', (el) => { const [k, u] = el.dataset.xzero.split(':'); selOf(k)[u] = 0; X.render(); });

    // Expedições
    on('[data-sendadv]', (el) => {
      const now = Date.now();
      const slot = TI.adv.slotOf(now);
      const idx = Number(el.dataset.sendadv);
      const opt = TI.adv.options(s.worldSeed, slot).find((o) => o.idx === idx);
      if (!opt) return X.setToast('Esta aventura não está mais disponível.', true);
      if ((s.advTaken[slot] || []).includes(idx)) return X.setToast('Você já enviou esta aventura.', true);
      const cap = X.getCapacities(v);
      if ((s.expeditions || []).length >= TI.adv.maxActive(cap.barracksLvl)) return X.setToast('Todas as vagas de expedição estão ocupadas.', true);
      const sel = TI.combat.clampSelection(selOf('adv'), v.troops);
      const pow = TI.adv.power(sel, X.UNIT_CONFIG, X.curTech().atk, X.curTech().def);
      if (pow < TI.adv.minPower(opt)) return X.setToast('Força insuficiente para esta aventura.', true);
      const sent = X.makeTroops(sel);
      for (const u of UNITS) v.troops[u] -= sel[u];
      s.advTaken[slot] = [...(s.advTaken[slot] || []), idx];
      s.expeditions.push({ id: `e_${now}_${idx}`, opt, villageId: v.id, troops: sent, power: pow, startedAt: now, endsAt: now + TI.adv.durationMs(opt, X.curTech().speed) });
      ui.advSel = {};
      done(`Expedição enviada: ${TI.adv.TYPES[opt.type].name}.`, false, 'build');
      X.render();
    });

    // Reforços
    const dsel = document.getElementById('reinfDest');
    if (dsel) dsel.onchange = () => { ui.reinfDest = dsel.value; X.render(); };
    const bsr = document.getElementById('btnSendReinf');
    if (bsr) bsr.onclick = () => {
      const dest = s.villages.find((x) => x.id === ui.reinfDest);
      const sel = TI.combat.clampSelection(selOf('reinf'), v.troops);
      if (!dest || dest.id === v.id || sumTroops(sel) === 0) return X.setToast('Escolha o destino e as tropas.', true);
      const spd = TI.combat.slowestSpeed(sel, X.UNIT_CONFIG) * X.curTech().speed;
      const dist = Math.hypot(dest.x - v.x, dest.y - v.y);
      const travelMs = Math.max(4000, Math.round((Math.max(1, dist) / spd) * 3600000));
      const now = Date.now();
      for (const u of UNITS) v.troops[u] -= sel[u];
      s.marches.push({ id: `m_${now}_r`, originVillageId: v.id, mission: 'reinforce', targetVillageId: dest.id, targetX: dest.x, targetY: dest.y, targetName: `Reforços → ${dest.name}`, troops: X.makeTroops(sel), status: 'outgoing', departedAt: now, arrivesAt: now + travelMs, travelMs, loot: { wood: 0, clay: 0, iron: 0, crop: 0 } });
      ui.reinfSel = {};
      done(`Reforços a caminho de ${dest.name}.`, false, 'build');
      X.render();
    };
    on('[data-recall]', (el) => {
      const [vid, gid] = el.dataset.recall.split('|');
      const dest = s.villages.find((x) => x.id === vid);
      const g = dest && dest.garrison.find((x) => x.id === gid);
      if (!g) return;
      const origin = s.villages.find((x) => x.id === g.fromId);
      if (!origin) return X.setToast('A aldeia de origem não existe mais.', true);
      const spd = TI.combat.slowestSpeed(g.troops, X.UNIT_CONFIG) * X.curTech().speed;
      const dist = Math.hypot(dest.x - origin.x, dest.y - origin.y);
      const travelMs = Math.max(4000, Math.round((Math.max(1, dist) / Math.max(1, spd)) * 3600000));
      const now = Date.now();
      s.marches.push({ id: `m_${now}_b`, originVillageId: origin.id, mission: 'recall', targetX: dest.x, targetY: dest.y, targetName: `Retorno de ${dest.name}`, troops: X.makeTroops(g.troops), status: 'returning', departedAt: now, arrivesAt: now + travelMs, travelMs, loot: { wood: 0, clay: 0, iron: 0, crop: 0 } });
      dest.garrison = dest.garrison.filter((x) => x.id !== gid);
      done(`Tropas voltando para ${origin.name}.`, false, 'build');
      X.render();
    });
    const goR = document.getElementById('btnGoReinforce');
    if (goR) goR.onclick = () => { ui.inspectedTile = null; ui.tileConfirm = null; ui.tab = 'barracks'; ui.milTab = 'reinf'; ui.reinfDest = goR.dataset.dest; X.render(); };

    // Espionagem
    const sq = document.getElementById('spyQty');
    if (sq) {
      sq.oninput = () => { ui.spyQty = Math.max(1, Math.floor(Number(sq.value) || 1)); };
      sq.onchange = () => { sq.value = Math.max(1, Math.min(v.troops.scout || 1, Math.floor(Number(sq.value) || 1))); ui.spyQty = Number(sq.value); };
    }
    if (!ui.inspectedTile) ui.spyConfirm = null;
    const bs0 = document.getElementById('btnSendSpy');
    if (bs0) bs0.onclick = () => {
      if (Date.now() < (ui.modalOpenedAt || 0)) return; // evita clique "vazado" ao abrir a janela
      const t = ui.inspectedTile;
      if (!t) return;
      ui.spyConfirm = `${t.x},${t.y}`;
      ui.spyArmedAt = Date.now() + 600;
      X.render();
    };
    const bsn = document.getElementById('btnSpyNo');
    if (bsn) bsn.onclick = () => { ui.spyConfirm = null; X.render(); };
    const bs = document.getElementById('btnSpyYes');
    if (bs) bs.onclick = () => {
      if (Date.now() < (ui.spyArmedAt || 0)) return;
      const t = ui.inspectedTile;
      ui.spyConfirm = null;
      const have = v.troops.scout || 0;
      const n = Math.max(1, Math.min(have, Math.floor(Number(ui.spyQty) || 1)));
      if (!t || have < 1) return X.setToast('Sem espiões em casa.', true);
      const dist = Math.hypot(t.x - v.x, t.y - v.y);
      const travelMs = Math.max(4000, Math.round((Math.max(1, dist) / (X.UNIT_CONFIG.scout.speed * X.curTech().speed)) * 3600000));
      const now = Date.now();
      v.troops.scout -= n;
      s.marches.push({ id: `m_${now}_s`, originVillageId: v.id, mission: 'spy', targetX: t.x, targetY: t.y, targetName: `Espionagem (${t.x}|${t.y})`, troops: X.makeTroops({ scout: n }), status: 'outgoing', departedAt: now, arrivesAt: now + travelMs, travelMs, loot: { wood: 0, clay: 0, iron: 0, crop: 0 } });
      ui.inspectedTile = null;
      done(`${n} espião(ões) enviados.`, false, 'build');
      X.render();
    };

    // Diplomacia
    const needRes = (obj) => X.canAfford(v.resources, obj);
    const setRel = (allianceId, fn) => {
      for (const l of TI.world.lords(s.worldSeed)) if (l.allianceId === allianceId) s.relations[l.id] = fn(Number(s.relations[l.id]) || 0, l);
    };
    on('[data-pact]', (el) => {
      const id = el.dataset.pact;
      const c = TI.world.pactCost(s);
      const cost = { wood: c, clay: c, iron: c, crop: c };
      if (!s.alliance) return X.setToast('Funde sua aliança primeiro.', true);
      if (!needRes(cost)) return X.setToast('Recursos insuficientes.', true);
      spend(v.resources, cost);
      s.diplomacy[id] = { status: 'pact', since: Date.now(), nextTributeAt: Date.now() + 8 * 3600000 };
      setRel(id, (d, l) => Math.max(d, 25 - TI.world.PERS[l.pers].baseRel));
      s.stats.pacts++;
      done(`Pacto firmado com [${TI.world.allianceById(id).tag}]!`, false, 'victory');
      X.render();
    });
    on('[data-war]', (el) => {
      const id = el.dataset.war;
      s.diplomacy[id] = { status: 'war', since: Date.now(), nextTributeAt: 0 };
      setRel(id, (d) => Math.min(d, -30));
      done(`Guerra declarada a [${TI.world.allianceById(id).tag}]. Prepare as defesas!`, true, 'alert');
      X.render();
    });
    on('[data-breakpact]', (el) => {
      const id = el.dataset.breakpact;
      delete s.diplomacy[id];
      setRel(id, (d) => d - 20);
      done(`Pacto com [${TI.world.allianceById(id).tag}] rompido.`, true, 'defeat');
      X.render();
    });
    on('[data-peace]', (el) => {
      const id = el.dataset.peace;
      const c = TI.world.PEACE_COST;
      const cost = { wood: c, clay: c, iron: c, crop: c };
      if (!needRes(cost)) return X.setToast('Recursos insuficientes.', true);
      spend(v.resources, cost);
      delete s.diplomacy[id];
      setRel(id, (d, l) => Math.max(d, -10 - TI.world.PERS[l.pers].baseRel));
      done(`Paz restabelecida com [${TI.world.allianceById(id).tag}].`, false, 'victory');
      X.render();
    });
    on('[data-gift]', (el) => {
      const L = TI.world.lordById(s.worldSeed, el.dataset.gift);
      const cost = { wood: GIFT_EACH, clay: GIFT_EACH, iron: GIFT_EACH, crop: GIFT_EACH };
      if (!L || !needRes(cost)) return X.setToast('Recursos insuficientes.', true);
      spend(v.resources, cost);
      const gain = TI.world.giftGain(GIFT_EACH * 4, L.pers);
      s.relations[L.id] = (Number(s.relations[L.id]) || 0) + gain;
      s.stats.gifts++;
      done(`${L.short} gostou do presente (+${gain} de relação).`, false, 'build');
      X.render();
    });

    // Oásis
    on('[data-abandon]', (el) => {
      const key = el.dataset.abandon;
      v.oases = (v.oases || []).filter((k) => k !== key);
      done('Oásis abandonado.', false, 'defeat');
      X.render();
    });
    on('[data-gooasis]', (el) => {
      const [x, y] = el.dataset.gooasis.split(',').map(Number);
      ui.tab = 'map';
      ui.mapCenter = { x, y };
      ui.inspectedTile = X.generateTile(s.worldSeed, x, y);
      ui.tileConfirm = null;
      X.render();
    });

    // Renomear
    const rin = document.getElementById('renameIn');
    if (rin) rin.oninput = () => { ui.renameDraft = rin.value; };
    const rb = document.getElementById('btnRename');
    if (rb) rb.onclick = () => {
      const name = String((rin && rin.value) || '').trim().replace(/\s+/g, ' ');
      if (v.renamed || v.id === s.villages[0].id) return;
      if (name.length < 3 || name.length > 24) return X.setToast('O nome precisa ter de 3 a 24 caracteres.', true);
      const old = v.name;
      v.name = name;
      v.renamed = true;
      for (const vl of s.villages) for (const g of vl.garrison || []) if (g.fromId === v.id) g.fromName = name;
      ui.renameDraft = null;
      done(`"${old}" agora se chama "${name}".`, false, 'victory');
      X.render();
    };
  }

  function refreshReinf() {
    const v = X.getActiveVillage();
    const sel = TI.combat.clampSelection(selOf('reinf'), v.troops);
    const n = sumTroops(sel);
    const dest = S().villages.find((x) => x.id === X.ui.reinfDest);
    const spd = TI.combat.slowestSpeed(sel, X.UNIT_CONFIG) * X.curTech().speed;
    const sec = dest && spd > 0 ? Math.max(4, Math.round((Math.max(1, Math.hypot(dest.x - v.x, dest.y - v.y)) / spd) * 3600)) : 0;
    const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    set('reinfCount', fmt(n));
    set('reinfTime', n > 0 ? X.fmtTime(sec) : '—');
    const b = document.getElementById('btnSendReinf');
    if (b) b.disabled = n === 0;
  }

  TI.xui = {
    init(ctx) { X = ctx; },
    milBar, allyBar, milPanel, diploHtml, rankingHtml, oasisPanelHtml, tileExtraHtml, renameHtml, perceived, bind, aliveTroops,
    // Aldeia de reforços pode mudar o tópico do texto das marchas
    missionLabel(m) {
      return m.status === 'returning' ? 'Voltando de' : m.mission === 'settle' ? 'Colonização →' : m.mission === 'oasis' ? 'Oásis →' : m.mission === 'visit' ? 'Comitiva →' : m.mission === 'spy' ? 'Espionagem →' : m.mission === 'reinforce' ? 'Reforços →' : 'Saque →';
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

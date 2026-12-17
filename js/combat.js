/* Travian Idle — combate (funções puras, testáveis em Node) */
(function (root) {
  const TI = (root.TI = root.TI || {});

  const COMBAT_UNITS = ['legionnaire', 'spearman', 'praetorian', 'equites', 'scout', 'catapult'];

  TI.combat = {
    COMBAT_UNITS,

    // Taxa de baixas do DEFENSOR conforme a força do atacante em relação à defesa.
    // Defesa vence (r < 1): perde 0,5 × r^1,3 (ex.: atacante com 10% da defesa = 2,5%; 50% = 20%; 90% = 43%).
    // Defesa cai (r >= 1): perde de 50% a 90%. As duas curvas se encontram em 50% quando r = 1.
    defenderLossRate(atkPower, defPower) {
      const r = Math.max(0, atkPower) / Math.max(1, defPower);
      if (r < 1) return 0.5 * Math.pow(r, 1.3);
      return Math.min(0.9, 0.5 + 0.2 * (r - 1));
    },

    // Aplica a taxa às tropas em casa. Retorna { survivors, lost, totalLost }.
    applyLosses(troops, rate, unitOrder) {
      const survivors = {};
      const lost = {};
      let totalLost = 0;
      for (const u of unitOrder) {
        const have = Math.max(0, Math.floor(Number(troops[u]) || 0));
        const l = Math.min(have, Math.round(have * rate));
        survivors[u] = have - l;
        if (l > 0) lost[u] = l;
        totalLost += l;
      }
      return { survivors, lost, totalLost };
    },

    describeLosses(lost, cfg) {
      const parts = Object.keys(lost)
        .filter((u) => lost[u] > 0)
        .map((u) => `${lost[u]} ${cfg[u] ? cfg[u].name : u}`);
      return parts.length ? parts.join(', ') : 'nenhuma';
    },

    // Poder de ataque de um grupo de tropas
    attackPower(troops, cfg, bonusPct) {
      let p = 0;
      for (const u of COMBAT_UNITS) p += (Number(troops[u]) || 0) * (cfg[u] ? cfg[u].atk : 0);
      return Math.round(p * (1 + (bonusPct || 0) / 100));
    },

    carryCapacity(troops, cfg) {
      let c = 0;
      for (const u of COMBAT_UNITS) c += (Number(troops[u]) || 0) * (cfg[u] ? cfg[u].carry : 0);
      return c;
    },

    // A tropa mais lenta define a velocidade da marcha (campos por hora)
    slowestSpeed(troops, cfg) {
      let s = Infinity;
      for (const u of COMBAT_UNITS) if ((Number(troops[u]) || 0) > 0 && cfg[u]) s = Math.min(s, cfg[u].speed);
      return Number.isFinite(s) ? s : 0;
    },

    // Limita a seleção ao que existe em casa; devolve apenas inteiros >= 0
    clampSelection(sel, have) {
      const out = {};
      for (const u of COMBAT_UNITS) {
        out[u] = Math.max(0, Math.min(Math.floor(Number(have[u]) || 0), Math.floor(Number(sel && sel[u]) || 0)));
      }
      return out;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

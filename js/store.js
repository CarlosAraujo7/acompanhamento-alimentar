/*
 * Estado do app: persistência em localStorage, migração da versão antiga (plano com pontos e sequência)
 * e resumos usados pelas telas. Tudo fica só neste aparelho.
 */
(function (g) {
  'use strict';
  const U = g.U;
  const D = g.AppData;
  const E = g.Engine;
  const KEY = 'plano-emagrecer-v1';
  const BACKUP_V2 = 'plano-emagrecer-v1-backup-v2'; // cópia intacta dos dados da versão antiga
  const V = 3;
  const NUMS = ['kcal', 'p', 'c', 'f', 'fibra', 'sodio'];
  const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

  let state = null;

  function defaults() {
    const hoje = U.key();
    return {
      v: V,
      // valores neutros só para o app abrir; os reais são digitados na 1ª abertura (profile.ok)
      profile: { ok: false, nome: '', sexo: 'M', idade: 30, altura: 170, pesoInicial: 100, inicio: hoje, meta1: 90, metaFinal: 75 },
      settings: {
        apiKey: '',
        model: 'auto',
        tema: 'auto',
        abre: '11:00', // janela de comer: a partir de quando costuma comer…
        fecha: '21:30', // …e quando a cozinha fecha
        atividade: 1.2,
        kcalRef: 0, // 0 = referência automática
        evitarCafeina: false,
        refriZero: true,
        cortes: [],
        cortesOutros: '',
        sobreMim: '',
        falar: false,
        notif: false,
        pet: true, // mostrar o bichinho
        visto: {},
      },
      // log = tudo o que você comeu: [{ id, t, criado, src, titulo, itens:[...], kcal, p, c, f, fibra, sodio, tags, ia }]
      log: [],
      weights: [],
      chat: [],
      notified: {},
      // bichinho (js/pet.js): o crescimento máximo e as conquistas ficam guardados porque nunca voltam
      pet: { nome: '', cor: 'salvia', nascido: 0, xpMax: 0, estagioVisto: 0, conquistas: {} },
    };
  }

  function deepMerge(base, extra) {
    for (const k of Object.keys(extra || {})) {
      const a = base[k];
      const b = extra[k];
      if (b === undefined) continue;
      if (b && typeof b === 'object' && !Array.isArray(b) && a && typeof a === 'object' && !Array.isArray(a)) deepMerge(a, b);
      else base[k] = b;
    }
    return base;
  }

  // ===========================================================================
  // Entradas (o que você comeu)
  // ===========================================================================
  const round1 = (v) => Math.round(v * 10) / 10;
  const pos = (v, max) => U.clamp(Number(v) || 0, 0, max);

  function cleanItem(i) {
    i = i && typeof i === 'object' ? i : {};
    return {
      nome: String(i.nome || '').trim().slice(0, 80),
      qtd: String(i.qtd || '').trim().slice(0, 40),
      kcal: Math.round(pos(i.kcal, 5000)),
      p: round1(pos(i.p, 400)),
      c: round1(pos(i.c, 600)),
      f: round1(pos(i.f, 400)),
      fibra: round1(pos(i.fibra, 150)),
      sodio: Math.round(pos(i.sodio, 20000)),
      obs: String(i.obs || '').trim().slice(0, 160),
    };
  }

  /** Recalcula os totais da entrada pelos itens (ou mantém os números dados, se não houver itens). */
  function totals(e, x) {
    if (e.itens.length) for (const k of NUMS) e[k] = e.itens.reduce((a, i) => a + (i[k] || 0), 0);
    else for (const k of NUMS) e[k] = pos(x[k], 20000);
    e.kcal = Math.round(e.kcal);
    e.sodio = Math.round(e.sodio);
    for (const k of ['p', 'c', 'f', 'fibra']) e[k] = round1(e[k]);
  }

  /** Etiquetas de conteúdo que indicam uma restrição sua (completam as "corte:x" que a IA ou você marcam). */
  const TAG_CORTE = { ultraprocessado: 'ultra', frito: 'fritura', alcool: 'alcool', doce: 'doce', bebida_calorica: 'refri' };
  function autoCortes(tags) {
    const out = new Set(tags || []);
    for (const t of tags || []) if (TAG_CORTE[t]) out.add('corte:' + TAG_CORTE[t]);
    return [...out];
  }

  function makeEntry(x) {
    x = x && typeof x === 'object' ? x : {};
    const itens = (Array.isArray(x.itens) ? x.itens : []).map(cleanItem).filter((i) => i.nome || i.kcal);
    const e = {
      id: x.id || U.uid(),
      t: Number.isFinite(Number(x.t)) && Number(x.t) > 0 ? Number(x.t) : Date.now(),
      criado: Number(x.criado) || Date.now(),
      src: ['voz', 'foto', 'texto', 'manual', 'migrado'].includes(x.src) ? x.src : 'texto',
      titulo: String(x.titulo || '').trim().slice(0, 80),
      itens,
      tags: [...new Set((Array.isArray(x.tags) ? x.tags : []).map(String))],
      ia: x.ia && typeof x.ia === 'object' ? x.ia : null,
    };
    totals(e, x);
    // proteína e sal julgados pela conta, quando os números existem (o registro manual só tem calorias)
    if (e.p + e.c + e.f > 0) e.tags = E.deriveTags(e);
    if (!e.titulo) e.titulo = itens.map((i) => i.nome).filter(Boolean).slice(0, 3).join(', ') || 'Refeição';
    return e;
  }

  const sortLog = () => state.log.sort((a, b) => a.t - b.t);
  const findEntry = (id) => state.log.find((e) => e.id === id) || null;
  function take(id) {
    const e = findEntry(id);
    if (e) state.log = state.log.filter((x) => x !== e);
    return e;
  }

  /**
   * Grava entradas revisadas (e o peso, se você falou). replace = id de uma entrada que está sendo editada.
   * Devolve um recibo para o botão Desfazer.
   */
  function commit({ entries = [], peso = 0, replace = null } = {}) {
    const rec = { added: [], removed: [], peso: null };
    if (replace) {
      const old = take(replace);
      if (old) rec.removed.push(old);
    }
    for (const x of entries) {
      const e = makeEntry(x);
      state.log.push(e);
      rec.added.push(e.id);
    }
    if (peso > 0) rec.peso = setWeight(U.key(), peso);
    sortLog();
    save();
    return rec;
  }

  function remove(id) {
    const e = take(id);
    save();
    return { added: [], removed: e ? [e] : [], peso: null };
  }

  function undo(rec) {
    if (!rec) return;
    state.log = state.log.filter((e) => !rec.added.includes(e.id));
    for (const e of rec.removed) if (!findEntry(e.id)) state.log.push(e);
    if (rec.peso) undoWeight(rec.peso);
    sortLog();
    save();
  }

  // ===========================================================================
  // Motor: referência, situação agora, plano de cada refeição
  // ===========================================================================
  function ref() {
    const w = currentWeight();
    return E.reference(state.profile, w ? w.kg : state.profile.pesoInicial, state.settings);
  }

  function cfg() {
    const s = state.settings;
    return { abre: s.abre, fecha: s.fecha, ref: ref().ref, evitarCafeina: !!s.evitarCafeina, refriZero: !!s.refriZero };
  }

  const status = (now = Date.now()) => E.status(state.log, cfg(), now);
  const planOf = (entry) => E.planOf(state.log, entry, cfg());
  const today = () => E.dayOf(Date.now());
  const dayEntries = (k) => E.ofDay(state.log, k);
  const daySummary = (k) => E.daySummary(state.log, k);

  // ===========================================================================
  // Restrições ("cortes")
  // ===========================================================================
  /** Restrições escolhidas por você, na ordem da lista (a "outros" é o texto livre dos ajustes). */
  function cortesList() {
    const set = state.settings;
    const out = D.CORTES.filter((c) => set.cortes.includes(c.id));
    const outros = String(set.cortesOutros || '').trim();
    if (outros) out.push({ id: 'outros', nome: outros, ex: 'escrito por você' });
    return out;
  }

  /**
   * Restrições que esta entrada furou (só as que você escolheu): as marcadas ("corte:x"), as que vêm das
   * características (ultraprocessado → Ultraprocessados, frito → Frituras…) e "madrugada", pelo horário.
   */
  function corteHits(entry, c = cfg()) {
    const mine = new Set(cortesList().map((x) => x.id));
    const out = new Set();
    for (const t of autoCortes(entry.tags)) if (t.startsWith('corte:') && mine.has(t.slice(6))) out.add(t.slice(6));
    if (mine.has('madrugada') && E.afterClose(entry, c)) out.add('madrugada');
    return [...out];
  }

  function cortesOfDay(k, c = cfg()) {
    const out = new Set();
    for (const e of dayEntries(k)) for (const id of corteHits(e, c)) out.add(id);
    return out;
  }

  // ===========================================================================
  // Semana
  // ===========================================================================
  /** Resumo dos últimos n dias alimentares até endK (as médias não contam o dia de hoje, que ainda não acabou). */
  function weekStats(endK = today(), n = 7) {
    const c = cfg();
    const hoje = today();
    const days = [];
    for (let i = n - 1; i >= 0; i--) {
      const k = U.addDays(endK, -i);
      const s = daySummary(k);
      s.noite = E.nightFast(state.log, k);
      s.cortes = cortesOfDay(k, c);
      s.hoje = k === hoje;
      days.push(s);
    }
    let base = days.filter((d) => d.refeicoes > 0 && !d.hoje);
    if (!base.length) base = days.filter((d) => d.refeicoes > 0);
    const avg = (arr, f) => (arr.length ? arr.reduce((a, d) => a + f(d), 0) / arr.length : null);
    const noites = days.filter((d) => d.noite != null);
    const cortes = cortesList().map((x) => ({ ...x, dias: days.filter((d) => d.cortes.has(x.id)).length }));
    return {
      days,
      ref: c.ref,
      registrados: days.filter((d) => d.entradas > 0).length,
      kcal: avg(base, (d) => d.kcal),
      p: avg(base, (d) => d.p),
      refeicoes: avg(base, (d) => d.refeicoes),
      noite: avg(noites, (d) => d.noite),
      perto: base.filter((d) => d.kcal <= c.ref * 1.1).length,
      base: base.length,
      cortes,
    };
  }

  // ===========================================================================
  // Peso
  // ===========================================================================
  function syncSeed() {
    let e = state.weights.find((w) => w.inicial);
    if (!e) {
      e = { id: 'inicio', inicial: true };
      state.weights.push(e);
    }
    e.date = state.profile.inicio;
    e.kg = state.profile.pesoInicial;
  }

  function weightsSorted() {
    return state.weights
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.inicial ? -1 : b.inicial ? 1 : 0));
  }
  const currentWeight = () => {
    const w = weightsSorted();
    return w[w.length - 1];
  };
  const bmi = (kg) => kg / Math.pow(state.profile.altura / 100, 2);

  /** Média móvel de 7 dias (suaviza oscilação de água). */
  function ma7(k) {
    const lo = U.addDays(k, -6);
    const a = weightsSorted().filter((w) => w.date >= lo && w.date <= k);
    return a.length ? a.reduce((s, w) => s + w.kg, 0) / a.length : null;
  }

  /** Pesagens das últimas 4 semanas como [dia, kg] (dia contado da primeira pesagem). */
  function trendPoints() {
    const w = weightsSorted();
    if (!w.length) return [];
    const lo = U.addDays(w[w.length - 1].date, -28);
    return w.filter((x) => x.date >= lo).map((x) => [U.diffDays(w[0].date, x.date), x.kg]);
  }
  /** Quantos dias de pesagem a tendência cobre (no começo é muita água: só a partir de ~2 semanas dá para projetar). */
  function trendDays() {
    const pts = trendPoints();
    return pts.length ? pts[pts.length - 1][0] - pts[0][0] : 0;
  }
  /** Tendência em kg/semana (regressão linear das últimas 4 semanas), ou null com pouco dado. */
  function trend() {
    const pts = trendPoints();
    if (pts.length < 3 || pts[pts.length - 1][0] - pts[0][0] < 6) return null;
    const n = pts.length;
    const mx = pts.reduce((s, q) => s + q[0], 0) / n;
    const my = pts.reduce((s, q) => s + q[1], 0) / n;
    const den = pts.reduce((s, q) => s + (q[0] - mx) ** 2, 0);
    return den ? (pts.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0) / den) * 7 : null;
  }

  /** Grava o peso do dia (substitui o do mesmo dia). Devolve o necessário para desfazer. */
  function setWeight(k, kg, cintura) {
    const same = state.weights.find((w) => w.date === k && !w.inicial);
    if (same) {
      const r = { id: same.id, prev: same.kg, prevC: same.cintura, novo: false };
      same.kg = kg;
      if (cintura !== undefined) same.cintura = cintura;
      return r;
    }
    const w = { id: U.uid(), date: k, kg, cintura: cintura == null ? null : cintura };
    state.weights.push(w);
    return { id: w.id, prev: null, novo: true };
  }

  function undoWeight(r) {
    if (r.novo) state.weights = state.weights.filter((w) => w.id !== r.id);
    else {
      const w = state.weights.find((q) => q.id === r.id);
      if (w) {
        w.kg = r.prev;
        if (r.prevC !== undefined) w.cintura = r.prevC;
      }
    }
  }

  function removeWeight(id) {
    state.weights = state.weights.filter((w) => w.id !== id || w.inicial);
    save();
  }

  // ===========================================================================
  // Bichinho
  // ===========================================================================
  let rev = 0; // muda a cada gravação: o bichinho só refaz a conta quando os dados mudam
  let petCache = null;
  let petNews = [];

  /**
   * O bichinho agora (conta em js/pet.js). Guarda o que nunca volta: o maior crescimento, o estágio já
   * comemorado e as conquistas. O que for novidade (estágio novo, conquista) fica em takePetNews() para a tela avisar.
   */
  function pet(now = Date.now()) {
    const P = g.Pet;
    const c = cfg();
    const key = [rev, c.abre, c.fecha, c.ref, Math.floor(now / (5 * E.MIN))].join('|');
    if (!petCache || petCache.key !== key) {
      const mine = cortesList();
      petCache = {
        key,
        evs: P.eventos({
          log: state.log, cfg: c, desde: state.pet.nascido, now, weights: state.weights,
          hits: (e) => corteHits(e, c), temCortes: mine.some((x) => x.id !== 'madrugada'),
        }),
      };
    }
    const p = P.calc({ log: state.log, cfg: c, weights: state.weights, profile: state.profile, pet: state.pet, now }, petCache.evs);
    const pt = state.pet;
    let changed = false;
    if (p.xpMax > pt.xpMax) {
      pt.xpMax = p.xpMax;
      changed = true;
    }
    if (p.estagio.i > pt.estagioVisto) {
      petNews.push({ tipo: 'estagio', estagio: p.estagio });
      pt.estagioVisto = p.estagio.i;
      changed = true;
    }
    if (p.novas.length) {
      for (const id of p.novas) pt.conquistas[id] = now;
      petNews.push({ tipo: 'conquistas', ids: p.novas.slice() });
      changed = true;
    }
    if (changed) save();
    return p;
  }

  function takePetNews() {
    const out = petNews;
    petNews = [];
    return out;
  }

  // ===========================================================================
  // Migração da versão 2 (plano fixo, pontos e sequência)
  // ===========================================================================
  // Tabela da versão antiga, só para converter refeições que eram "marcadas no plano": [nome, kcal, P, C, G]
  const OLD = {
    r1: { nome: 'Café da manhã', hora: '10:30', ops: [['Omelete + tapioca', 456, 29, 34, 21], ['Cuscuz com ovos', 442, 28, 32, 21], ['Tapioca de atum', 444, 46, 34, 12], ['Cuscuz com frango', 453, 47, 31, 15], ['Pão carioca com ovos', 456, 33, 36, 18], ['Sem carboidrato: iogurte + ovos', 430, 49, 17, 18]] },
    r2: { nome: 'Almoço', hora: '13:30', ops: [['Frango grelhado', 488, 54, 42, 10], ['Carne moída (patinho)', 511, 49, 42, 15], ['Peixe grelhado', 508, 58, 42, 10], ['Frango com arroz', 503, 55, 45, 9], ['Sem carboidrato: frango + ovo', 476, 60, 22, 14]] },
    r3: { nome: 'Lanche da tarde', hora: '16:30', ops: [['Iogurte proteico', 246, 32, 26, 2], ['Atum com palitos', 239, 34, 10, 6], ['Ovos e claras', 202, 21, 5, 10], ['Frango desfiado', 227, 39, 8, 4]] },
    r4: { nome: 'Jantar', hora: '19:30', ops: [['Frango + legumes', 401, 54, 22, 9], ['Peixe + legumes', 421, 58, 22, 9], ['Carne + legumes', 424, 49, 22, 14], ['Omelete + legumes', 442, 34, 24, 21]] },
    r5: { nome: 'Ceia', hora: '21:30', ops: [['Iogurte com canela', 70, 7, 10, 0], ['Claras cozidas', 51, 11, 1, 0], ['Gelatina zero', 10, 2, 0, 0]] },
  };
  const OLD_ORDER = ['r1', 'r2', 'r3', 'r4', 'r5'];

  const isV2 = (o) => !!o && typeof o === 'object' && !Array.isArray(o.log) && !!o.days && typeof o.days === 'object';

  /** A opção que a versão antiga mostrava naquele dia (escolhida, ou a do rodízio). */
  function oldOption(k, id, md, p0, s0) {
    const ops = OLD[id].ops;
    if (Number.isInteger(md.opt) && ops[md.opt]) return ops[md.opt];
    let pool = ops.map((_, i) => i);
    if (s0.lowcarb) {
      const sc = pool.filter((i) => /^Sem carboidrato/.test(ops[i][0]));
      if (sc.length) pool = sc;
    }
    const n = U.diffDays(p0.inicio || k, k) + OLD_ORDER.indexOf(id) * 2;
    return ops[pool[((n % pool.length) + pool.length) % pool.length]];
  }

  function fromV2(old) {
    const p0 = old.profile || {};
    const s0 = old.settings || {};
    const hor = s0.horarios || {};
    const hm = (v) => (HM.test(String(v || '')) ? String(v) : null);
    const out = {
      v: V,
      profile: { ok: !!p0.ok, nome: p0.nome, idade: p0.idade, altura: p0.altura, pesoInicial: p0.pesoInicial, inicio: p0.inicio, meta1: p0.meta1, metaFinal: p0.metaFinal },
      settings: {
        apiKey: s0.apiKey || '',
        model: s0.model || 'auto',
        tema: s0.tema === 'claro' ? 'claro' : !s0.tema || s0.tema === 'auto' ? 'auto' : 'escuro',
        abre: hm(hor.r1) || '11:00',
        fecha: hm(s0.cozinhaFecha) || '22:00',
        // o plano antigo cortava café, refri comum, doce, fritura, fast-food, álcool e comer depois da cozinha fechar
        evitarCafeina: true,
        refriZero: true,
        cortes: ['refri', 'doce', 'fritura', 'delivery', 'alcool', 'madrugada'],
        sobreMim: s0.sobreMim || '',
        falar: !!s0.falar,
        notif: !!s0.notif,
        visto: { novidades: false },
      },
      log: [],
      weights: Array.isArray(old.weights) ? old.weights.filter((w) => w && Number(w.kg) > 0 && w.date) : [],
      chat: [],
      notified: {},
    };
    const add = (x) => out.log.push(makeEntry({ ...x, src: 'migrado' }));
    const days = old.days || {};
    for (const k of Object.keys(days).sort()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const d = days[k] || {};
      const foods = Array.isArray(d.foods) ? d.foods : [];
      const slotTime = (id) => hm(hor[id]) || (OLD[id] && OLD[id].hora) || '18:00';
      // horário real quando ele é do mesmo dia; senão, o horário da refeição no plano antigo
      const when = (ts, id) => (Number.isFinite(ts) && E.dayOf(ts) === k ? ts : E.at(k, slotTime(id)));

      // comidas contadas por voz/texto: as gravadas juntas na mesma refeição viram uma entrada
      const groups = new Map();
      for (const f of foods) {
        if (!f || !f.nome) continue;
        const key = `${f.meal}|${f.ts}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(f);
      }
      for (const list of groups.values()) {
        const f0 = list[0];
        add({
          t: when(f0.ts, f0.meal),
          criado: f0.ts,
          itens: list.map((f) => ({ nome: f.nome, kcal: f.kcal, p: f.p, c: f.c, f: f.f, obs: f.obs || f.motivo || '' })),
        });
      }
      // refeições marcadas no plano (sem nada contado naquela refeição)
      for (const [id, md] of Object.entries(d.meals || {})) {
        if (!md || !md.done || !OLD[id] || foods.some((f) => f && f.meal === id)) continue;
        const o = oldOption(k, id, md, p0, s0);
        add({ t: when(md.at, id), titulo: `${OLD[id].nome}: ${o[0]}`, itens: [{ nome: o[0], kcal: o[1], p: o[2], c: o[3], f: o[4] }] });
      }
      // extras digitados à mão (a versão antiga não guardava o horário)
      (Array.isArray(d.extras) ? d.extras : []).forEach((x, i) => {
        if (!x || !(x.kcal > 0)) return;
        add({ t: E.at(k, '18:00') + i * E.MIN, titulo: x.label || 'Extra', itens: [{ nome: x.label || 'Extra', kcal: x.kcal }] });
      });
    }
    out.log.sort((a, b) => a.t - b.t);
    return out;
  }

  // ===========================================================================
  // Carregar, salvar, backup
  // ===========================================================================
  function cleanPet(x) {
    const P = g.Pet;
    const pt = x && typeof x === 'object' ? x : {};
    const cq = pt.conquistas && typeof pt.conquistas === 'object' && !Array.isArray(pt.conquistas) ? pt.conquistas : {};
    const conquistas = {};
    for (const [id, t] of Object.entries(cq)) if (!P || P.CONQUISTAS.some((q) => q.id === id)) conquistas[id] = Number(t) || Date.now();
    return {
      nome: String(pt.nome || '').trim().slice(0, 24),
      cor: !P || P.CORES.some((c) => c.id === pt.cor) ? pt.cor || 'salvia' : 'salvia',
      nascido: Number(pt.nascido) > 0 ? Number(pt.nascido) : Date.now(),
      xpMax: Math.max(0, Number(pt.xpMax) || 0),
      estagioVisto: Math.max(0, Math.floor(Number(pt.estagioVisto) || 0)),
      conquistas,
    };
  }

  function normalize(data) {
    const base = defaults();
    deepMerge(base, data || {});
    const s = base.settings;
    if (!s.model || D.MODELS_MORTOS.includes(s.model)) s.model = 'auto';
    if (!HM.test(s.abre)) s.abre = '11:00';
    if (!HM.test(s.fecha)) s.fecha = '21:30';
    if (!['auto', 'claro', 'escuro'].includes(s.tema)) s.tema = 'auto';
    s.cortes = (Array.isArray(s.cortes) ? s.cortes : []).filter((id) => D.CORTES.some((c) => c.id === id));
    if (!s.visto || typeof s.visto !== 'object') s.visto = {};
    base.log = (Array.isArray(base.log) ? base.log : []).filter((e) => e && Number(e.t) > 0).map((e) => makeEntry(e));
    base.log.sort((a, b) => a.t - b.t);
    base.weights = (Array.isArray(base.weights) ? base.weights : []).filter((w) => w && Number(w.kg) > 0 && w.date);
    base.chat = (Array.isArray(base.chat) ? base.chat : []).slice(-60);
    if (!base.notified || typeof base.notified !== 'object') base.notified = {};
    base.pet = cleanPet(base.pet);
    base.v = V;
    return base;
  }

  function load() {
    let raw = null;
    let data = null;
    try {
      raw = localStorage.getItem(KEY);
      if (raw) data = JSON.parse(raw);
    } catch (e) {
      console.warn('Estado salvo ilegível; começando do zero.', e);
    }
    let migrated = false;
    if (isV2(data)) {
      try {
        if (!localStorage.getItem(BACKUP_V2)) localStorage.setItem(BACKUP_V2, raw);
      } catch (e) {
        /* sem espaço: segue sem a cópia */
      }
      data = fromV2(data);
      migrated = true;
    }
    state = normalize(data);
    syncSeed();
    if (migrated) save();
    return state;
  }

  function save() {
    rev++;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Não foi possível salvar.', e);
    }
  }

  function exportJSON() {
    const copy = JSON.parse(JSON.stringify(state));
    copy.settings.apiKey = ''; // a chave nunca vai para o arquivo de backup
    delete copy.chat;
    return JSON.stringify(copy, null, 2);
  }

  /** Aceita backup desta versão ou da antiga (que é convertido). A chave do aparelho é mantida. */
  function importJSON(text) {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !data.profile || !Array.isArray(data.weights) || !(Array.isArray(data.log) || isV2(data))) {
      throw new Error('Arquivo de backup inválido.');
    }
    const keepKey = state.settings.apiKey;
    state = normalize(isV2(data) ? fromV2(data) : data);
    if (!state.settings.apiKey) state.settings.apiKey = keepKey;
    syncSeed();
    save();
  }

  /** Cópia dos dados da versão antiga (sem a chave), se existir. */
  function oldBackup() {
    try {
      const raw = localStorage.getItem(BACKUP_V2);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o.settings) o.settings.apiKey = '';
      delete o.chat;
      return JSON.stringify(o, null, 2);
    } catch (e) {
      return null;
    }
  }

  function reset() {
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(BACKUP_V2);
    } catch (e) {
      /* ignore */
    }
  }

  g.Store = {
    KEY, BACKUP_V2,
    load, save, reset, exportJSON, importJSON, oldBackup, syncSeed, fromV2, normalize, makeEntry,
    get state() { return state; },
    commit, remove, undo, findEntry, autoCortes, TAG_CORTE,
    ref, cfg, status, planOf, today, dayEntries, daySummary,
    cortesList, corteHits, cortesOfDay, weekStats,
    weightsSorted, currentWeight, bmi, ma7, trend, trendDays, setWeight, removeWeight,
    pet, takePetNews,
  };
})(typeof window !== 'undefined' ? window : globalThis);

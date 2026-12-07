/*
 * Bichinho do "E agora?": cresce com o uso e ganha (ou perde) energia conforme o plano é seguido.
 * Só funções puras (sem DOM, sem localStorage): testadas em tests/pet.test.js. O desenho fica em js/petui.js.
 *
 * Duas medidas, separadas de propósito:
 *  - crescimento: soma com registros e planos cumpridos e NUNCA diminui (o estágio não volta atrás);
 *  - energia (0–100): só os últimos dias contam (meia-vida de 36 h). Deslize derruba, plano cumprido levanta,
 *    e em 1–2 dias bons ele se recupera. Não existe sequência, nem dia que "zera".
 * Segurança: ele não ganha nada com jejum acima de 16 h nem com dia de pouquíssima comida, e nunca morre.
 */
(function (g) {
  'use strict';
  const U = g.U;
  const E = g.Engine;
  const { MIN, H } = E;
  const DAY = 24 * H;

  const BASE = 55; // energia sem nada recente
  const MEIA_VIDA = 36 * H;
  const JANELA = 6 * DAY; // acontecimentos mais velhos que isso não mexem mais na energia
  const SEM_NOTICIAS = 30 * H; // sem registro há tanto tempo: "com saudade" (sem perder energia por isso)
  const TOL_FECHA = 15 * MIN; // sobremesa às 21:35 com a cozinha fechando às 21:30 ainda não é "madrugada"
  const MAX_REG_DIA = 6; // registros que contam crescimento por dia
  const MAX_BOM_DIA = 3; // refeições com proteína ou vegetais que contam por dia
  const MAX_CORTE_DIA = 2; // restrições furadas que contam por dia

  /** Cada acontecimento: h = energia, xp = crescimento (nunca negativo: errar não faz o bichinho encolher). */
  const EVENTOS = {
    registro: { h: 1, xp: 4 },
    esperou: { h: 6, xp: 5 },
    noite: { h: 10, xp: 8 },
    noite_curta: { h: 3, xp: 3 },
    longo: { h: 0, xp: 0 },
    beliscou: { h: -3, xp: 0 },
    furou: { h: -10, xp: 0 },
    cedo: { h: -5, xp: 0 },
    madrugada: { h: -12, xp: 0 },
    proteina: { h: 2, xp: 1 },
    vegetais: { h: 2, xp: 1 },
    pesado: { h: -4, xp: 0 },
    corte: { h: -5, xp: 0 },
    dia_cozinha: { h: 4, xp: 3 },
    dia_limpo: { h: 4, xp: 3 },
    dia_equilibrado: { h: 3, xp: 2 },
    dia_exagero: { h: -5, xp: 0 },
    pesou: { h: 0, xp: 3 },
  };
  const TIMING = new Set(['esperou', 'noite', 'noite_curta', 'longo', 'beliscou', 'furou', 'cedo', 'madrugada']);
  const DESLIZES = new Set(['beliscou', 'furou', 'cedo', 'madrugada']);
  const CUMPRIU = new Set(['esperou', 'noite']);

  const ESTAGIOS = [
    { id: 'semente', nome: 'Semente', xp: 0 },
    { id: 'broto', nome: 'Broto', xp: 30 },
    { id: 'muda', nome: 'Muda', xp: 200 },
    { id: 'ramo', nome: 'Ramo', xp: 600 },
    { id: 'botao', nome: 'Botão', xp: 1300 },
    { id: 'flor', nome: 'Flor', xp: 2600 },
  ];

  // do maior para o menor (nomes neutros: o bichinho não tem gênero)
  const HUMORES = [
    { id: 'radiante', nome: 'Radiante', min: 80 },
    { id: 'bem', nome: 'Bem', min: 60 },
    { id: 'ok', nome: 'Em paz', min: 40 },
    { id: 'cansado', nome: 'Pouca energia', min: 20 },
    { id: 'abatido', nome: 'Sem energia', min: 0 },
  ];

  const CORES = [
    { id: 'salvia', nome: 'Sálvia' },
    { id: 'terracota', nome: 'Terracota' },
    { id: 'mostarda', nome: 'Mostarda' },
    { id: 'ardosia', nome: 'Ardósia' },
    { id: 'lavanda', nome: 'Lavanda' },
    { id: 'rosa', nome: 'Rosa antigo' },
  ];

  /** Conquistas: contam o total, nunca sequência. Depois de ganha, uma conquista não some. */
  const CONQUISTAS = [
    { id: 'primeiro', ic: 'plus', nome: 'Primeiro registro', desc: 'Contou a primeira refeição.', ok: (c) => c.registro >= 1 },
    { id: 'espera1', ic: 'clock', nome: 'Primeira espera', desc: 'Esperou o tempo do plano até a próxima refeição.', ok: (c) => c.esperou >= 1 },
    { id: 'noite1', ic: 'moon', nome: 'Primeira noite', desc: 'Fechou a cozinha e cumpriu o jejum da noite.', ok: (c) => c.noite >= 1 },
    { id: 'honesto', ic: 'check', nome: 'Sem esconder', desc: 'Registrou um deslize. Contar o que deu errado também é seguir o plano.', ok: (c) => c.deslize >= 1 },
    { id: 'volta', ic: 'volta', nome: 'De volta ao plano', desc: 'Depois de um deslize, esperou certinho o plano seguinte.', ok: (c) => c.volta >= 1 },
    { id: 'proteina10', ic: 'fork', nome: 'Time da proteína', desc: '10 refeições com boa proteína.', ok: (c) => c.proteina >= 10 },
    { id: 'verde10', ic: 'leaf', nome: 'Prato colorido', desc: '10 refeições com vegetais.', ok: (c) => c.vegetais >= 10 },
    { id: 'espera10', ic: 'clock', nome: '10 esperas', desc: 'Esperou o tempo do plano 10 vezes, em qualquer ordem.', ok: (c) => c.esperou >= 10 },
    { id: 'noite7', ic: 'moon', nome: '7 noites', desc: '7 jejuns da noite cumpridos. Não precisa ser seguido.', ok: (c) => c.noite >= 7 },
    { id: 'limpo5', ic: 'lock', nome: '5 dias sem furar', desc: '5 dias sem furar nenhuma restrição, em qualquer ordem.', ok: (c) => c.dia_limpo >= 5 },
    { id: 'pesou4', ic: 'scale', nome: 'De olho na balança', desc: 'Registrou o peso em 4 dias diferentes.', ok: (c) => c.pesou >= 4 },
    { id: 'kg1', ic: 'down', nome: 'Primeiro quilo', desc: 'A média da última semana ficou 1 kg abaixo do peso inicial.', ok: (c) => c.perdido >= 1 },
    { id: 'espera50', ic: 'clock', nome: '50 esperas', desc: 'Esperou o tempo do plano 50 vezes.', ok: (c) => c.esperou >= 50 },
    { id: 'noite30', ic: 'moon', nome: '30 noites', desc: '30 jejuns da noite cumpridos.', ok: (c) => c.noite >= 30 },
    { id: 'kg5', ic: 'down', nome: '5 kg', desc: 'A média da última semana ficou 5 kg abaixo do peso inicial.', ok: (c) => c.perdido >= 5 },
    { id: 'meta1', ic: 'spark', nome: 'Primeira meta', desc: 'A média da última semana chegou na sua primeira meta de peso.', ok: (c) => c.meta1 },
    { id: 'kg10', ic: 'down', nome: '10 kg', desc: 'A média da última semana ficou 10 kg abaixo do peso inicial.', ok: (c) => c.perdido >= 10 },
  ];

  // ===========================================================================
  // Acontecimentos
  // ===========================================================================
  /**
   * O que aconteceu desde que o bichinho nasceu, em ordem.
   * x = { log, cfg, desde, now, hits(entrada) → ids das restrições furadas, temCortes, weights }
   * Cada um: { tipo, t, k (dia alimentar), h, xp, det (detalhe para o texto), id (da entrada) }.
   */
  function eventos({ log = [], cfg, desde = 0, now = Date.now(), hits = () => [], temCortes = false, weights = [] }) {
    const out = [];
    const add = (tipo, t, k, det = '', id = null) => out.push({ tipo, t, k, h: EVENTOS[tipo].h, xp: EVENTOS[tipo].xp, det, id });
    const entries = log.filter((e) => e.t <= now + 5 * MIN).sort((a, b) => a.t - b.t);
    // o plano encadeado precisa do histórico inteiro, mesmo o de antes do bichinho nascer
    const { meals, plans: ps } = E.plans(entries, cfg);
    const tarde = (e) => e.t >= E.windowOf(E.dayOf(e.t), cfg).close + TOL_FECHA;
    const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);

    // sentadas: o que vem a até 1 h da garfada anterior é a mesma refeição (a regra do motor)
    const sits = [];
    meals.forEach((e, i) => {
      if (i > 0 && E.sittingOf(meals, i).n > 1) {
        const s = sits[sits.length - 1];
        s.i1 = i;
        s.kcal += e.kcal || 0;
      } else sits.push({ i0: i, i1: i, kcal: e.kcal || 0 });
    });

    const regDia = new Map();
    const bomDia = new Map();
    sits.forEach((s, si) => {
      const parts = meals.slice(s.i0, s.i1 + 1);
      const first = parts[0];
      const last = parts[parts.length - 1];
      const k = E.dayOf(first.t);
      // 1) registrar conta crescimento, inclusive (principalmente) quando é um deslize
      for (const e of parts) {
        const kd = E.dayOf(e.t);
        if (e.t >= desde && (regDia.get(kd) || 0) < MAX_REG_DIA) {
          bump(regDia, kd);
          add('registro', e.t, kd, '', e.id);
        }
      }
      // 2) horário: esperou o plano da refeição anterior?
      if (first.t >= desde) {
        if (tarde(first)) add('madrugada', first.t, k, U.hhmm(first.t), first.id);
        else if (si > 0) {
          const prevI = sits[si - 1].i1;
          const plan = ps[prevI];
          const gap = first.t - meals[prevI].t;
          if (gap > (E.MAX_FAST_H + 1) * H) {
            // jejum longo demais (ou registro esquecido): nunca vale ponto
            if (gap <= 30 * H) add('longo', first.t, k, U.fmtMs(gap), first.id);
          } else if (first.t >= plan.ate - (plan.overnight ? 30 : 60) * MIN) {
            add(plan.overnight ? 'noite' : 'esperou', first.t, k, plan.overnight ? U.fmtMs(gap) : U.hhmm(plan.ate), first.id);
          } else if (plan.overnight) {
            add(gap >= E.MIN_NIGHT_H * H ? 'noite_curta' : 'cedo', first.t, k, U.fmtMs(gap), first.id);
          } else add(s.kcal < 250 ? 'beliscou' : 'furou', first.t, k, U.hhmm(plan.ate), first.id);
        }
        // parte da refeição já com a cozinha fechada (sobremesa tardia)
        const late = !tarde(first) && parts.find(tarde);
        if (late) add('madrugada', late.t, E.dayOf(late.t), U.hhmm(late.t), late.id);
      }
      // 3) o que tinha no prato
      if (last.t >= desde) {
        const tags = new Set(parts.flatMap((e) => e.tags || []));
        for (const [tag, tipo] of [['boa_proteina', 'proteina'], ['com_vegetais', 'vegetais']]) {
          if (tags.has(tag) && (bomDia.get(k) || 0) < MAX_BOM_DIA) {
            bump(bomDia, k);
            add(tipo, last.t, k, '', last.id);
          }
        }
        if (s.kcal >= 1100) add('pesado', last.t, k, `~${Math.round(s.kcal).toLocaleString('pt-BR')} kcal`, last.id);
      }
    });

    // 4) restrições: uma vez por restrição por dia (comer com a cozinha fechada já conta acima)
    const corteDia = new Map();
    for (const e of entries) {
      if (e.t < desde) continue;
      const kd = E.dayOf(e.t);
      for (const id of hits(e)) {
        if (id === 'madrugada') continue;
        const set = corteDia.get(kd) || new Set();
        if (set.has(id) || set.size >= MAX_CORTE_DIA) continue;
        set.add(id);
        corteDia.set(kd, set);
        add('corte', e.t, kd, id, e.id);
      }
    }

    // 5) dias que já acabaram (com pelo menos 2 refeições registradas; dia sem registro não conta para nada)
    const hoje = E.dayOf(now);
    const doDia = new Map();
    for (const e of entries) {
      if (e.t < desde) continue;
      const kd = E.dayOf(e.t);
      if (!doDia.has(kd)) doDia.set(kd, []);
      doDia.get(kd).push(e);
    }
    for (const [kd, list] of doDia) {
      if (kd >= hoje) continue;
      const ms = list.filter(E.isMeal);
      if (ms.length < 2) continue;
      const fim = E.at(U.addDays(kd, 1), `${U.pad(E.DAY_START_H)}:00`) - 1; // último instante do dia alimentar
      const kcal = ms.reduce((a, e) => a + (e.kcal || 0), 0);
      const r = kcal / cfg.ref;
      if (!ms.some(tarde)) add('dia_cozinha', fim, kd);
      if (temCortes && !list.some((e) => hits(e).some((id) => id !== 'madrugada'))) add('dia_limpo', fim, kd);
      // abaixo de 60% da referência não ganha nada: comer pouco demais não é meta
      if (r >= 0.6 && r <= 1.1) add('dia_equilibrado', fim, kd, `~${Math.round(kcal).toLocaleString('pt-BR')} kcal`);
      else if (r > 1.35) add('dia_exagero', fim, kd, `~${Math.round(kcal).toLocaleString('pt-BR')} kcal`);
    }

    // 6) peso (uma vez por dia)
    const nasceu = U.key(new Date(desde));
    const hojeCal = U.key(new Date(now));
    const pesados = new Set();
    for (const w of weights) {
      if (!w || w.inicial || !w.date || !(w.kg > 0) || w.date < nasceu || w.date > hojeCal || pesados.has(w.date)) continue;
      pesados.add(w.date);
      add('pesou', U.clamp(E.at(w.date, '12:00'), desde, now), w.date, U.num(w.kg));
    }

    return out.sort((a, b) => a.t - b.t);
  }

  // ===========================================================================
  // Medidas
  // ===========================================================================
  /** Estágio pelo crescimento (o maior já alcançado). */
  function estagioOf(xp) {
    let i = 0;
    while (i + 1 < ESTAGIOS.length && xp >= ESTAGIOS[i + 1].xp) i++;
    const atual = ESTAGIOS[i];
    const prox = ESTAGIOS[i + 1] || null;
    return { ...atual, i, prox, pct: prox ? (xp - atual.xp) / (prox.xp - atual.xp) : 1, falta: prox ? prox.xp - xp : 0 };
  }

  /** Energia agora: base + acontecimentos recentes, cada um valendo metade a cada 36 h. */
  function energiaOf(evs, now) {
    let s = 0;
    for (const ev of evs) {
      if (!ev.h || ev.t > now + 5 * MIN) continue;
      const age = Math.max(0, now - ev.t);
      if (age > JANELA) continue;
      s += ev.h * Math.pow(0.5, age / MEIA_VIDA);
    }
    return Math.round(U.clamp(BASE + s, 3, 100));
  }

  const humorOf = (energia) => HUMORES.find((x) => energia >= x.min);

  /** Totais para as conquistas. volta = plano cumprido logo depois de um deslize. */
  function contagem(evs) {
    const c = { deslize: 0, volta: 0 };
    let ultimo = null;
    for (const ev of evs) {
      c[ev.tipo] = (c[ev.tipo] || 0) + 1;
      if (DESLIZES.has(ev.tipo)) c.deslize++;
      if (TIMING.has(ev.tipo)) {
        if (CUMPRIU.has(ev.tipo) && DESLIZES.has(ultimo)) c.volta++;
        ultimo = ev.tipo;
      }
    }
    return c;
  }

  /** Quanto a média da última semana de pesagens está abaixo do peso inicial (para as conquistas de peso). */
  function pesoInfo(weights, profile) {
    const ws = (weights || []).filter((w) => w && w.kg > 0 && w.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    if (!ws.length || !(profile.pesoInicial > 0)) return { perdido: 0, meta1: false };
    const lo = U.addDays(ws[ws.length - 1].date, -6);
    const win = ws.filter((w) => w.date >= lo);
    const media = win.reduce((a, w) => a + w.kg, 0) / win.length;
    return {
      perdido: Math.round((profile.pesoInicial - media) * 10) / 10,
      meta1: profile.meta1 > 0 && profile.meta1 < profile.pesoInicial && media <= profile.meta1,
    };
  }

  /**
   * Estado do bichinho agora.
   * x = { log, cfg, weights, profile, pet: { nascido, xpMax, conquistas }, hits, temCortes, now }; evs = eventos já calculados.
   * novas = conquistas que acabaram de ser ganhas (quem chama guarda em pet.conquistas).
   */
  function calc(x, evs = null) {
    const now = x.now || Date.now();
    const pet = x.pet || {};
    const desde = pet.nascido || now;
    evs = evs || eventos({ ...x, desde, now });
    const xp = evs.reduce((a, ev) => a + ev.xp, 0);
    const xpMax = Math.max(xp, pet.xpMax || 0);
    const energia = energiaOf(evs, now);
    const c = { ...contagem(evs), ...pesoInfo(x.weights, x.profile || {}) };
    const tem = pet.conquistas || {};
    let ultimo = desde;
    for (const e of x.log || []) if (e.t <= now && e.t > ultimo) ultimo = e.t;
    return {
      xp,
      xpMax,
      estagio: estagioOf(xpMax),
      energia,
      humor: humorOf(energia),
      eventos: evs,
      recentes: evs.filter((ev) => ev.tipo !== 'registro' && ev.t <= now && now - ev.t <= 3 * DAY).reverse(),
      contagem: c,
      conquistas: CONQUISTAS.map((q) => ({ id: q.id, ic: q.ic, nome: q.nome, desc: q.desc, em: tem[q.id] || (q.ok(c) ? now : null) })),
      novas: CONQUISTAS.filter((q) => !tem[q.id] && q.ok(c)).map((q) => q.id),
      semNoticias: now - ultimo > SEM_NOTICIAS,
      nascido: desde,
    };
  }

  // ===========================================================================
  // O que ele diz
  // ===========================================================================
  /** Dorme com a cozinha fechada, à noite (de manhã ele acorda e espera a janela abrir). */
  function dormindo(st, now = Date.now()) {
    if (!st) return false;
    const h = new Date(now).getHours();
    return (st.modo === 'fechada' || st.modo === 'manha') && (h >= 21 || h < 7);
  }

  // reação ao que acabou de acontecer (d = { det, ate })
  const REACOES = {
    madrugada: () => ['Comer com a cozinha fechada me tira energia. Amanhã a gente recomeça na janela.'],
    furou: (d) => (d.ate ? [`Tudo bem, acontece. O plano já se ajustou: próxima refeição ${d.ate}.`, `Contar o deslize já ajuda. Espera até ${d.ate} comigo?`] : ['Tudo bem, acontece. O próximo plano é uma chance nova.']),
    cedo: () => ['Quebrou a noite mais cedo. Sem drama: agora vale o plano novo.'],
    beliscou: (d) => [d.ate ? `Beliscada anotada. Não zera nada: seguimos até ${d.ate}.` : 'Beliscada anotada. Não zera nada.'],
    longo: () => ['Mais de 16 h sem comer não me deixa mais forte. Coma com calma agora, tá?'],
    noite: (d) => [`Jejum da noite de ${d.det} cumprido. Acordei com as folhas pra cima!`, 'Noite cumprida. Bom dia pra nós dois!'],
    esperou: () => ['Você esperou certinho. Senti a diferença!', 'Plano cumprido! Fiquei mais forte.'],
    noite_curta: () => ['12 h de jejum à noite: bom! Se der, amanhã espere a janela abrir.'],
    corte: () => ['Furou uma restrição, e foi bom ter contado. A próxima escolha é nova.'],
    pesado: () => ["Refeição pesada: um copo d'água e uma volta curta ajudam nós dois."],
    proteina: () => ['Proteína! Isso me deixa forte (e segura a fome).'],
    vegetais: () => ['Verde no prato: minhas folhas agradecem.'],
    pesou: () => ['Peso anotado. O que conta é a média da semana, não um dia.'],
    registro: () => ['Anotado! Cada registro me ajuda a crescer.'],
  };
  const PRIORIDADE = Object.keys(REACOES);

  const HUMOR_FALAS = {
    radiante: ['Tô radiante! Olha essas folhas.', 'Nunca estive tão bem. Valeu!'],
    bem: ['Tô bem! Prato de verdade, sentado, e eu fico melhor ainda.', 'Tô bem. Bora manter o ritmo, sem pressa.'],
    ok: ['Tô em paz. Um plano cumprido e eu ganho energia.', 'Tudo certo por aqui. Cada espera me deixa mais forte.'],
    cansado: ['Tô com pouca energia… esperar o próximo plano me anima.', 'Um dia no plano e eu me recupero. Bora?'],
    abatido: ['Tô sem energia, mas me recupero rápido: um dia no plano e eu volto.', 'Preciso de um dia tranquilo: água, comida de verdade e cozinha fechada à noite.'],
  };

  /**
   * A fala de agora. p = calc(...), st = Engine.status(...). Reage ao último acontecimento (até 90 min);
   * senão fala da situação. Troca de frase no máximo a cada 3 h, para não ficar piscando.
   */
  function fala(p, st, now = Date.now(), nome = '') {
    const turno = Math.floor(now / (3 * H));
    const pick = (arr, seed = turno) => arr[Math.abs(seed) % arr.length];
    const emJejum = st && st.ate && st.modo !== 'liberado';
    const ate = emJejum ? U.whenLabel(st.ate, now) : '';

    // 1) o que acabou de acontecer: o grupo mais recente, pelo mais importante
    const recentes = p.eventos.filter((ev) => ev.t <= now + 5 * MIN && now - ev.t <= 90 * MIN);
    if (recentes.length) {
      const tmax = recentes[recentes.length - 1].t;
      const grupo = recentes.filter((ev) => tmax - ev.t <= 2 * MIN);
      const ev = PRIORIDADE.map((tipo) => grupo.find((x) => x.tipo === tipo)).find(Boolean);
      if (ev) return pick(REACOES[ev.tipo]({ det: ev.det, ate }), Math.floor(ev.t / MIN));
    }
    if (dormindo(st, now)) return pick([`Zzz… cozinha fechada. A gente come de novo ${ate || 'amanhã'}.`, 'Zzz… durmo melhor de barriga tranquila.']);
    if (p.semNoticias) return 'Senti sua falta! Conta o que comeu que eu me animo.';
    if (p.estagio.i === 0 && !p.eventos.length) {
      return `Oi! ${nome ? `Sou ${nome}. ` : ''}Ainda sou uma semente: cada refeição registrada me faz crescer.`;
    }
    const baixo = p.humor.id === 'cansado' || p.humor.id === 'abatido';
    if (st && st.modo === 'jejum') {
      const falta = U.fmtMs(Math.max(0, st.ate - now));
      if (st.ate - now <= 30 * MIN) return pick([`Falta pouquinho: ${falta}.`, `Quase lá: ${falta}.`]);
      if (baixo) return `Esperar até ${ate} comigo me ajuda a recuperar a energia.`;
      return pick([`Tô esperando com você: faltam ${falta}.`, `Um chá ou um copo d'água ajuda a esperar. Faltam ${falta}.`, `Vontade vem em onda e passa. Faltam ${falta}.`]);
    }
    if (st && st.modo === 'manha') return `Bom dia! A primeira refeição é a partir de ${U.hhmm(st.ate)}. Água primeiro?`;
    if (st && st.modo === 'fechada') return `Cozinha fechada: a gente come de novo ${ate}. Um chá ajuda.`;
    if (st && st.modo === 'liberado' && st.ate && st.ate - now <= 90 * MIN) {
      return `A cozinha fecha às ${U.hhmm(st.ate)}. Se for jantar, a hora é agora.`;
    }
    return pick(HUMOR_FALAS[p.humor.id]);
  }

  /** Texto de um acontecimento para a lista "o que me fez bem e mal". */
  function texto(ev, nomeCorte = (id) => id) {
    const d = ev.det;
    switch (ev.tipo) {
      case 'registro': return 'Registrou uma refeição';
      case 'esperou': return `Esperou o plano (até ${d})`;
      case 'noite': return `Jejum da noite de ${d}`;
      case 'noite_curta': return `Jejum da noite de ${d}, antes da janela abrir`;
      case 'longo': return `${d} sem comer: passou de 16 h, não conta`;
      case 'beliscou': return `Beliscou no meio do jejum (a próxima era às ${d})`;
      case 'furou': return `Comeu no meio do jejum (a próxima era às ${d})`;
      case 'cedo': return `Quebrou o jejum da noite com ${d}`;
      case 'madrugada': return `Comeu às ${d}, com a cozinha fechada`;
      case 'proteina': return 'Refeição com boa proteína';
      case 'vegetais': return 'Refeição com vegetais';
      case 'pesado': return `Refeição pesada (${d})`;
      case 'corte': return `Furou: ${nomeCorte(d)}`;
      case 'dia_cozinha': return 'Cozinha fechada no horário o dia todo';
      case 'dia_limpo': return 'Dia sem furar restrição';
      case 'dia_equilibrado': return `Dia perto da referência (${d})`;
      case 'dia_exagero': return `Dia bem acima da referência (${d})`;
      case 'pesou': return `Pesou: ${d} kg`;
      default: return ev.tipo;
    }
  }

  /** Uma linha para o coach. */
  const resumo = (p, nome) => `${nome || 'bichinho'}: estágio ${p.estagio.nome}, energia ${p.energia}/100 (${p.humor.nome.toLowerCase()})`;

  g.Pet = {
    BASE, MEIA_VIDA, SEM_NOTICIAS, EVENTOS, ESTAGIOS, HUMORES, CORES, CONQUISTAS,
    eventos, estagioOf, energiaOf, humorOf, contagem, pesoInfo, calc, dormindo, fala, texto, resumo,
  };
})(typeof window !== 'undefined' ? window : globalThis);

/*
 * Motor do "E agora?". Funciona sem internet e sem IA.
 * A partir do que você comeu (calorias, horário e características da refeição), decide:
 *   - quanto tempo esperar até a próxima refeição, e se a cozinha fecha por hoje;
 *   - o que fazer agora (água, caminhada, chá…);
 *   - o que comer na próxima refeição.
 * Só funções puras (sem DOM, sem localStorage): testadas no Node em tests/engine.test.js.
 *
 * Entrada típica: entries = [{ t: ms, kcal, p, c, f, sodio, tags: [...] }], cfg = { abre, fecha, ref, evitarCafeina, refriZero }.
 */
(function (g) {
  'use strict';
  const U = g.U;
  const D = g.AppData;

  const MIN = 60 * 1000;
  const H = 60 * MIN;
  const DAY_START_H = 4; // o dia alimentar vira às 4h: o lanche da madrugada conta para a noite anterior
  const ZERO_KCAL = 40; // abaixo disto não quebra o jejum (café puro, chá, refri zero, gelatina zero)
  const MAX_FAST_H = 16; // o app nunca sugere jejum maior que isto
  const MIN_NIGHT_H = 12; // jejum noturno mínimo depois que a cozinha fecha
  const SITTING_MIN = 60; // o que se come até 1 h depois da garfada anterior é a mesma refeição (segundo prato, sobremesa)

  const TIERS = [
    { id: 'zero', max: ZERO_KCAL, nome: 'Não quebra o jejum', gapH: 0 },
    { id: 'beliscada', max: 250, nome: 'Beliscada', gapH: 3 },
    { id: 'normal', max: 650, nome: 'Refeição normal', gapH: 4 },
    { id: 'cheia', max: 1100, nome: 'Refeição cheia', gapH: 6 },
    { id: 'pesada', max: Infinity, nome: 'Refeição pesada', gapH: 8 },
  ];
  const tierOf = (kcal) => TIERS.find((t) => (kcal || 0) < t.max);
  const isMeal = (e) => (e.kcal || 0) >= ZERO_KCAL;
  const byTime = (a, b) => a.t - b.t;
  const has = (e, tag) => !!(e && e.tags && e.tags.includes(tag));
  const big = (tier) => tier.id === 'cheia' || tier.id === 'pesada';

  /** Dia alimentar ("AAAA-MM-DD") de um instante: o dia vira às 4h da manhã. */
  const dayOf = (t) => U.key(new Date(t - DAY_START_H * H));

  /** Instante (ms) de "HH:MM" no dia "AAAA-MM-DD" (hora local). */
  function at(k, hhmm) {
    const [y, m, d] = k.split('-').map(Number);
    const [h, mi] = String(hhmm || '00:00').split(':').map(Number);
    return new Date(y, m - 1, d, h || 0, mi || 0, 0, 0).getTime();
  }

  /** Janela de comer do dia alimentar k: { open, close }. Fechar depois da meia-noite cai no dia seguinte. */
  function windowOf(k, cfg) {
    const open = at(k, cfg.abre);
    let close = at(k, cfg.fecha);
    if (close <= open) close = at(U.addDays(k, 1), cfg.fecha);
    return { open, close };
  }

  // ===========================================================================
  // Referência de calorias (informativa) e de proteína
  // ===========================================================================
  /**
   * Gasto estimado (Mifflin-St Jeor × fator de atividade) e a referência diária para emagrecer:
   * ~600 kcal abaixo do gasto (déficit moderado), com piso de segurança. kcalRef > 0 nos ajustes manda.
   */
  function reference(profile, kg, settings) {
    const sexo = profile.sexo === 'F' ? -161 : 5;
    const bmr = 10 * kg + 6.25 * profile.altura - 5 * profile.idade + sexo;
    const tdee = bmr * (settings.atividade || 1.2);
    const piso = profile.sexo === 'F' ? 1300 : 1500;
    const auto = Math.max(piso, Math.round((tdee - 600) / 50) * 50);
    const ref = settings.kcalRef > 0 ? Math.round(settings.kcalRef) : auto;
    // proteína: ~1,3 g por kg do peso-meta (protege músculo e segura a fome)
    const prot = Math.round(U.clamp(1.3 * (profile.metaFinal || kg), 70, 170) / 5) * 5;
    return { bmr: Math.round(bmr), tdee: Math.round(tdee), ref, auto, lo: ref - 150, hi: ref + 150, prot };
  }

  // ===========================================================================
  // Plano depois de cada refeição
  // ===========================================================================
  /**
   * A refeição de que meals[i] faz parte: soma as entradas logo antes dela, cada uma a até 1 h da seguinte
   * (no máximo 2 h ao todo). Ex.: 3 miojos às 14:11 + um pão às 14:30 = uma refeição só, contada a partir das 14:30.
   */
  function sittingOf(meals, i) {
    const e = meals[i];
    let kcal = e.kcal || 0;
    let desde = e.t;
    let j = i - 1;
    while (j >= 0 && meals[j + 1].t - meals[j].t <= SITTING_MIN * MIN && e.t - meals[j].t <= 2 * H) {
      kcal += meals[j].kcal || 0;
      desde = meals[j].t;
      j--;
    }
    return { kcal, desde, n: i - j };
  }

  /**
   * Plano depois da refeição meals[i]. meals = só refeições (kcal ≥ 40), em ordem; prev = plano da anterior.
   * Regras (todas explicadas no Guia):
   *  1. o tamanho define a espera: beliscada 3 h, normal 4 h, cheia 6 h, pesada 8 h;
   *     o que vem até 1 h depois (segundo prato, sobremesa) soma: é a mesma refeição;
   *  2. beliscada no meio de um jejum não zera o relógio: só garante 2 h até comer de novo;
   *     e comer de novo no meio do jejum nunca adianta a próxima refeição;
   *  3. se a próxima cairia depois da cozinha fechar (ou comeu depois de fechar, ou o dia já passou muito
   *     da referência), a cozinha fecha: jejum noturno entre 12 e 16 h até a janela de amanhã;
   *  4. exceção: se o dia ainda está leve (ou fechar agora faria o jejum acabar de madrugada), marca um
   *     jantar leve antes de fechar — fome demais à noite costuma virar exagero.
   */
  function planAfter(meals, i, cfg, prev) {
    const e = meals[i];
    const k = dayOf(e.t);
    let dayKcal = 0; // em ordem: as refeições do mesmo dia estão logo antes desta
    for (let j = i; j >= 0 && dayOf(meals[j].t) === k; j--) dayKcal += meals[j].kcal;
    const sit = sittingOf(meals, i);
    const tier = tierOf(sit.kcal);
    const { close } = windowOf(k, cfg);
    const nextOpen = windowOf(U.addDays(k, 1), cfg).open;
    const lastCall = close - 30 * MIN; // depois disto, melhor não começar outra refeição
    const ratio = dayKcal / cfg.ref;
    // overnight: a cozinha fechou (amanhã é dia novo, então a próxima não precisa ser "leve")
    // kcal = só esta entrada; kcalJunto = a refeição inteira (junto = quantas entradas, desde = a primeira garfada)
    const out = (ate, overnight, leve, motivo) => ({
      t: e.t, k, kcal: Math.round(e.kcal), kcalJunto: Math.round(sit.kcal), junto: sit.n, desde: sit.desde,
      ate, gapH: (ate - e.t) / H, tier, overnight, leve: !overnight && leve, motivo,
      dayKcal: Math.round(dayKcal), ratio, restante: Math.round(cfg.ref - dayKcal), close, nextOpen,
    });

    let ate = e.t + tier.gapH * H;
    let motivo = 'tamanho';
    const emJejum = !!prev && prev.ate > e.t;
    if (emJejum && sit.n === 1 && tier.id === 'beliscada') {
      ate = Math.max(prev.ate, e.t + 2 * H);
      motivo = 'beliscada';
      // já estava no jejum da noite: a beliscada não estica a noite
      if (prev.overnight) return out(ate, true, false, motivo);
    } else if (emJejum && prev.ate > ate) {
      // comeu de novo no meio do jejum: a próxima refeição continua onde estava, nunca adianta
      ate = prev.ate;
      motivo = 'no_jejum';
    }
    const leve = ratio >= 0.8 || tier.id === 'pesada';
    const late = e.t >= close - 15 * MIN;
    const dayFull = ratio >= 1.25 && ate >= at(k, '17:00');
    if (!late && !dayFull && ate <= lastCall) return out(ate, false, leve, motivo);

    // a próxima não cabe hoje: a cozinha fecha…
    const nightEnd = U.clamp(nextOpen, e.t + MIN_NIGHT_H * H, e.t + MAX_FAST_H * H);
    // …a menos que o dia esteja leve, ou que fechar agora faça o jejum "acabar" de madrugada (antes das 6h):
    // aí cabe um jantar leve antes de fechar
    const sensible = nightEnd >= at(U.addDays(k, 1), '06:00');
    const dinner = Math.max(e.t + 4 * H, emJejum ? prev.ate : 0, Math.min(ate, lastCall - H));
    if (!late && tier.id !== 'beliscada' && dinner <= lastCall && (ratio < 0.75 || !sensible)) {
      return out(dinner, false, true, 'jantar_leve');
    }
    if (motivo !== 'beliscada') motivo = late ? 'tarde' : dayFull ? 'dia_cheio' : 'fecha';
    return out(nightEnd, true, false, motivo);
  }

  /** Planos de todas as refeições, em ordem (encadeados por causa da regra da beliscada). */
  function plans(entries, cfg) {
    const meals = entries.filter(isMeal).slice().sort(byTime);
    const out = [];
    let prev = null;
    for (let i = 0; i < meals.length; i++) {
      prev = planAfter(meals, i, cfg, prev);
      out.push(prev);
    }
    return { meals, plans: out };
  }

  /**
   * A refeição inteira de um plano: junta as entradas da mesma sentada (plan.desde até plan.t) numa só,
   * para as ações de agora, a sugestão da próxima e o cartão do plano. Com uma entrada só, devolve ela mesma.
   */
  function mealOf(entries, plan) {
    const parts = entries.filter((e) => isMeal(e) && e.t >= plan.desde && e.t <= plan.t).sort(byTime);
    if (parts.length <= 1) return parts[0] || null;
    const sum = (f) => parts.reduce((a, e) => a + (e[f] || 0), 0);
    const comIa = parts.slice().reverse().find((e) => e.ia);
    return {
      ...parts[parts.length - 1],
      titulo: parts.map((e) => e.titulo).join(' + '),
      kcal: sum('kcal'), p: sum('p'), c: sum('c'), f: sum('f'), fibra: sum('fibra'), sodio: sum('sodio'),
      tags: [...new Set(parts.flatMap((e) => e.tags || []))],
      ia: comIa ? comIa.ia : null,
      partes: parts,
    };
  }

  /** Plano de uma entrada específica (ou null se ela não quebra o jejum). */
  function planOf(entries, entry, cfg) {
    const { meals, plans: ps } = plans(entries, cfg);
    const i = meals.indexOf(entry);
    return i >= 0 ? ps[i] : null;
  }

  // ===========================================================================
  // Situação agora
  // ===========================================================================
  /**
   * modo: 'jejum' (esperando a próxima) · 'fechada' (cozinha fechada à noite) · 'manha' (jejum da noite, já de manhã)
   *       · 'liberado' (pode comer).
   * desde = última refeição (ms), ate = quando muda, pct = quanto do jejum já passou.
   * O jejum nunca passa de 16 h desde a última refeição registrada nas últimas 24 h: nem pelo plano, nem pelo horário
   * da cozinha (quem pulou o jantar não fica "proibido" de comer até a janela de amanhã).
   */
  function status(entries, cfg, now) {
    const recent = entries.filter((e) => e.t >= now - 3 * 24 * H && e.t <= now + 5 * MIN);
    const { meals, plans: ps } = plans(recent, cfg);
    const plan = ps[ps.length - 1] || null;
    const last = meals[meals.length - 1] || null;
    const k = dayOf(now);
    const { open, close } = windowOf(k, cfg);
    const nextOpen = windowOf(U.addDays(k, 1), cfg).open;
    const base = { now, plan, last, k, open, close, nextOpen };
    const pctOf = (from, to) => (from != null && to > from ? U.clamp((now - from) / (to - from), 0, 1) : null);

    if (plan && now < plan.ate) {
      const modo = !plan.overnight ? 'jejum' : now < open ? 'manha' : 'fechada';
      return { ...base, modo, desde: last.t, ate: plan.ate, pct: pctOf(last.t, plan.ate) };
    }
    // o plano da última refeição já acabou (ou não há dado recente): vale a janela de comer, com o teto de 16 h
    const known = !!last && now - last.t < 24 * H;
    const desde = known ? last.t : null;
    if (now >= close) {
      const ate = known ? U.clamp(nextOpen, last.t + MIN_NIGHT_H * H, last.t + MAX_FAST_H * H) : nextOpen;
      if (now < ate) return { ...base, modo: 'fechada', porHorario: true, desde, ate, pct: pctOf(desde, ate) };
    } else if (now < open && !known) {
      return { ...base, modo: 'manha', porHorario: true, desde: null, ate: open, pct: null };
    }
    return { ...base, modo: 'liberado', desde, ate: now < close ? close : null, pct: null };
  }

  // ===========================================================================
  // O que fazer: bebidas, chá, ações imediatas, próxima refeição, fome
  // ===========================================================================
  const CAFEINA = /mate|verde|preto|branco|chimarr|caf[eé]|black|oolong|matcha|guaran/i;

  /** Chá sugerido para o momento (respeita cafeína: nunca depois das 16h nem para quem evita). */
  function teaFor({ tags = [], tierId = '', hour = 12, evitarCafeina = false, seed = 0 } = {}) {
    const noCaf = evitarCafeina || hour >= 16 || hour < 5;
    let want = 'dia';
    if (hour >= 19 || hour < 5) want = 'noite';
    else if (tierId === 'pesada' || tierId === 'cheia' || tags.includes('frito') || tags.includes('gorduroso')) want = 'pesada';
    else if (tags.includes('doce')) want = 'doce';
    const ok = D.CHAS.filter((c) => !noCaf || !c.cafeina);
    const pool = ok.filter((c) => c.bom.includes(want));
    const list = pool.length ? pool : ok;
    return list[Math.abs(Math.floor(seed)) % list.length];
  }

  /** O chá que a IA sugeriu, se respeitar a cafeína; senão o do app. */
  function pickTea(iaCha, ctx) {
    const local = teaFor(ctx);
    const name = String(iaCha || '').trim().toLowerCase().replace(/^ch[aá]\s+de\s+/, '');
    if (!name) return local;
    const noCaf = ctx.evitarCafeina || ctx.hour >= 16 || ctx.hour < 5;
    if (noCaf && CAFEINA.test(name)) return local;
    const known = D.CHAS.find((c) => name.includes(c.nome.split(' ')[0]) || c.nome.includes(name));
    return known || { id: 'ia', nome: name, cafeina: CAFEINA.test(name), bom: [], por: '' };
  }

  /** Bebidas liberadas no jejum agora. */
  function drinks(cfg, now, tea) {
    const h = new Date(now).getHours();
    const out = [{ ic: 'agua', nome: 'Água', obs: 'gelada, com gás ou limão' }];
    if (tea) out.push({ ic: 'cha', nome: `Chá de ${tea.nome}`, obs: tea.por || 'sem açúcar' });
    if (!cfg.evitarCafeina && h >= 5 && h < 16) out.push({ ic: 'cafe', nome: 'Café puro', obs: 'sem açúcar e sem leite' });
    if (cfg.refriZero) out.push({ ic: 'refri', nome: 'Refri zero', obs: '1 lata, se a vontade apertar' });
    return out;
  }

  /** Ações para a próxima hora depois de comer (regras locais; a IA pode trazer as dela). */
  function nowActions(entry, plan) {
    const h = new Date(entry.t).getHours();
    const out = [];
    if (has(entry, 'muito_sal') || (entry.sodio || 0) >= 1500) {
      out.push({ ic: 'agua', txt: 'Beba 500 ml de água na próxima hora.', pq: 'Muito sódio segura água: a balança pode subir amanhã — é água, não gordura.' });
    }
    if (has(entry, 'alcool')) {
      out.push({ ic: 'agua', txt: 'Um copo de água para cada dose, e pare por hoje.', pq: 'Álcool soma calorias e solta o freio da fome mais tarde.' });
    }
    const carbo = has(entry, 'carbo_refinado') || has(entry, 'doce') || (entry.c || 0) >= 70;
    if ((carbo || big(plan.tier)) && h >= 5 && h < 22) {
      out.push({ ic: 'andar', txt: 'Caminhe 10–15 min agora, em ritmo leve.', pq: 'Andar logo depois de comer ajuda a baixar o pico de açúcar da refeição.' });
    }
    if (big(plan.tier) && (h >= 20 || h < 4)) {
      out.push({ ic: 'sofa', txt: 'Evite deitar nas próximas 2 horas.', pq: 'Refeição grande e deitar logo em seguida é receita de azia.' });
    }
    if (plan.overnight && (h >= 19 || h < 4)) {
      out.push({ ic: 'dente', txt: 'Escove os dentes agora.', pq: 'Marca o fim do dia de comer e corta a vontade de beliscar.' });
    }
    return out.slice(0, 3);
  }

  /** Sugestão da próxima refeição sem IA. */
  function nextMeal(entry, plan) {
    if (plan.overnight) {
      return {
        o_que: 'Comece o dia com proteína: ovos mexidos com tomate, ou iogurte natural com fruta.',
        alternativas: ['Cuscuz com ovo e queijo branco', 'Tapioca com frango ou ovo'],
        evitar: 'pão doce, bolo, biscoito e suco',
      };
    }
    const evitar = ['massa', 'pão', 'doce'];
    if (has(entry, 'muito_sal')) evitar.push('embutidos e temperos prontos');
    if (has(entry, 'frito') || has(entry, 'gorduroso')) evitar.push('fritura');
    const pesado = plan.leve || ['ultraprocessado', 'carbo_refinado', 'doce', 'pouca_proteina', 'frito'].some((t) => has(entry, t));
    if (pesado) {
      return {
        o_que: 'Proteína com salada: omelete de 3 ovos com tomate e uma salada grande.',
        alternativas: ['Frango grelhado com legumes', 'Atum ou sardinha com salada e ovo cozido'],
        evitar: evitar.join(', '),
      };
    }
    return {
      o_que: 'Prato equilibrado: metade salada e legumes, 1 filé de proteína, 3 colheres de arroz e 1 concha de feijão.',
      alternativas: ['Carne moída com abobrinha, arroz e feijão', 'Peixe com legumes e purê de abóbora'],
      evitar: 'refri, fritura e sobremesa',
    };
  }

  /** Tamanho sugerido para a próxima refeição. */
  function nextSize(plan) {
    if (plan.overnight) return { id: 'normal', txt: 'normal' };
    if (plan.restante <= 350) return { id: 'bem_leve', txt: 'bem leve (~300 kcal): só proteína e salada' };
    if (plan.leve || plan.restante <= 750) return { id: 'leve', txt: 'leve (~400–500 kcal)' };
    return { id: 'normal', txt: 'normal (~600–700 kcal)' };
  }

  /** Por que o plano ficou assim, em português simples. */
  function explain(plan, cfg) {
    const n = (v) => Math.round(v).toLocaleString('pt-BR');
    const out = [];
    const t = plan.tier;
    if (plan.motivo === 'beliscada') out.push('Beliscada no meio do jejum: não zera o relógio, só garante 2 h até comer de novo.');
    else if (plan.motivo === 'no_jejum') out.push(`Comeu de novo no meio do jejum (~${n(plan.kcal)} kcal): isso não adianta a próxima refeição, que continua às ${U.hhmm(plan.ate)}.`);
    else if (plan.junto > 1) out.push(`${t.nome}: somando o que você comeu desde as ${U.hhmm(plan.desde)}, deu ~${n(plan.kcalJunto)} kcal (conta como uma refeição só). ${t.gapH} h a partir da última garfada.`);
    else out.push(`${t.nome} (~${n(plan.kcal)} kcal): ${t.gapH} h até a próxima.`);
    if (plan.motivo === 'jantar_leve') out.push(`${t.gapH} h passaria da hora de fechar a cozinha (${cfg.fecha}). Como o dia ainda está leve, dá para um jantar leve antes.`);
    if (plan.motivo === 'fecha') out.push(`A próxima refeição cairia depois da cozinha fechar (${cfg.fecha}): fica para amanhã.`);
    if (plan.motivo === 'tarde') out.push(`Foi depois da hora de fechar a cozinha (${cfg.fecha}): agora é jejum até amanhã.`);
    if (plan.motivo === 'dia_cheio') out.push(`O dia já está em ~${n(plan.dayKcal)} kcal, bem acima da referência (~${n(cfg.ref)}): a cozinha fecha mais cedo hoje.`);
    if (plan.overnight) out.push(`Jejum noturno de ${U.fmtMs(plan.ate - plan.t)} (o app usa de 12 a 16 h, nunca mais que isso).`);
    else if (plan.leve && plan.motivo !== 'jantar_leve') out.push(`Próxima refeição leve: o dia está em ~${n(plan.dayKcal)} kcal (referência ~${n(cfg.ref)}).`);
    return out;
  }

  /** Ajuda para "tô com fome" conforme a situação. */
  function hungerHelp(st, cfg, now, tea) {
    const MIN_ = 60 * 1000;
    if (st.modo === 'liberado') {
      return {
        titulo: 'Pode comer',
        texto: 'Você não está em jejum. Faça uma refeição de verdade — prato montado, sentado — em vez de beliscar em pé.',
        passos: ['Comece pela salada ou pelos legumes.', 'Depois a proteína.', 'Carboidrato por último, se ainda tiver fome.'],
        antecipar: true,
      };
    }
    const falta = Math.max(0, st.ate - now);
    const passos = [
      `Beba 500 ml de água ou um chá de ${tea ? tea.nome : 'hortelã'} agora.`,
      'Espere 10 minutos fazendo outra coisa: banho, uma volta, escovar os dentes. Vontade vem em onda e costuma passar.',
      'Teste rápido: você comeria um ovo cozido agora? Se não, é vontade, não fome.',
    ];
    const noite = st.modo === 'fechada';
    const quase = falta <= 60 * MIN_ || (st.modo === 'jejum' && (st.pct || 0) >= 0.75);
    if (quase && !noite) {
      passos.push(`Falta só ${U.fmtMs(falta)}. Se for fome de verdade, pode antecipar a próxima refeição.`);
    } else {
      const opcoes = noite ? '1 iogurte natural, 2 ovos cozidos, 2 fatias de queijo branco ou gelatina zero' : '2 ovos cozidos, 1 iogurte natural, 2 fatias de queijo branco ou 1 lata de atum';
      passos.push(`Ainda falta ${U.fmtMs(falta)}. Se for fome de verdade, coma algo pequeno de proteína (~150 kcal): ${opcoes}. Registre aqui que o plano se ajusta.`);
    }
    return {
      titulo: noite ? 'Fome com a cozinha fechada' : st.modo === 'manha' ? 'Fome de manhã' : 'Fome no meio do jejum',
      texto: noite ? 'Sem drama: dá para segurar, e se não der, existe saída leve.' : 'Primeiro, descubra se é fome ou vontade.',
      passos,
      antecipar: quase && !noite,
    };
  }

  // ===========================================================================
  // Resumos
  // ===========================================================================
  /** Entradas de um dia alimentar. */
  const ofDay = (entries, k) => entries.filter((e) => dayOf(e.t) === k).sort(byTime);

  /** Totais de um dia alimentar. */
  function daySummary(entries, k) {
    const list = ofDay(entries, k);
    const s = { k, kcal: 0, p: 0, c: 0, f: 0, fibra: 0, sodio: 0, refeicoes: 0, entradas: list.length };
    for (const e of list) {
      s.kcal += e.kcal || 0;
      s.p += e.p || 0;
      s.c += e.c || 0;
      s.f += e.f || 0;
      s.fibra += e.fibra || 0;
      s.sodio += e.sodio || 0;
      if (isMeal(e)) s.refeicoes++;
    }
    for (const x of ['kcal', 'p', 'c', 'f', 'fibra', 'sodio']) s[x] = Math.round(s[x]);
    return s;
  }

  /** Jejum noturno (h) que terminou no dia k: da última refeição do dia anterior até a primeira do dia k. */
  function nightFast(entries, k) {
    const meals = entries.filter(isMeal);
    const today = meals.filter((e) => dayOf(e.t) === k).sort(byTime);
    const prev = meals.filter((e) => dayOf(e.t) === U.addDays(k, -1)).sort(byTime);
    if (!today.length || !prev.length) return null;
    const hrs = (today[0].t - prev[prev.length - 1].t) / H;
    return hrs > 0 && hrs < 40 ? hrs : null;
  }

  /** A entrada foi depois da cozinha fechar? (corte automático "madrugada") */
  function afterClose(entry, cfg) {
    if (!isMeal(entry)) return false;
    const { close } = windowOf(dayOf(entry.t), cfg);
    return entry.t >= close;
  }

  /**
   * Etiquetas que dá para tirar dos números (completam as da IA). Em refeição de 300 kcal ou mais, a proteína é
   * julgada pela conta: "boa" = 25 g ou mais e ao menos 20% das calorias; "pouca" = menos de 15 g ou menos de 12%.
   */
  function deriveTags(x) {
    const tags = new Set(x.tags || []);
    if ((x.sodio || 0) >= 1500) tags.add('muito_sal');
    const kcal = x.kcal || 0;
    const p = x.p || 0;
    if (kcal >= 300) {
      tags.delete('boa_proteina');
      tags.delete('pouca_proteina');
      const share = (p * 4) / kcal;
      if (p >= 25 && share >= 0.2) tags.add('boa_proteina');
      else if (p < 15 || share < 0.12) tags.add('pouca_proteina');
    }
    if (tags.has('boa_proteina')) tags.delete('pouca_proteina');
    return [...tags];
  }

  g.Engine = {
    MIN, H, DAY_START_H, ZERO_KCAL, MAX_FAST_H, MIN_NIGHT_H, SITTING_MIN, TIERS,
    tierOf, isMeal, dayOf, at, windowOf, reference, sittingOf, planAfter, plans, planOf, mealOf, status,
    teaFor, pickTea, drinks, nowActions, nextMeal, nextSize, explain, hungerHelp,
    ofDay, daySummary, nightFast, afterClose, deriveTags,
  };
})(typeof window !== 'undefined' ? window : globalThis);

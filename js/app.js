/* Interface do "E agora?": telas, folhas (modais), coach, ajustes e avisos. O registro fica em js/logui.js. */
(function () {
  'use strict';
  const { U, AppData: D, Engine: E, Store: S, Charts: C, Gemini: G, ICS } = window;
  const esc = U.esc;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const n0 = (v) => U.num(Math.round(v || 0), 0);

  const TABS = ['agora', 'diario', 'guia', 'coach', 'ajustes'];
  const ui = {
    tab: 'agora',
    seg: 'dias', // diário: dias | semana | peso
    date: null, // diário: dia aberto
    weekOff: 0, // diário: semanas para trás
    guia: null, // seção do guia aberta
    open: {}, // blocos expandidos (ex.: "por que")
    chatBusy: false, chatError: '', chatDetail: '', chatStatus: '', lastModel: '',
    installEvt: null,
    lock: false, // primeiros passos: não pode ser dispensado
    sticky: false, // gravando/enviando: tocar fora ou Esc não fecha
    toastFn: null,
    closeHooks: [],
    flash: false, // acabou de registrar: destaca o plano
  };
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const buzz = (ms = 12) => {
    try {
      if (navigator.vibrate) navigator.vibrate(ms);
    } catch (e) {
      /* ignore */
    }
  };

  // ===========================================================================
  // Ícones (traço, 24×24)
  // ===========================================================================
  const PATHS = {
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3M9 21h6"/>',
    cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    pen: '<path d="M4 20l4-1L19 8l-3-3L5 16l-1 4z"/><path d="M14 7l3 3"/>',
    hand: '<path d="M8 13V6.5a1.5 1.5 0 013 0V11m0 0V4.5a1.5 1.5 0 013 0V11m0 0V6.5a1.5 1.5 0 013 0V14c0 4-2.5 7-6 7-2.6 0-4.2-1.4-5.6-3.6L3.3 13a1.5 1.5 0 012.5-1.6L8 14"/>',
    scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 10a4.5 4.5 0 017 0L12 12.5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    agua: '<path d="M12 3.5s6 6.3 6 10.5a6 6 0 01-12 0c0-4.2 6-10.5 6-10.5z"/><path d="M9 14.5a3 3 0 003 3"/>',
    andar: '<circle cx="13.5" cy="4.5" r="1.8"/><path d="M10 21l2.2-6.2-2.7-2.6 1.2-4.4 3.3 2.7 3 .9M9.6 8.4L7 11.2M12.2 14.8L15 21"/>',
    sofa: '<path d="M5 11V8.5A2.5 2.5 0 017.5 6h9A2.5 2.5 0 0119 8.5V11"/><path d="M3 11.5a1.5 1.5 0 013 0V14h12v-2.5a1.5 1.5 0 013 0V18H3zM5 18v2M19 18v2"/>',
    dente: '<path d="M7.5 3.5C5 3.5 3.5 5.4 3.5 8c0 2.8 1.4 3.9 1.9 6.6.5 2.9 1 6.4 2.6 6.4 1.9 0 1.6-5 4-5s2.1 5 4 5c1.6 0 2.1-3.5 2.6-6.4.5-2.7 1.9-3.8 1.9-6.6 0-2.6-1.5-4.5-4-4.5-2 0-2.8 1-4.5 1s-2.5-1-4.5-1z"/>',
    cha: '<path d="M4 9.5h12V14a5 5 0 01-5 5H9a5 5 0 01-5-5V9.5z"/><path d="M16 10.5h1.5a2.5 2.5 0 010 5H16M8 3.5v3M12 3.5v3"/>',
    cafe: '<path d="M4 9.5h12V14a5 5 0 01-5 5H9a5 5 0 01-5-5V9.5z"/><path d="M16 10.5h1.5a2.5 2.5 0 010 5H16M8 6c0-1 1-1.5 1-2.5M12 6c0-1 1-1.5 1-2.5"/>',
    refri: '<path d="M8 3h8l-.8 18H8.8L8 3z"/><path d="M8.3 8h7.4M8.6 16h6.8"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    moon: '<path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
    fork: '<path d="M7 3v7.5M4.8 3v4.8a2.2 2.2 0 004.4 0V3M7 10.5V21M17 21V3c-2.2 1.3-3.3 3.6-3.3 6.8 0 2.4 1.1 3.7 3.3 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 004 0"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    left: '<path d="M15 5l-7 7 7 7"/>',
    right: '<path d="M9 5l7 7-7 7"/>',
    trash: '<path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l1 13h9l1-13M9.5 7V4h5v3"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 016.5 3H19v15H6.5A1.5 1.5 0 005 19.5v-15z"/><path d="M5 19.5A1.5 1.5 0 006.5 21H19M9 7.5h6M9 11h4"/>',
    chat: '<path d="M4 5h16v11H10l-4 4v-4H4V5z"/><path d="M8.5 10.5h7"/>',
    list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r=".6"/><circle cx="4.8" cy="12" r=".6"/><circle cx="4.8" cy="17.5" r=".6"/>',
    spark: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 16v4M16.5 18h4"/>',
    dica: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V16h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0012 3z"/>',
    plate: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.3"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/>',
    flame: '<path d="M12 21c-3.6 0-6-2.5-6-6 0-3.9 3.3-5.7 4-10 2.6 1.6 4.1 4 4.4 6.4.8-.6 1.4-1.6 1.6-2.7C17.8 10.2 18 12 18 15c0 3.5-2.4 6-6 6z"/>',
    leaf: '<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15"/><path d="M5 19l7-7"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0112 7.4 4.3 4.3 0 0119.5 10c0 5.4-7.5 10-7.5 10z"/>',
    volta: '<path d="M9 14l-4-4 4-4"/><path d="M5 10h9a5 5 0 010 10h-3"/>',
  };
  const ic = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || PATHS.info}</svg>`;

  /** Ícone de uma ação escrita pela IA (pelas palavras). */
  function actionIcon(txt) {
    const s = String(txt).toLowerCase();
    if (/água|agua|beba|hidrat/.test(s)) return 'agua';
    if (/caminh|andar|ande|volta|passos/.test(s)) return 'andar';
    if (/deit|sof[aá]|cama/.test(s)) return 'sofa';
    if (/dente|escov/.test(s)) return 'dente';
    if (/ch[aá]\b|chá/.test(s)) return 'cha';
    return 'dica';
  }

  // ===========================================================================
  // Utilidades de UI: aviso, folhas
  // ===========================================================================
  /** Aviso rápido. Com `act` = { label, fn } mostra um botão (ex.: Desfazer) e fica mais tempo. */
  function toast(msg, act) {
    const t = $('#toast');
    ui.toastFn = act ? act.fn : null;
    t.innerHTML = `<span>${esc(msg)}</span>${act ? `<button class="toast-act" data-action="toast-act">${esc(act.label)}</button>` : ''}`;
    t.classList.toggle('act', !!act);
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), act ? 7000 : Math.min(9000, Math.max(2800, String(msg).length * 55)));
  }

  function runCloseHooks() {
    const hooks = ui.closeHooks;
    ui.closeHooks = [];
    hooks.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        console.warn(e);
      }
    });
  }
  function openSheet(html, opts = {}) {
    runCloseHooks();
    ui.sticky = false;
    ui.lock = !!opts.lock;
    $('#modal-root').innerHTML = `<div class="overlay"><div class="sheet ${opts.cls || ''}" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`;
    document.body.classList.add('has-sheet');
    const first = $('#modal-root [autofocus]');
    if (first) setTimeout(() => first.focus(), 60);
  }
  function closeSheet(force) {
    if (ui.lock && !force) return;
    runCloseHooks();
    ui.sticky = false;
    ui.lock = false;
    $('#modal-root').innerHTML = '';
    document.body.classList.remove('has-sheet');
  }
  const dismissSheet = () => (ui.sticky ? undefined : closeSheet());
  const sheetHead = (title, sub = '') =>
    `<div class="sh-head"><div><h2>${title}</h2>${sub ? `<p class="muted small">${sub}</p>` : ''}</div><button class="icon-btn" data-action="close-sheet" aria-label="Fechar">${ic('x')}</button></div>`;

  // ===========================================================================
  // Tema
  // ===========================================================================
  function applyTheme() {
    const t = S.state.settings.tema || 'auto';
    document.documentElement.setAttribute('data-theme', t);
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    const meta = $('meta[name="theme-color"]');
    if (meta && bg) meta.setAttribute('content', bg);
  }

  // ===========================================================================
  // Peças comuns
  // ===========================================================================
  const fmtDay = (k) => cap(U.parse(k).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }));
  function greeting() {
    const h = new Date().getHours();
    const g = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    const nome = String(S.state.profile.nome || '').trim().split(/\s+/)[0];
    return nome ? `${g}, ${esc(nome)}` : g;
  }
  const GEAR = `<button class="icon-btn gear" data-action="go" data-tab="ajustes" aria-label="Ajustes">${ic('gear')}</button>`;
  const topbar = (title, eyebrow = '', right = '') =>
    `<header class="top"><div class="top-l"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1></div><div class="top-r">${right}${GEAR}</div></header>`;

  function tagChips(tags, max = 4) {
    return tags
      .filter((t) => D.TAGS[t])
      .slice(0, max)
      .map((t) => `<span class="tag ${D.TAGS[t].tom}">${esc(D.TAGS[t].nome)}</span>`)
      .join('');
  }

  function teaCtx(st) {
    const last = st.last;
    return {
      tags: last ? last.tags : [],
      tierId: st.plan ? st.plan.tier.id : '',
      hour: new Date(st.now).getHours(),
      evitarCafeina: !!S.state.settings.evitarCafeina,
      seed: Math.floor(st.now / 86400000),
    };
  }
  function teaNow(st) {
    const ctx = teaCtx(st);
    const recentIa = st.last && st.last.ia && st.now - st.last.t < 10 * E.H ? st.last.ia.cha : '';
    return E.pickTea(recentIa, ctx);
  }

  function entryRow(e, opts = {}) {
    const hits = S.corteHits(e);
    const meal = E.isMeal(e);
    return `<button class="entry ${meal ? '' : 'zero'}" data-action="entry-edit" data-id="${e.id}">
      <span class="e-time">${U.hhmm(e.t)}</span>
      <span class="e-main"><span class="e-title">${esc(e.titulo)}</span>
        <span class="e-tags">${hits.length ? `<span class="tag bad">${ic('lock', 'xs')} furou: ${esc(hits.map(corteNome).join(', '))}</span>` : ''}${tagChips(e.tags, opts.full ? 6 : 3)}${meal ? '' : '<span class="tag good">não quebra o jejum</span>'}</span></span>
      <span class="e-kcal">${n0(e.kcal)}<small>kcal</small></span>
    </button>`;
  }
  const corteNome = (id) => (S.cortesList().find((c) => c.id === id) || { nome: id }).nome;

  // ===========================================================================
  // Agora
  // ===========================================================================
  const MODOS = {
    jejum: { cls: 'm-jejum', icon: 'clock', titulo: 'Em jejum' },
    fechada: { cls: 'm-fechada', icon: 'moon', titulo: 'Cozinha fechada' },
    manha: { cls: 'm-manha', icon: 'sun', titulo: 'Jejum da noite' },
    liberado: { cls: 'm-liberado', icon: 'fork', titulo: 'Pode comer' },
  };

  function heroHTML(st) {
    const t = st.now;
    const M = MODOS[st.modo];
    const cfg = S.cfg();
    const tea = teaNow(st);
    const falta = st.ate ? Math.max(0, st.ate - t) : 0;
    const fasting = st.modo !== 'liberado';
    let center = '';
    let line = '';
    if (st.modo === 'jejum') line = `Próxima refeição às <b>${U.whenLabel(st.ate, t)}</b>${st.plan && st.plan.leve ? ' · <b>leve</b>' : ''}`;
    else if (st.modo === 'fechada') line = st.ate === st.nextOpen ? `A cozinha abre <b>${U.whenLabel(st.ate, t)}</b>` : `Pode quebrar o jejum a partir de <b>${U.whenLabel(st.ate, t)}</b>`;
    else if (st.modo === 'manha') line = `Primeira refeição a partir das <b>${U.hhmm(st.ate)}</b>`;
    else line = st.ate ? `A cozinha fecha às <b>${U.hhmm(st.ate)}</b> · daqui a ${U.fmtMs(st.ate - t)}` : 'Faça uma refeição de verdade, sentado, sem pressa.';

    if (fasting) {
      const ringed = st.pct != null;
      center = `<div class="hero-clock ${ringed ? '' : 'plain'}">
        ${ringed ? C.ring({ pct: st.pct, size: 176, stroke: 10, label: `${Math.round(st.pct * 100)}% do jejum` }) : ''}
        <div class="hero-clock-in"><span class="hc-big">${U.fmtMs(falta)}</span><span class="hc-small">faltam</span></div>
      </div>`;
    } else {
      const last = st.plan;
      const size = last && t - st.last.t < 14 * E.H ? E.nextSize(last) : null;
      center = `<div class="hero-free"><span class="hf-big">${st.last && t - st.last.t < 14 * E.H ? 'Jejum cumprido' : 'Janela aberta'}</span>
        ${size ? `<span class="hf-size">Próxima refeição: <b>${esc(size.txt)}</b></span>` : ''}</div>`;
    }

    // jantar: perto de fechar e faz tempo que não come
    let nudge = '';
    if (st.modo === 'liberado' && st.ate && st.ate - t <= 90 * E.MIN && (!st.last || t - st.last.t >= 4 * E.H)) {
      nudge = `<p class="hero-nudge">${ic('alert', 'sm')} Se ainda vai jantar, a hora é agora: depois das ${U.hhmm(st.ate)} a cozinha fecha.</p>`;
    }
    const chips = fasting
      ? `<div class="drinks"><span class="drinks-l">Liberado agora</span>${E.drinks(cfg, t, tea)
          .map((d) => `<span class="drink" title="${esc(d.obs)}">${ic(d.ic, 'sm')}${esc(d.nome)}</span>`)
          .join('')}</div>`
      : '';
    const lastLine = st.last
      ? `<p class="hero-last">Última: ${esc(st.last.titulo)} · ~${n0(st.last.kcal)} kcal · ${U.whenLabel(st.last.t, t)}</p>`
      : '<p class="hero-last">Nenhuma refeição registrada nas últimas horas.</p>';
    return `<section class="hero ${M.cls}" aria-live="polite">
      <div class="hero-top"><span class="hero-badge">${ic(M.icon, 'sm')}${M.titulo}</span>
        ${st.plan && st.now < st.plan.ate ? `<button class="hero-why" data-action="why">Por que ${fmtGap(st.plan)}?</button>` : ''}</div>
      ${center}
      <p class="hero-line">${line}</p>
      ${nudge}
      ${chips}
      <div class="hero-actions">
        ${fasting ? `<button class="btn on-hero" data-action="hunger">${ic('plate', 'sm')} Tô com fome</button>` : `<button class="btn on-hero" data-action="what-eat">${ic('fork', 'sm')} O que comer?</button>`}
        <button class="btn on-hero solid" data-action="log-open">${ic('plus', 'sm')} Registrar</button>
      </div>
      ${lastLine}
    </section>`;
  }
  const fmtGap = (p) => {
    const h = Math.round(p.gapH * 2) / 2;
    return `${U.num(h, 1)} h`;
  };

  function logCta() {
    const ex = D.EXEMPLOS[Math.floor(Date.now() / 86400000) % D.EXEMPLOS.length];
    return `<section class="card log-cta">
      <div class="lc-head"><h2>Comeu alguma coisa?</h2><p class="muted small">Conte do jeito que foi. Ex.: <i>“${esc(ex)}”</i></p></div>
      <div class="lc-btns">
        <button class="lc-btn" data-action="log-voice">${ic('mic')}<span>Falar</span></button>
        <button class="lc-btn" data-action="log-photo">${ic('cam')}<span>Foto</span></button>
        <button class="lc-btn" data-action="log-text">${ic('pen')}<span>Escrever</span></button>
        <button class="lc-btn ghost" data-action="log-manual">${ic('hand')}<span>No olho</span></button>
      </div>
    </section>`;
  }

  function planCard(st) {
    const p = st.plan;
    const t = st.now;
    if (!p || !st.last || (t >= p.ate && t - st.last.t > 10 * E.H)) return '';
    // refeição em mais de um registro (segundo prato, sobremesa): o cartão mostra a refeição inteira
    const e = (p.junto > 1 && E.mealOf(S.state.log, p)) || st.last;
    const ia = e.ia || null;
    const tea = teaNow(st);
    const acts = ia && ia.agora && ia.agora.length ? ia.agora.map((txt) => ({ ic: actionIcon(txt), txt })) : E.nowActions(e, p);
    // a sugestão da IA vale se foi feita para este registro; numa refeição somada o plano mudou, então vale a do app
    const iaNext = st.last.ia && st.last.ia.proxima && st.last.ia.proxima.o_que ? st.last.ia.proxima : null;
    const next = iaNext || E.nextMeal(e, p);
    const size = E.nextSize(p);
    const showActs = t - e.t < 2 * E.H && acts.length;
    const cfg = S.cfg();
    const rows = [];
    if (showActs) {
      rows.push(`<li class="tl now"><span class="tl-dot">${ic('spark', 'xs')}</span><div class="tl-body"><span class="tl-when">Agora</span>
        <ul class="acts">${acts.map((a) => `<li>${ic(a.ic, 'sm')}<div><b>${esc(a.txt)}</b>${a.pq ? `<small>${esc(a.pq)}</small>` : ''}</div></li>`).join('')}</ul></div></li>`);
    }
    if (t < p.ate) {
      const bebe = [`água`, `chá de ${tea.nome}`];
      if (!cfg.evitarCafeina && new Date(t).getHours() < 16) bebe.push('café puro');
      const quando = p.overnight ? `Cozinha fechada até ${U.whenLabel(p.ate, t)}` : `Até ${U.whenLabel(p.ate, t)}`;
      rows.push(`<li class="tl"><span class="tl-dot">${ic(p.overnight ? 'moon' : 'clock', 'xs')}</span><div class="tl-body"><span class="tl-when">${quando} · jejum de ${U.fmtMs(p.ate - p.t)}</span>
        <b>Jejum: só ${esc(bebe.join(', '))}.</b><small>Nada de beliscar. Se a fome apertar, toque em “Tô com fome”.</small></div></li>`);
    } else {
      rows.push(`<li class="tl done"><span class="tl-dot">${ic('check', 'xs')}</span><div class="tl-body"><span class="tl-when">${U.whenLabel(p.ate, t)}</span><b>Jejum cumprido.</b></div></li>`);
    }
    const menu = `<b>${esc(next.o_que)}</b>
      ${next.alternativas && next.alternativas.length ? `<small>ou ${esc(next.alternativas.join(' · '))}</small>` : ''}
      ${next.evitar ? `<small class="warn-t">Evite: ${esc(next.evitar)}</small>` : ''}`;
    if (!p.overnight) {
      rows.push(`<li class="tl meal"><span class="tl-dot">${ic('fork', 'xs')}</span><div class="tl-body"><span class="tl-when">${U.whenLabel(p.ate, t)} · próxima refeição ${esc(size.txt)}</span>${menu}</div></li>`);
      rows.push(`<li class="tl"><span class="tl-dot">${ic('moon', 'xs')}</span><div class="tl-body"><span class="tl-when">${U.whenLabel(p.close, t)}</span><b>A cozinha fecha.</b></div></li>`);
    } else {
      rows.push(`<li class="tl meal"><span class="tl-dot">${ic('sun', 'xs')}</span><div class="tl-body"><span class="tl-when">${t < p.ate ? `A partir de ${U.whenLabel(p.ate, t)} · primeira refeição` : 'Primeira refeição'}</span>${menu}</div></li>`);
    }
    const why = ui.open.why
      ? `<div class="why">${E.explain(p, cfg).map((x) => `<p>${esc(x)}</p>`).join('')}<button class="link small" data-action="go-guia" data-id="como">Ver as regras no Guia</button></div>`
      : '';
    const notifOn = S.state.settings.notif && 'Notification' in window && Notification.permission === 'granted';
    return `<section class="card plan ${ui.flash ? 'flash' : ''}" id="plan">
      <div class="card-h"><div><span class="eyebrow">Depois de ${U.whenLabel(e.t, t)}</span><h2>${esc(e.titulo)}</h2></div><span class="pill">${esc(p.tier.nome)} · ~${n0(p.kcalJunto)} kcal</span></div>
      ${ia && ia.comentario ? `<p class="ai-say">${ic('spark', 'sm')}<span>${esc(ia.comentario)}</span></p>` : ''}
      <ol class="timeline">${rows.join('')}</ol>
      <div class="plan-foot">
        <button class="chip" data-action="why" aria-expanded="${!!ui.open.why}">${ic('info', 'xs')} Por que ${fmtGap(p)}?</button>
        ${t < p.ate ? `<button class="chip" data-action="ics" data-t="${p.ate}">${ic('cal', 'xs')} Lembrete no calendário</button>` : ''}
        ${t < p.ate && !notifOn && 'Notification' in window ? `<button class="chip" data-action="notif-on">${ic('bell', 'xs')} Avisar aqui</button>` : ''}
      </div>
      ${why}
    </section>`;
  }

  function todayCard() {
    const k = S.today();
    const list = S.dayEntries(k);
    const sum = S.daySummary(k);
    const r = S.ref();
    const nf = E.nightFast(S.state.log, k);
    const cortes = S.cortesList();
    const hits = S.cortesOfDay(k);
    if (!list.length) {
      return `<section class="card"><div class="card-h"><h2>Hoje</h2></div>
        <p class="muted small">Nada registrado hoje ainda.${nf ? ` Jejum da noite: ${U.fmtMs(nf * E.H)}.` : ''}</p>
        ${cortes.length ? cortesLine(cortes, hits) : ''}</section>`;
    }
    const pct = U.clamp(sum.kcal / r.ref, 0, 1.6);
    const over = sum.kcal > r.ref * 1.1;
    return `<section class="card today">
      <div class="card-h"><h2>Hoje</h2><button class="link small" data-action="go-diario">Diário</button></div>
      <div class="entries">${list.map((e) => entryRow(e)).join('')}</div>
      <div class="totals">
        <div class="tot-row"><span><b>~${n0(sum.kcal)}</b> kcal</span><span class="muted small">referência ~${n0(r.ref)}</span></div>
        <div class="bar ${over ? 'over' : ''}"><i style="width:${(Math.min(pct, 1) * 100).toFixed(1)}%"></i>${pct > 1 ? `<i class="extra" style="width:${(Math.min(pct - 1, 0.6) * 100).toFixed(1)}%"></i>` : ''}</div>
        <div class="macros"><span>Proteína <b>${n0(sum.p)}</b>/${r.prot} g</span><span>Fibra <b>${n0(sum.fibra)}</b> g</span><span>Sódio <b>${U.num(sum.sodio / 1000, 1)}</b> g</span></div>
        ${nf ? `<p class="small muted">Jejum da noite: <b>${U.fmtMs(nf * E.H)}</b></p>` : ''}
      </div>
      ${cortes.length ? cortesLine(cortes, hits) : ''}
    </section>`;
  }

  function cortesLine(cortes, hits) {
    return `<div class="cortes-line"><span class="eyebrow">Suas restrições hoje</span><div class="chips">${cortes
      .map((c) => `<span class="cchip ${hits.has(c.id) ? 'hit' : ''}">${hits.has(c.id) ? ic('x', 'xs') : ic('check', 'xs')}${esc(c.nome)}</span>`)
      .join('')}</div></div>`;
  }

  function weightMini() {
    const pr = S.state.profile;
    const cur = S.currentWeight();
    const kg = cur ? cur.kg : pr.pesoInicial;
    const lost = pr.pesoInicial - kg;
    const tr = S.trend();
    return `<section class="card wmini">
      <div class="wm-l"><span class="eyebrow">Peso</span><b class="wm-kg">${U.num(kg)} kg</b>
        <span class="small muted">${lost > 0.05 ? `−${U.num(lost)}&nbsp;kg desde o início` : lost < -0.05 ? `+${U.num(-lost)}&nbsp;kg desde o início` : 'peso inicial'}${tr != null ? ` · ${tr <= 0 ? '−' : '+'}${U.num(Math.abs(tr))}&nbsp;kg/sem` : ''}</span></div>
      <button class="btn sm" data-action="weight-add">${ic('scale', 'sm')} Pesar</button>
    </section>`;
  }

  function tipCard() {
    const i = Math.floor(Date.now() / 86400000) % D.REGRAS.length;
    const [t, d] = D.REGRAS[i];
    return `<section class="card tip"><span class="tip-ic">${ic('dica')}</span><div><b>${esc(t)}</b><p class="small muted">${esc(d)}</p></div></section>`;
  }

  /**
   * No PC: o momento, o plano e o dia à esquerda; bichinho, registrar, peso e dica à direita.
   * No celular as duas colunas viram uma só (display: contents), na ordem do "order" de cada cartão.
   */
  function viewAgora() {
    const st = S.status();
    const pet = window.PetUI ? window.PetUI.card(st) : '';
    const slot = (cls, html) => (html ? `<div class="slot ${cls}">${html}</div>` : '');
    return `<div class="stack">
      ${topbar(greeting(), esc(fmtDay(U.key())))}
      <div class="agora-grid">
        <div class="ag-col ag-main">
          ${slot('o-hero', heroHTML(st))}
          ${slot('o-plan', planCard(st))}
          ${slot('o-today', todayCard())}
        </div>
        <div class="ag-col ag-side">
          ${slot('o-pet', pet)}
          ${slot('o-cta', logCta())}
          ${slot('o-weight', weightMini())}
          ${slot('o-tip', tipCard())}
        </div>
      </div>
      <p class="disclaimer">Estimativas aproximadas. O app não substitui médico ou nutricionista.</p>
    </div>`;
  }

  // ===========================================================================
  // Diário
  // ===========================================================================
  function viewDiario() {
    const segs = [['dias', 'Dias'], ['semana', 'Semana'], ['peso', 'Peso']];
    const body = ui.seg === 'semana' ? diarioSemana() : ui.seg === 'peso' ? diarioPeso() : diarioDias();
    return `<div class="stack">
      ${topbar('Diário', 'O que você comeu e como está indo')}
      <div class="seg" role="tablist">${segs.map(([id, l]) => `<button role="tab" aria-selected="${ui.seg === id}" data-action="seg" data-seg="${id}">${l}</button>`).join('')}</div>
      ${body}
    </div>`;
  }

  function diarioDias() {
    const hoje = S.today();
    const k = ui.date || hoje;
    const list = S.dayEntries(k);
    const sum = S.daySummary(k);
    const r = S.ref();
    const nf = E.nightFast(S.state.log, k);
    const cortes = S.cortesList();
    const hits = S.cortesOfDay(k);
    return `<div class="daynav">
        <button class="icon-btn" data-action="day-prev" aria-label="Dia anterior">${ic('left')}</button>
        <div class="dn-mid"><b>${k === hoje ? 'Hoje' : k === U.addDays(hoje, -1) ? 'Ontem' : esc(fmtDay(k))}</b>${k === hoje || k === U.addDays(hoje, -1) ? `<span class="small muted">${esc(fmtDay(k))}</span>` : ''}</div>
        <button class="icon-btn" data-action="day-next" aria-label="Próximo dia" ${k >= hoje ? 'disabled' : ''}>${ic('right')}</button>
      </div>
      <div class="two-col">
      <section class="card">
        ${list.length ? `<div class="entries">${list.map((e) => entryRow(e, { full: true })).join('')}</div>` : '<p class="muted small">Nada registrado neste dia.</p>'}
        <button class="btn block ghost add-day" data-action="log-open" data-day="${k}">${ic('plus', 'sm')} Adicionar neste dia</button>
      </section>
      ${list.length ? `<section class="card">
        <div class="card-h"><h2>Totais do dia</h2></div>
        <div class="kv">
          <div><span>Calorias</span><b>~${n0(sum.kcal)} kcal</b><small>referência ~${n0(r.ref)}</small></div>
          <div><span>Proteína</span><b>${n0(sum.p)} g</b><small>referência ~${r.prot} g</small></div>
          <div><span>Carboidrato</span><b>${n0(sum.c)} g</b></div>
          <div><span>Gordura</span><b>${n0(sum.f)} g</b></div>
          <div><span>Fibra</span><b>${n0(sum.fibra)} g</b><small>bom: 25 g ou mais</small></div>
          <div><span>Sódio</span><b>${U.num(sum.sodio / 1000, 1)} g</b><small>OMS: menos de 2 g</small></div>
          <div><span>Refeições</span><b>${sum.refeicoes}</b></div>
          <div><span>Jejum da noite</span><b>${nf ? U.fmtMs(nf * E.H) : '—'}</b></div>
        </div>
        ${cortes.length ? cortesLine(cortes, hits) : ''}
      </section>` : ''}
      </div>`;
  }

  function diarioSemana() {
    const end = U.addDays(S.today(), ui.weekOff * 7);
    const wk = S.weekStats(end);
    const first = wk.days[0].k;
    const label = ui.weekOff === 0 ? 'Últimos 7 dias' : `${U.dateLabel(first)} a ${U.dateLabel(end)}`;
    const stat = (l, v, s = '') => `<div><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
    return `<div class="daynav">
        <button class="icon-btn" data-action="week-prev" aria-label="Semana anterior">${ic('left')}</button>
        <div class="dn-mid"><b>${label}</b></div>
        <button class="icon-btn" data-action="week-next" aria-label="Próxima semana" ${ui.weekOff >= 0 ? 'disabled' : ''}>${ic('right')}</button>
      </div>
      <section class="card">
        <div class="card-h"><h2>Calorias por dia</h2><span class="small muted">referência ~${n0(wk.ref)} kcal</span></div>
        ${chart('week', (w) => C.weekBars(wk, w))}
        <p class="tiny muted">Faixa = referência ± 150 kcal. Barra âmbar = mais de 10% acima. Hoje ainda está em andamento.</p>
      </section>
      <div class="two-col">
      <section class="card">
        <div class="card-h"><h2>Médias</h2><span class="small muted">${wk.base ? `${wk.base} dia(s) completo(s)` : 'sem dados'}</span></div>
        <div class="kv">
          ${stat('Calorias/dia', wk.kcal != null ? `~${n0(wk.kcal)}` : '—', `referência ~${n0(wk.ref)}`)}
          ${stat('Proteína/dia', wk.p != null ? `${n0(wk.p)} g` : '—', `referência ~${S.ref().prot} g`)}
          ${stat('Refeições/dia', wk.refeicoes != null ? U.num(wk.refeicoes, 1) : '—')}
          ${stat('Jejum da noite', wk.noite != null ? U.fmtMs(wk.noite * E.H) : '—', 'média')}
          ${stat('Perto da referência', wk.base ? `${wk.perto} de ${wk.base}` : '—', 'dias até 10% acima')}
          ${stat('Dias registrados', `${wk.registrados} de 7`)}
        </div>
      </section>
      ${wk.cortes.length ? `<section class="card">
        <div class="card-h"><h2>Restrições na semana</h2></div>
        <ul class="cortes-week">${wk.cortes.map((c) => `<li><span>${esc(c.nome)}</span><b class="${c.dias ? 'warn-t' : 'good-t'}">${c.dias ? `${c.dias} ${c.dias > 1 ? 'dias' : 'dia'}` : 'nenhum dia'}</b></li>`).join('')}</ul>
        <p class="tiny muted">Conta em quantos dias aconteceu — não é sequência. Um dia ruim não apaga nada.</p>
      </section>` : ''}
      </div>
      <button class="btn block" data-action="coach-quick" data-q="Como foi minha semana?">${ic('chat', 'sm')} Pedir a análise da semana ao coach</button>`;
  }

  function diarioPeso() {
    const pr = S.state.profile;
    const ws = S.weightsSorted();
    const cur = S.currentWeight();
    const kg = cur ? cur.kg : pr.pesoInicial;
    const tr = S.trend();
    const dias = S.trendDays();
    const lost = pr.pesoInicial - kg;
    // previsão só com 2+ semanas de pesagens, e no máximo a 1 kg/semana (o começo é muita água, não gordura)
    const pace = tr == null ? 0 : Math.min(-tr, 1);
    const eta = (alvo) => {
      if (dias < 14 || pace < 0.05 || kg <= alvo) return null;
      const weeks = (kg - alvo) / pace;
      return weeks < 260 ? U.addDays(U.key(), Math.round(weeks * 7)) : null;
    };
    const ritmo = -tr > 1 ? 'a 1 kg/sem' : 'no ritmo atual';
    const e1 = eta(pr.meta1);
    const e2 = eta(pr.metaFinal);
    const goalTxt = (alvo, e) => (kg <= alvo ? 'alcançada ✓' : e ? `${ritmo}: ~${U.dateLabel(e, { month: 'short', year: 'numeric' })}` : `faltam ${U.num(kg - alvo)} kg`);
    return `<div class="two-col wide-first">
      <section class="card">
        <div class="card-h"><h2>Peso</h2><button class="btn sm" data-action="weight-add">${ic('scale', 'sm')} Pesar</button></div>
        ${ws.length > 1 ? chart('peso', (w) => C.weightChart(w)) : '<p class="muted small">Registre o peso de vez em quando (mesmo horário, de manhã) para ver o gráfico.</p>'}
        <div class="kv">
          <div><span>Atual</span><b>${U.num(kg)} kg</b><small>IMC ${U.num(S.bmi(kg), 1)}</small></div>
          <div><span>Desde o início</span><b>${Math.abs(lost) < 0.05 ? '' : lost > 0 ? '−' : '+'}${U.num(Math.abs(lost))} kg</b><small>${U.dateLabel(pr.inicio)}</small></div>
          <div><span>Tendência</span><b>${tr == null ? '—' : `${tr <= 0 ? '−' : '+'}${U.num(Math.abs(tr))} kg/sem`}</b><small>${tr == null ? 'precisa de 3 pesagens em 1 semana' : dias >= 21 ? 'últimas 4 semanas' : `em ${dias} dias · no começo é muita água`}</small></div>
          <div><span>Meta 1 · ${U.num(pr.meta1)} kg</span><b class="small">${goalTxt(pr.meta1, e1)}</b></div>
          <div><span>Meta final · ${U.num(pr.metaFinal)} kg</span><b class="small">${goalTxt(pr.metaFinal, e2)}</b></div>
        </div>
        <p class="tiny muted">O peso oscila 1–2 kg com água e sal (miojo, pizza e churrasco seguram líquido). Olhe a média, não o dia.</p>
      </section>
      <section class="card">
        <div class="card-h"><h2>Histórico</h2></div>
        <ul class="wlist">${ws.slice().reverse().slice(0, 40).map((w) => `<li><span>${U.dateLabel(w.date, { day: '2-digit', month: '2-digit', year: '2-digit' })}</span><b>${U.num(w.kg)} kg</b>${w.cintura ? `<small>cintura ${U.num(w.cintura)} cm</small>` : '<small></small>'}${w.inicial ? '<small class="muted">inicial</small>' : `<button class="icon-btn sm" data-action="weight-del" data-id="${w.id}" aria-label="Apagar pesagem">${ic('trash', 'sm')}</button>`}</li>`).join('')}</ul>
      </section>
      </div>`;
  }

  // ===========================================================================
  // Guia
  // ===========================================================================
  function blocoHTML(b) {
    const [tipo, v] = b;
    if (tipo === 'p') return `<p>${U.inline(v)}</p>`;
    if (tipo === 'nota') return `<p class="nota">${ic('info', 'sm')}<span>${U.inline(v)}</span></p>`;
    if (tipo === 'ul') return `<ul>${v.map((x) => `<li>${U.inline(x)}</li>`).join('')}</ul>`;
    if (tipo === 'ol') return `<ol>${v.map((x) => `<li>${U.inline(x)}</li>`).join('')}</ol>`;
    if (tipo === 'tabela') {
      const [h, ...rows] = v;
      return `<div class="tbl-wrap"><table><thead><tr>${h.map((x) => `<th>${U.inline(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${U.inline(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    return '';
  }

  function viewGuia() {
    const regras = D.REGRAS.map(([t, d], i) => `<li><span class="rn">${i + 1}</span><div><b>${esc(t)}</b><p class="small muted">${esc(d)}</p></div></li>`).join('');
    const secs = D.GUIA.map((s) => {
      const open = ui.guia === s.id;
      const fontes = (s.fontes || []).map((id) => D.FONTES[id]).filter(Boolean);
      return `<section class="acc ${open ? 'open' : ''}" id="g-${s.id}">
        <button class="acc-h" data-action="guia-toggle" data-id="${s.id}" aria-expanded="${open}"><span class="acc-ic">${s.icone}</span><span class="acc-t">${esc(s.titulo)}</span>${ic(open ? 'up' : 'down', 'sm')}</button>
        ${open ? `<div class="acc-b">${s.blocos.map(blocoHTML).join('')}${fontes.length ? `<div class="fontes"><span class="eyebrow">Fontes</span><ul>${fontes.map((f) => `<li><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.nome)}</a></li>`).join('')}</ul></div>` : ''}</div>` : ''}
      </section>`;
    }).join('');
    return `<div class="stack">
      ${topbar('Guia', 'Como o app decide, e por quê')}
      <div class="guia-grid">
        <section class="card regras-card"><div class="card-h"><h2>As ${D.REGRAS.length} regras</h2></div><ol class="regras">${regras}</ol></section>
        <div class="accs">${secs}</div>
      </div>
      <p class="disclaimer">Baseado em estudos e no Guia Alimentar para a População Brasileira. Informação geral: não substitui consulta com médico ou nutricionista.</p>
    </div>`;
  }

  // ===========================================================================
  // Coach
  // ===========================================================================
  function chatHTML() {
    const st = S.state;
    if (!st.chat.length && !ui.chatBusy) {
      return `<div class="chat-empty">${ic('chat')}<p><b>Pergunte o que quiser.</b><br><span class="muted small">O coach vê o que você registrou, o seu plano de agora e a sua semana.</span></p></div>`;
    }
    const msgs = st.chat
      .map((m) => (m.role === 'user' ? `<div class="msg me"><div class="bubble">${esc(m.text)}</div></div>` : `<div class="msg ai"><div class="bubble md">${U.md(m.text)}</div></div>`))
      .join('');
    const busy = ui.chatBusy ? `<div class="msg ai"><div class="bubble typing"><span></span><span></span><span></span>${ui.chatStatus ? `<small>${esc(ui.chatStatus)}</small>` : ''}</div></div>` : '';
    const err = ui.chatError
      ? `<div class="msg ai"><div class="bubble err">${ic('alert', 'sm')} ${esc(ui.chatError)}
          <div class="row"><button class="btn sm" data-action="coach-retry">Tentar de novo</button>${ui.chatDetail ? '<button class="btn sm ghost" data-action="diagnose">Diagnóstico</button>' : ''}</div></div></div>`
      : '';
    return msgs + busy + err;
  }
  function renderChat() {
    const el = $('#chat');
    if (!el) return;
    el.innerHTML = chatHTML();
    el.scrollTop = el.scrollHeight;
    const send = $('.composer [type=submit]');
    if (send) send.disabled = ui.chatBusy;
  }

  function viewCoach() {
    const set = S.state.settings;
    return `<div class="stack coach">
      ${topbar('Coach', `Gemini · ${esc(ui.lastModel || (set.model === 'auto' ? 'modelo automático' : set.model))}`, S.state.chat.length ? '<button class="btn sm ghost" data-action="coach-clear">Limpar</button>' : '')}
      ${set.apiKey ? '' : `<section class="card warn"><b>Falta a chave do Gemini.</b><p class="small muted">Crie uma grátis em aistudio.google.com/apikey e cole em Ajustes. Ela fica só neste aparelho.</p><button class="btn primary" data-action="go" data-tab="ajustes">Abrir Ajustes</button></section>`}
      <div class="chat" id="chat">${chatHTML()}</div>
      <div class="quick">${D.QUICK_PROMPTS.map((q) => `<button class="chip" data-action="coach-quick" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <form class="composer" data-form="coach">
        <button class="icon-btn mic" type="button" data-action="coach-voice" aria-label="Falar com o coach">${ic('mic')}</button>
        <textarea id="coach-input" rows="1" maxlength="1500" placeholder="Pergunte ou desabafe…" aria-label="Mensagem para o coach"></textarea>
        <button class="icon-btn send" type="submit" aria-label="Enviar" ${ui.chatBusy ? 'disabled' : ''}>${ic('send')}</button>
      </form>
    </div>`;
  }

  async function sendToCoach(text, opts = {}) {
    if (ui.chatBusy) return;
    const st = S.state;
    if (opts.retry) {
      const last = st.chat[st.chat.length - 1];
      if (!last || last.role !== 'user') return;
    } else {
      text = String(text || '').trim();
      if (!text) return;
    }
    if (!st.settings.apiKey) {
      toast('Cole a chave do Gemini em Ajustes.');
      go('ajustes');
      return;
    }
    if (!opts.retry) {
      st.chat.push({ role: 'user', text, ts: Date.now() });
      st.chat = st.chat.slice(-60);
    }
    ui.chatBusy = true;
    ui.chatError = '';
    ui.chatDetail = '';
    ui.chatStatus = '';
    S.save();
    if (ui.tab !== 'coach') go('coach');
    else renderChat();
    try {
      const out = await G.ask(st.chat, {
        onStatus: (t) => {
          ui.chatStatus = t;
          const s = $('.typing small');
          if (s) s.textContent = t;
        },
      });
      st.chat.push({ role: 'model', text: out.text, ts: Date.now(), model: out.model });
      ui.lastModel = out.model;
      if (st.settings.falar && window.Voice) window.Voice.speak(out.text.replace(/[*_`#]/g, ''));
    } catch (e) {
      ui.chatError = e.message || 'Falha ao falar com o Gemini.';
      ui.chatDetail = e.detail || '';
    }
    ui.chatBusy = false;
    ui.chatStatus = '';
    S.save();
    renderChat();
  }

  // ===========================================================================
  // Ajustes
  // ===========================================================================
  const field = (label, input, hint = '') => `<label class="field"><span>${label}</span>${input}${hint ? `<small>${hint}</small>` : ''}</label>`;
  const getPath = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), S.state);
  function setPath(path, val) {
    const ks = path.split('.');
    const last = ks.pop();
    ks.reduce((o, k) => o[k], S.state)[last] = val;
  }
  const bindVal = (path) => {
    const v = getPath(path);
    return v == null ? '' : esc(String(v));
  };
  const num = (path, attrs = '') => `<input type="text" inputmode="decimal" data-bind="${path}" data-type="num" value="${esc(String(getPath(path) ?? '').replace('.', ','))}" ${attrs}>`;
  const sw = (path, label, hint = '') =>
    `<label class="switch-row"><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span><span class="switch"><input type="checkbox" data-bind="${path}" data-type="bool" ${getPath(path) ? 'checked' : ''}><i></i></span></label>`;

  const ATIVIDADE = [
    [1.2, 'Sedentário', 'trabalho sentado, pouco movimento'],
    [1.375, 'Leve', 'caminha um pouco ou treina 1–3×/semana'],
    [1.55, 'Moderado', 'exercício 3–5×/semana'],
    [1.725, 'Intenso', 'exercício pesado quase todo dia'],
  ];

  function viewAjustes() {
    const st = S.state;
    const set = st.settings;
    const pr = st.profile;
    const r = S.ref();
    const notifSupported = 'Notification' in window;
    const perm = notifSupported ? Notification.permission : 'unsupported';
    const old = S.oldBackup();
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return `<div class="stack settings">
      ${topbar('Ajustes', 'Tudo fica só neste aparelho')}
      <div class="settings-grid">

      <section class="card"><div class="card-h"><h2>Você</h2></div>
        <div class="fields">
          ${field('Nome', `<input type="text" data-bind="profile.nome" value="${bindVal('profile.nome')}" maxlength="40" autocomplete="given-name">`)}
          <div class="grid2">
            ${field('Sexo', `<select data-bind="profile.sexo"><option value="M" ${pr.sexo !== 'F' ? 'selected' : ''}>Masculino</option><option value="F" ${pr.sexo === 'F' ? 'selected' : ''}>Feminino</option></select>`, 'para estimar o gasto')}
            ${field('Idade', num('profile.idade'))}
            ${field('Altura (cm)', num('profile.altura'))}
            ${field('Peso inicial (kg)', num('profile.pesoInicial'))}
            ${field('Início', `<input type="date" data-bind="profile.inicio" value="${bindVal('profile.inicio')}">`)}
            ${field('Meta 1 (kg)', num('profile.meta1'))}
            ${field('Meta final (kg)', num('profile.metaFinal'))}
          </div>
        </div>
      </section>

      <section class="card"><div class="card-h"><h2>Janela de comer</h2></div>
        <div class="grid2">
          ${field('Começo a comer', `<input type="time" data-bind="settings.abre" value="${bindVal('settings.abre')}">`)}
          ${field('A cozinha fecha', `<input type="time" data-bind="settings.fecha" value="${bindVal('settings.fecha')}">`)}
        </div>
        <p class="small muted">Depois que a cozinha fecha, vem o jejum da noite: de 12 a 16 h desde a última refeição, nunca mais que isso.</p>
      </section>

      <section class="card"><div class="card-h"><h2>Calorias de referência</h2></div>
        <p class="small">Gasto estimado: <b>~${n0(r.tdee)} kcal/dia</b> · referência para emagrecer: <b>~${n0(r.ref)} kcal/dia</b>${set.kcalRef > 0 ? ' (manual)' : ''}.</p>
        <div class="fields">
          ${field('Seu dia a dia', `<select data-bind="settings.atividade" data-type="num">${ATIVIDADE.map(([v, l, d]) => `<option value="${v}" ${Number(set.atividade) === v ? 'selected' : ''}>${l} — ${d}</option>`).join('')}</select>`)}
          ${field('Referência manual (kcal)', `<input type="text" inputmode="numeric" data-bind="settings.kcalRef" data-type="num" value="${set.kcalRef > 0 ? set.kcalRef : ''}" placeholder="automática (~${n0(r.auto)})">`, 'Deixe vazio para o app calcular. Serve de referência, não de meta rígida.')}
        </div>
        <p class="tiny muted">Cálculo: Mifflin-St Jeor × atividade, menos ~600 kcal, com piso de ${pr.sexo === 'F' ? '1.300' : '1.500'} kcal. Proteína de referência: ~${r.prot} g/dia (1,3 g por kg do peso-meta).</p>
      </section>

      <section class="card"><div class="card-h"><h2>O que você quer cortar</h2></div>
        <p class="small muted">O app avisa quando uma refeição fura uma restrição e conta em quantos dias da semana aconteceu (sem sequência).</p>
        <div class="chips pick">${D.CORTES.map((c) => `<button class="cpick ${set.cortes.includes(c.id) ? 'on' : ''}" data-action="corte-toggle" data-id="${c.id}" aria-pressed="${set.cortes.includes(c.id)}"><b>${esc(c.nome)}</b><small>${esc(c.ex)}</small></button>`).join('')}</div>
        ${field('Outra coisa (escreva)', `<input type="text" data-bind="settings.cortesOutros" value="${bindVal('settings.cortesOutros')}" maxlength="60" placeholder="ex.: açaí, pão de queijo">`, 'A IA vai considerar isso ao analisar suas refeições.')}
      </section>

      <section class="card"><div class="card-h"><h2>Preferências</h2></div>
        ${sw('settings.evitarCafeina', 'Evito cafeína', 'o app não sugere café, mate nem chá verde')}
        ${sw('settings.refriZero', 'Refri zero liberado no jejum', 'como ponte, não como hábito')}
        ${sw('settings.falar', 'Ler as respostas em voz alta')}
        ${sw('settings.pet', 'Mostrar o bichinho', 'ele cresce quando você registra e segue o plano')}
      </section>

      <section class="card"><div class="card-h"><h2>IA (Gemini)</h2></div>
        <p class="small muted">A IA entende o que você falou, escreveu ou fotografou e estima as calorias. Crie uma chave grátis em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>. Ela fica só neste aparelho e nunca vai para o backup.</p>
        <div class="fields">
          ${field('Chave da API', `<div class="row"><input type="password" id="api-key" data-bind="settings.apiKey" value="${bindVal('settings.apiKey')}" autocomplete="off" spellcheck="false" placeholder="AIza…"><button class="btn sm ghost" type="button" data-action="key-show">Ver</button></div>`)}
          ${field('Modelo', `<select data-bind="settings.model">${D.MODELS.map((m) => `<option value="${m}" ${set.model === m ? 'selected' : ''}>${m === 'auto' ? 'Automático (recomendado)' : m}</option>`).join('')}</select>`)}
          ${field('Sobre você (opcional)', `<textarea data-bind="settings.sobreMim" rows="3" maxlength="300" placeholder="ex.: trabalho em turnos, não gosto de peixe, tenho refluxo">${bindVal('settings.sobreMim')}</textarea>`, 'Vai junto para a IA, para as sugestões combinarem com a sua rotina.')}
        </div>
        <div class="row wrap"><button class="btn" data-action="test-gemini">Testar conexão</button><button class="btn ghost" data-action="diagnose">Diagnóstico</button></div>
      </section>

      <section class="card"><div class="card-h"><h2>Avisos</h2></div>
        ${notifSupported ? sw('settings.notif', 'Avisar quando o jejum acabar', perm === 'denied' ? 'bloqueado no navegador: libere nas permissões do site' : 'funciona com o app aberto ou em segundo plano') : '<p class="small muted">Este navegador não tem notificações.</p>'}
        ${notifSupported && set.notif && perm === 'granted' ? '<button class="btn sm ghost" data-action="test-notif">Testar aviso</button>' : ''}
        <p class="tiny muted">Para ter certeza do alarme com o app fechado, use “Lembrete no calendário” no plano.</p>
      </section>

      <section class="card"><div class="card-h"><h2>Aparência</h2></div>
        <div class="seg">${[['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']].map(([id, l]) => `<button data-action="theme" data-t="${id}" aria-selected="${set.tema === id}">${l}</button>`).join('')}</div>
      </section>

      ${standalone ? '' : `<section class="card"><div class="card-h"><h2>Instalar</h2></div>
        ${ui.installEvt ? '<button class="btn primary" data-action="install">Instalar o app</button>' : isIOS ? '<p class="small muted">No iPhone: toque em Compartilhar e depois em “Adicionar à Tela de Início”.</p>' : '<p class="small muted">No menu do navegador, escolha “Instalar app” ou “Adicionar à tela inicial”.</p>'}
      </section>`}

      <section class="card"><div class="card-h"><h2>Dados</h2></div>
        <div class="row wrap">
          <button class="btn" data-action="export">Exportar backup</button>
          <button class="btn" data-action="import">Importar backup</button>
          ${old ? '<button class="btn ghost" data-action="export-old">Backup da versão antiga</button>' : ''}
        </div>
        <input type="file" id="import-file" accept="application/json,.json" hidden>
        <p class="tiny muted">O backup não leva a chave da API nem a conversa com o coach.</p>
        <button class="btn danger ghost" data-action="reset">Apagar tudo deste aparelho</button>
      </section>
      </div>

      <p class="disclaimer">E agora? · versão 3. Estimativas aproximadas; não substitui médico ou nutricionista. Se você usa insulina ou remédio para diabetes, está grávida ou já teve transtorno alimentar, fale com o médico antes de fazer jejum.</p>
    </div>`;
  }

  // ===========================================================================
  // Render e navegação
  // ===========================================================================
  const VIEWS = { agora: viewAgora, diario: viewDiario, guia: viewGuia, coach: viewCoach, ajustes: viewAjustes };

  // Gráficos: o HTML sai com uma largura padrão e logo depois é redesenhado na largura real do
  // cartão (e de novo quando a janela muda), para o texto ter o mesmo tamanho no celular e no PC.
  const charts = {};
  function chart(id, draw) {
    charts[id] = draw;
    return `<div class="chart" data-chart="${id}">${draw()}</div>`;
  }
  function drawCharts() {
    $$('#view [data-chart]').forEach((el) => {
      const draw = charts[el.dataset.chart];
      const w = Math.round(el.clientWidth);
      if (!draw || !w || +el.dataset.w === w) return;
      el.dataset.w = w;
      el.innerHTML = draw(w);
    });
  }
  let chartsRaf = 0;
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      cancelAnimationFrame(chartsRaf);
      chartsRaf = requestAnimationFrame(drawCharts);
    }).observe($('#view'));
  }

  function render() {
    const view = $('#view');
    view.innerHTML = VIEWS[ui.tab]();
    drawCharts();
    $$('#tabs [data-tab]').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === ui.tab ? 'page' : 'false'));
    document.body.dataset.tab = ui.tab;
    if (ui.tab === 'coach') {
      const el = $('#chat');
      if (el) el.scrollTop = el.scrollHeight;
    }
    if (window.PetUI) window.PetUI.flushNews();
  }

  function go(tab, opts = {}) {
    if (!TABS.includes(tab)) tab = 'agora';
    const changed = tab !== ui.tab;
    ui.tab = tab;
    if (location.hash !== `#/${tab}`) history.replaceState(null, '', `#/${tab}`);
    render();
    if (changed && !opts.keepScroll) window.scrollTo({ top: 0 });
  }

  function persist(rerender = true) {
    S.save();
    if (rerender) render();
  }

  /** Depois de registrar: volta para "Agora", destaca o plano e oferece desfazer. */
  function afterLog(rec, msg, speakText) {
    closeSheet(true);
    ui.flash = true;
    ui.open.why = false;
    go('agora');
    buzz(20);
    const plan = $('#plan');
    if (plan && !reduceMotion()) plan.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      ui.flash = false;
      const p = $('#plan');
      if (p) p.classList.remove('flash');
    }, 2200);
    toast(msg, {
      label: 'Desfazer',
      fn: () => {
        S.undo(rec);
        render();
        toast('Desfeito.');
      },
    });
    if (S.state.settings.falar && speakText && window.Voice) window.Voice.speak(speakText);
    checkNotify();
  }

  // ===========================================================================
  // Folhas: fome, o que comer, peso, diagnóstico
  // ===========================================================================
  function openHunger() {
    const st = S.status();
    const h = E.hungerHelp(st, S.cfg(), st.now, teaNow(st));
    openSheet(`${sheetHead(esc(h.titulo), esc(h.texto))}
      <ol class="steps">${h.passos.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
      <div class="col">
        ${h.antecipar ? `<button class="btn primary" data-action="log-open">${ic('fork', 'sm')} Vou comer agora: registrar</button>` : `<button class="btn" data-action="log-open">${ic('plus', 'sm')} Comi algo: registrar</button>`}
        <button class="btn ghost" data-action="close-sheet">Passou. Valeu!</button>
      </div>
      <button class="link small" data-action="go-guia" data-id="fome">Fome ou vontade? Ver no Guia</button>`);
  }

  function openWhatEat() {
    const st = S.status();
    const e = st.last;
    const p = st.plan;
    const fresh = e && p && st.now - e.t < 14 * E.H;
    const sug = fresh ? (e.ia && e.ia.proxima && e.ia.proxima.o_que ? e.ia.proxima : E.nextMeal(e, p)) : E.nextMeal({ t: st.now, tags: [] }, { overnight: true });
    const size = fresh ? E.nextSize(p) : { txt: 'normal' };
    openSheet(`${sheetHead('O que comer agora', `Tamanho: ${esc(size.txt)}`)}
      <div class="sug"><b>${esc(sug.o_que)}</b>
        ${sug.alternativas && sug.alternativas.length ? `<p class="small">Ou: ${esc(sug.alternativas.join(' · '))}</p>` : ''}
        ${sug.evitar ? `<p class="small warn-t">Evite: ${esc(sug.evitar)}</p>` : ''}</div>
      <ol class="steps"><li>Comece pela salada ou pelos legumes.</li><li>Depois a proteína.</li><li>Carboidrato por último, se ainda tiver fome.</li><li>Coma sentado, sem tela, e pare no “satisfeito”, não no “cheio”.</li></ol>
      <div class="col"><button class="btn primary" data-action="log-open">${ic('plus', 'sm')} Comi: registrar</button>
      ${S.state.settings.apiKey ? '<button class="btn ghost" data-action="coach-quick" data-q="O que eu faço agora?">Perguntar ao coach</button>' : ''}</div>`);
  }

  function openWeight() {
    const cur = S.currentWeight();
    openSheet(`${sheetHead('Registrar peso', 'De manhã, depois do banheiro e antes de comer, é o mais comparável.')}
      <form data-form="weight" class="fields">
        <div class="grid2">
          ${field('Peso (kg)', `<input name="kg" type="text" inputmode="decimal" required autofocus placeholder="${cur ? esc(String(cur.kg).replace('.', ',')) : ''}">`)}
          ${field('Cintura (cm)', '<input name="cintura" type="text" inputmode="decimal" placeholder="opcional">')}
        </div>
        ${field('Dia', `<input name="date" type="date" value="${U.key()}" max="${U.key()}">`)}
        <button class="btn primary block" type="submit">Salvar</button>
      </form>`);
  }

  function diagHTML(r, done) {
    const rows = r.rows || [];
    const ok = rows.filter((x) => x.ok);
    let head;
    if (r.listError) head = `<div class="bubble err small">${ic('alert', 'sm')} ${esc(r.listError)}</div>`;
    else if (done && ok.length) head = `<p class="good-t small">✓ Funcionando. O app vai usar <b>${esc(ok[0].model)}</b>${ok.length > 1 ? ` e, se ele falhar, ${esc(ok[1].model)}` : ''}.</p>`;
    else if (done) head = '<p class="warn-t small">Nenhum modelo respondeu. Veja o motivo de cada um abaixo.</p>';
    else head = '<p class="small muted">Testando…</p>';
    const listed = r.listed != null ? `<p class="tiny muted">A sua chave enxerga ${r.listed} modelo(s) de texto.</p>` : '';
    const table = rows
      .map((x) => {
        const running = !x.done && !x.ok && !x.code;
        const icon = running ? '⏳' : x.ok ? '✅' : '❌';
        return `<li><span>${icon}</span><div><b>${esc(x.model)}</b>${x.ms ? ` <span class="tiny muted">${(x.ms / 1000).toFixed(1)} s</span>` : ''}${x.message ? `<small>${esc(String(x.message).slice(0, 220))}</small>` : ''}</div></li>`;
      })
      .join('');
    return `${head}${listed}${table ? `<ul class="diag">${table}</ul>` : ''}`;
  }

  async function runDiagnose() {
    if (!S.state.settings.apiKey) return toast('Cole a chave primeiro.');
    openSheet(`${sheetHead('Diagnóstico do Gemini', 'Testa vários modelos ao mesmo tempo e mostra o motivo de cada falha.')}<div id="diag">${diagHTML({ rows: [] }, false)}</div>`);
    try {
      const r = await G.diagnose((x) => {
        const el = $('#diag');
        if (el) el.innerHTML = diagHTML(x, false);
      });
      const el = $('#diag');
      if (el) el.innerHTML = diagHTML(r, true);
    } catch (e) {
      const el = $('#diag');
      if (el) el.innerHTML = `<div class="bubble err small">${esc(e.message)}</div>`;
    }
  }

  // ===========================================================================
  // Primeiros passos e novidades
  // ===========================================================================
  const OB = { step: 0, d: null };
  function openOnboarding() {
    const pr = S.state.profile;
    const set = S.state.settings;
    OB.step = 0;
    OB.d = {
      nome: pr.nome || '', sexo: pr.sexo || 'M', idade: '', altura: '', peso: '', meta: '',
      abre: set.abre, fecha: set.fecha, evitarCafeina: !!set.evitarCafeina, cortes: set.cortes.slice(), apiKey: set.apiKey || '',
    };
    paintOnboarding();
  }

  function paintOnboarding() {
    const d = OB.d;
    const steps = [
      () => `<div class="ob-hero">${ic('clock')}<h2>E agora?</h2><p>Você conta o que comeu — por voz, foto ou texto, do jeito que foi. O app responde o que fazer em seguida.</p></div>
        <ul class="ob-list">
          <li>${ic('mic', 'sm')}<span><b>“Comi 3 miojos.”</b> A IA estima as calorias; sem balança, sem gramas.</span></li>
          <li>${ic('clock', 'sm')}<span><b>Quanto esperar.</b> Pelo tamanho da refeição: 3, 4, 6 ou 8 h. À noite a cozinha fecha.</span></li>
          <li>${ic('fork', 'sm')}<span><b>O que comer depois</b>, e o que fazer agora (água, caminhada, chá).</span></li>
          <li>${ic('check', 'sm')}<span><b>Sem pontos e sem sequência.</b> Errou? O plano das próximas horas se ajusta. Amanhã é dia normal.</span></li>
        </ul>`,
      () => `<h2>Sobre você</h2><p class="small muted">Para estimar o seu gasto e a referência de calorias. Fica só neste aparelho.</p>
        <div class="fields">
          ${field('Nome (opcional)', `<input data-ob="nome" value="${esc(d.nome)}" maxlength="40" autocomplete="given-name">`)}
          <div class="grid2">
            ${field('Sexo', `<select data-ob="sexo"><option value="M" ${d.sexo !== 'F' ? 'selected' : ''}>Masculino</option><option value="F" ${d.sexo === 'F' ? 'selected' : ''}>Feminino</option></select>`)}
            ${field('Idade', `<input data-ob="idade" inputmode="numeric" value="${esc(d.idade)}">`)}
            ${field('Altura (cm)', `<input data-ob="altura" inputmode="numeric" value="${esc(d.altura)}" placeholder="ex.: 175">`)}
            ${field('Peso hoje (kg)', `<input data-ob="peso" inputmode="decimal" value="${esc(d.peso)}" placeholder="ex.: 98,4">`)}
          </div>
          ${field('Peso que quer alcançar (kg)', `<input data-ob="meta" inputmode="decimal" value="${esc(d.meta)}">`, 'O app marca uma meta intermediária no caminho (perder ~7% primeiro).')}
        </div>`,
      () => `<h2>Sua janela de comer</h2><p class="small muted">Não precisa comer de 3 em 3 horas. O app só precisa saber quando você costuma começar e quando quer fechar a cozinha.</p>
        <div class="grid2">
          ${field('Começo a comer por volta de', `<input type="time" data-ob="abre" value="${esc(d.abre)}">`)}
          ${field('A cozinha fecha às', `<input type="time" data-ob="fecha" value="${esc(d.fecha)}">`)}
        </div>
        <label class="switch-row"><span><b>Evito cafeína</b><small>o app não sugere café, mate nem chá verde</small></span><span class="switch"><input type="checkbox" data-ob="evitarCafeina" ${d.evitarCafeina ? 'checked' : ''}><i></i></span></label>`,
      () => `<h2>O que você quer cortar?</h2><p class="small muted">Escolha o que quiser maneirar. O app avisa quando uma refeição fura e mostra quantos dias da semana aconteceu. Dá para mudar depois.</p>
        <div class="chips pick">${D.CORTES.map((c) => `<button class="cpick ${d.cortes.includes(c.id) ? 'on' : ''}" data-action="ob-corte" data-id="${c.id}" aria-pressed="${d.cortes.includes(c.id)}"><b>${esc(c.nome)}</b><small>${esc(c.ex)}</small></button>`).join('')}</div>`,
      () => `<h2>IA para entender o que você comeu</h2><p class="small muted">O registro por voz, foto e texto usa o Gemini, do Google. Crie uma chave grátis em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> e cole aqui. Ela fica só neste aparelho. Sem chave, dá para registrar “no olho” (pequena, normal, cheia, exagerei).</p>
        ${field('Chave da API (opcional)', `<input type="password" data-ob="apiKey" value="${esc(d.apiKey)}" autocomplete="off" spellcheck="false" placeholder="AIza…">`)}`,
      () => `<h2>Antes de começar</h2>
        <div class="safety">${ic('alert', 'sm')}<div><p><b>Fale com o médico antes de fazer jejum</b> se você usa insulina ou remédio para diabetes (risco de hipoglicemia), tem doença nos rins ou no coração, está grávida ou amamentando, ou já teve transtorno alimentar.</p>
        <p class="small">O app nunca sugere jejum maior que 16 h, nem pular refeição como castigo. As calorias são estimativas.</p></div></div>`,
    ];
    const last = steps.length - 1;
    const body = steps[OB.step]();
    const dots = steps.map((_, i) => `<i class="${i === OB.step ? 'on' : ''}"></i>`).join('');
    openSheet(`<div class="ob">
      <div class="ob-dots">${dots}</div>
      ${body}
      <div class="ob-nav">
        ${OB.step > 0 ? '<button class="btn ghost" data-action="ob-back">Voltar</button>' : '<span></span>'}
        <button class="btn primary" data-action="${OB.step === last ? 'ob-done' : 'ob-next'}">${OB.step === last ? 'Entendi, começar' : 'Continuar'}</button>
      </div>
    </div>`, { lock: true, cls: 'tall' });
  }

  function obRead() {
    $$('#modal-root [data-ob]').forEach((el) => {
      OB.d[el.dataset.ob] = el.type === 'checkbox' ? el.checked : el.value;
    });
  }

  function obValidate() {
    const d = OB.d;
    if (OB.step === 1) {
      const idade = U.parseNum(d.idade);
      const altura = U.parseNum(d.altura);
      const peso = U.parseNum(d.peso);
      const meta = U.parseNum(d.meta);
      if (!(idade >= 14 && idade <= 100)) return 'Confira a idade.';
      if (!(altura >= 120 && altura <= 230)) return 'Altura em centímetros (ex.: 175).';
      if (!(peso >= 35 && peso <= 350)) return 'Confira o peso.';
      if (!(meta >= 35 && meta < peso)) return 'A meta precisa ser menor que o peso de hoje.';
    }
    if (OB.step === 2) {
      if (!/^\d{2}:\d{2}$/.test(d.abre) || !/^\d{2}:\d{2}$/.test(d.fecha)) return 'Preencha os dois horários.';
      const span = (U.minutes(d.fecha) - U.minutes(d.abre) + 1440) % 1440;
      if (span < 4 * 60) return 'A janela precisa ter pelo menos 4 horas.';
    }
    return '';
  }

  function obFinish() {
    const d = OB.d;
    const st = S.state;
    const peso = Math.round(U.parseNum(d.peso) * 10) / 10;
    const meta = Math.round(U.parseNum(d.meta) * 10) / 10;
    Object.assign(st.profile, {
      ok: true,
      nome: String(d.nome || '').trim().slice(0, 40),
      sexo: d.sexo === 'F' ? 'F' : 'M',
      idade: Math.round(U.parseNum(d.idade)),
      altura: Math.round(U.parseNum(d.altura)),
      pesoInicial: peso,
      inicio: U.key(),
      metaFinal: meta,
      meta1: Math.max(meta, Math.round(peso * 0.93 * 2) / 2),
    });
    Object.assign(st.settings, {
      abre: d.abre,
      fecha: d.fecha,
      evitarCafeina: !!d.evitarCafeina,
      cortes: d.cortes.slice(),
      apiKey: String(d.apiKey || '').trim(),
    });
    st.settings.visto.novidades = true;
    S.syncSeed();
    G.resetCache();
    S.save();
    closeSheet(true);
    render();
    toast('Pronto! Conte a primeira refeição quando comer.');
    if (window.PetUI) window.PetUI.maybeAdopt();
  }

  /** Para quem vinha da versão antiga: o que mudou + confirmar janela, cafeína e restrições. */
  function openNovidades() {
    const set = S.state.settings;
    const pr = S.state.profile;
    openSheet(`<div class="ob">
      <div class="ob-hero">${ic('spark')}<h2>O app mudou</h2><p>Saíram os pontos, a sequência de dias e o cardápio fixo. Agora você conta o que comeu e o app diz <b>quanto esperar</b> e <b>o que comer depois</b>.</p></div>
      <p class="small muted">Seus registros e pesos foram mantidos (e uma cópia da versão antiga fica guardada em Ajustes → Dados). Confira:</p>
      <div class="grid2">
        ${field('Começo a comer', `<input type="time" data-nv="abre" value="${esc(set.abre)}">`)}
        ${field('A cozinha fecha', `<input type="time" data-nv="fecha" value="${esc(set.fecha)}">`)}
      </div>
      ${field('Sexo (para estimar o gasto)', `<select data-nv="sexo"><option value="M" ${pr.sexo !== 'F' ? 'selected' : ''}>Masculino</option><option value="F" ${pr.sexo === 'F' ? 'selected' : ''}>Feminino</option></select>`)}
      <label class="switch-row"><span><b>Evito cafeína</b><small>o plano antigo não tinha café</small></span><span class="switch"><input type="checkbox" data-nv="evitarCafeina" ${set.evitarCafeina ? 'checked' : ''}><i></i></span></label>
      <p class="eyebrow" style="margin-top:12px">O que você quer cortar</p>
      <div class="chips pick">${D.CORTES.map((c) => `<button class="cpick ${set.cortes.includes(c.id) ? 'on' : ''}" data-action="nv-corte" data-id="${c.id}" aria-pressed="${set.cortes.includes(c.id)}"><b>${esc(c.nome)}</b><small>${esc(c.ex)}</small></button>`).join('')}</div>
      <div class="ob-nav"><span></span><button class="btn primary" data-action="nv-done">Salvar e começar</button></div>
    </div>`, { lock: true, cls: 'tall' });
  }

  // ===========================================================================
  // Avisos (notificações com o app aberto ou em segundo plano)
  // ===========================================================================
  async function notify(title, body, tag) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return false;
    try {
      const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
      if (reg) {
        await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', vibrate: [120, 60, 120] });
        return true;
      }
    } catch (e) {
      /* cai no fallback */
    }
    try {
      new Notification(title, { body, tag, icon: 'icons/icon-192.png' });
      return true;
    } catch (e) {
      return false;
    }
  }

  function checkNotify() {
    const st = S.state;
    if (!st.settings.notif || !('Notification' in window) || Notification.permission !== 'granted') return;
    const s = S.status();
    const now = s.now;
    // limpa marcas antigas
    for (const key of Object.keys(st.notified)) if (Number(key.split(':')[1]) < now - 2 * 86400000) delete st.notified[key];
    const p = s.plan;
    if (p && p.ate <= now && now - p.ate < 15 * E.MIN) {
      const key = `fim:${p.ate}`;
      if (!st.notified[key]) {
        st.notified[key] = 1;
        S.save();
        const e = s.last;
        const sug = e && e.ia && e.ia.proxima && e.ia.proxima.o_que ? e.ia.proxima.o_que : E.nextMeal(e, p).o_que;
        notify(p.overnight ? 'Jejum da noite cumprido' : 'Jejum cumprido: pode comer', `Sugestão: ${sug}`, key);
      }
    }
    if (s.modo === 'liberado' && s.ate && s.ate - now <= 30 * E.MIN && s.ate > now && (!s.last || now - s.last.t >= 4 * E.H)) {
      const key = `fecha:${s.ate}`;
      if (!st.notified[key]) {
        st.notified[key] = 1;
        S.save();
        notify('A cozinha fecha em 30 min', 'Se ainda vai jantar, a hora é agora. Algo leve, com proteína.', key);
      }
    }
  }

  // ===========================================================================
  // Ações
  // ===========================================================================
  const L = () => window.LogUI; // registro (js/logui.js)
  const actions = {
    go: (el) => {
      closeSheet(true);
      go(el.dataset.tab);
    },
    'go-diario': () => {
      ui.seg = 'dias';
      ui.date = null;
      go('diario');
    },
    'go-guia': (el) => {
      closeSheet(true);
      ui.guia = el.dataset.id || null;
      go('guia');
      const sec = ui.guia && document.getElementById(`g-${ui.guia}`);
      if (sec) sec.scrollIntoView({ block: 'start' });
    },
    'close-sheet': () => closeSheet(),
    'toast-act': () => {
      const fn = ui.toastFn;
      ui.toastFn = null;
      $('#toast').classList.remove('show');
      if (fn) fn();
    },
    why: () => {
      ui.open.why = !ui.open.why;
      render();
      if (ui.open.why) {
        const w = $('.why');
        if (w) w.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'nearest' });
      }
    },
    hunger: () => openHunger(),
    'what-eat': () => openWhatEat(),
    ics(el) {
      const t = Number(el.dataset.t);
      const st = S.status();
      const e = st.last;
      const sug = e && st.plan ? (e.ia && e.ia.proxima && e.ia.proxima.o_que ? e.ia.proxima.o_que : E.nextMeal(e, st.plan).o_que) : '';
      ICS.download({ title: st.plan && st.plan.overnight ? 'Jejum da noite cumprido' : 'Jejum cumprido: pode comer', start: t, desc: sug ? `Sugestão: ${sug}` : 'Abra o app “E agora?”.' });
      toast('Lembrete baixado. Abra o arquivo para pôr no calendário.');
    },
    async 'notif-on'() {
      if (!('Notification' in window)) return toast('Este navegador não tem notificações.');
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return toast('Permissão negada. Use o lembrete no calendário.');
      S.state.settings.notif = true;
      persist();
      toast('Pronto: aviso quando o jejum acabar (com o app aberto ou em segundo plano).');
    },
    async 'test-notif'() {
      const ok = await notify('Teste de aviso', 'Se você viu isto, os avisos funcionam.', 'teste');
      if (!ok) toast('Não consegui mostrar o aviso. Confira a permissão do site.');
    },
    seg: (el) => {
      ui.seg = el.dataset.seg;
      render();
    },
    'day-prev': () => {
      ui.date = U.addDays(ui.date || S.today(), -1);
      render();
    },
    'day-next': () => {
      const hoje = S.today();
      const k = U.addDays(ui.date || hoje, 1);
      ui.date = k > hoje ? hoje : k;
      render();
    },
    'week-prev': () => {
      ui.weekOff--;
      render();
    },
    'week-next': () => {
      ui.weekOff = Math.min(0, ui.weekOff + 1);
      render();
    },
    'guia-toggle': (el) => {
      ui.guia = ui.guia === el.dataset.id ? null : el.dataset.id;
      render();
      const sec = ui.guia && document.getElementById(`g-${ui.guia}`);
      if (sec) sec.scrollIntoView({ block: 'nearest' });
    },
    'weight-add': () => openWeight(),
    'weight-del': (el) => {
      const w = S.state.weights.find((x) => x.id === el.dataset.id);
      if (!w) return;
      S.removeWeight(w.id);
      render();
      toast(`Pesagem de ${U.dateLabel(w.date)} apagada.`, {
        label: 'Desfazer',
        fn: () => {
          S.state.weights.push(w);
          persist();
        },
      });
    },
    // registro
    'log-open': (el) => L() && L().chooser({ day: el && el.dataset ? el.dataset.day : null }),
    'log-voice': () => L() && L().start('voz'),
    'log-photo': () => L() && L().start('foto'),
    'log-text': () => L() && L().start('texto'),
    'log-manual': () => L() && L().start('manual'),
    'entry-edit': (el) => L() && L().edit(el.dataset.id),
    // coach
    'coach-quick': (el) => {
      closeSheet(true);
      sendToCoach(el.dataset.q);
    },
    'coach-retry': () => sendToCoach('', { retry: true }),
    'coach-clear': () => {
      S.state.chat = [];
      ui.chatError = '';
      persist();
    },
    'coach-voice': () => L() && L().coachVoice(),
    // ajustes
    'corte-toggle': (el) => {
      const set = S.state.settings;
      const id = el.dataset.id;
      set.cortes = set.cortes.includes(id) ? set.cortes.filter((x) => x !== id) : [...set.cortes, id];
      persist();
    },
    'key-show': () => {
      const inp = $('#api-key');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    },
    async 'test-gemini'(el) {
      el.disabled = true;
      const label = el.textContent;
      const t0 = Date.now();
      let status = 'Testando…';
      const paint = () => {
        el.textContent = `${status} ${Math.round((Date.now() - t0) / 1000)} s`;
      };
      const iv = setInterval(paint, 500);
      paint();
      try {
        const r = await G.test({
          onStatus: (t) => {
            status = t;
            paint();
          },
        });
        toast(`Conectado ✓ ${r.model} (${(r.ms / 1000).toFixed(1)} s)`);
      } catch (e) {
        toast(e.message + (e.detail ? ' Toque em Diagnóstico para ver o motivo de cada modelo.' : ''));
      } finally {
        clearInterval(iv);
        el.disabled = false;
        el.textContent = label;
      }
    },
    diagnose: () => runDiagnose(),
    theme: (el) => {
      S.state.settings.tema = el.dataset.t;
      applyTheme();
      persist();
    },
    async install() {
      if (!ui.installEvt) return;
      ui.installEvt.prompt();
      try {
        await ui.installEvt.userChoice;
      } catch (e) {
        /* ignore */
      }
      ui.installEvt = null;
      render();
    },
    export() {
      U.download(`e-agora-backup-${U.key()}.json`, 'application/json', S.exportJSON());
      toast('Backup baixado (sem a chave da API).');
    },
    'export-old'() {
      const txt = S.oldBackup();
      if (!txt) return toast('Não há backup da versão antiga.');
      U.download(`plano-versao-antiga-${U.key()}.json`, 'application/json', txt);
      toast('Backup da versão antiga baixado (sem a chave).');
    },
    import: () => $('#import-file').click(),
    reset() {
      openSheet(`${sheetHead('Apagar tudo?')}<p class="small">Isso remove registros, pesos, conversa e configurações <b>deste aparelho</b>, inclusive a cópia da versão antiga. Não dá para desfazer. Exporte um backup antes se quiser guardar.</p>
        <div class="grid2"><button class="btn danger" data-action="reset-confirm">Apagar</button><button class="btn" data-action="close-sheet">Cancelar</button></div>`);
    },
    'reset-confirm'() {
      S.reset();
      location.reload();
    },
    // primeiros passos e novidades
    'ob-next'() {
      obRead();
      const err = obValidate();
      if (err) return toast(err);
      OB.step++;
      paintOnboarding();
    },
    'ob-back'() {
      obRead();
      OB.step = Math.max(0, OB.step - 1);
      paintOnboarding();
    },
    'ob-corte'(el) {
      obRead();
      const id = el.dataset.id;
      OB.d.cortes = OB.d.cortes.includes(id) ? OB.d.cortes.filter((x) => x !== id) : [...OB.d.cortes, id];
      el.classList.toggle('on');
      el.setAttribute('aria-pressed', OB.d.cortes.includes(id));
    },
    'ob-done'() {
      obRead();
      obFinish();
    },
    'nv-corte'(el) {
      const set = S.state.settings;
      const id = el.dataset.id;
      set.cortes = set.cortes.includes(id) ? set.cortes.filter((x) => x !== id) : [...set.cortes, id];
      el.classList.toggle('on');
      el.setAttribute('aria-pressed', set.cortes.includes(id));
    },
    'nv-done'() {
      const set = S.state.settings;
      const val = (k) => {
        const el = $(`#modal-root [data-nv="${k}"]`);
        return el ? (el.type === 'checkbox' ? el.checked : el.value) : null;
      };
      const abre = val('abre');
      const fecha = val('fecha');
      if (/^\d{2}:\d{2}$/.test(abre)) set.abre = abre;
      if (/^\d{2}:\d{2}$/.test(fecha)) set.fecha = fecha;
      set.evitarCafeina = !!val('evitarCafeina');
      S.state.profile.sexo = val('sexo') === 'F' ? 'F' : 'M';
      set.visto.novidades = true;
      S.save();
      closeSheet(true);
      render();
      if (window.PetUI) window.PetUI.maybeAdopt();
    },
  };

  // ===========================================================================
  // Eventos
  // ===========================================================================
  document.addEventListener('click', async (e) => {
    const tabBtn = e.target.closest('#tabs [data-tab]');
    if (tabBtn) {
      if (tabBtn.dataset.tab === 'diario') ui.date = null;
      return go(tabBtn.dataset.tab);
    }
    if (e.target.classList && e.target.classList.contains('overlay')) return dismissSheet();
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const fn = actions[el.dataset.action];
    if (fn) {
      e.preventDefault();
      await fn(el, e);
    }
  });

  /** Campos com data-bind (Ajustes): salva ao alterar, com validação dos números. */
  const LIMITS = {
    'profile.idade': [14, 100, 0], 'profile.altura': [120, 230, 0], 'profile.pesoInicial': [35, 350, 1],
    'profile.meta1': [35, 350, 1], 'profile.metaFinal': [35, 350, 1], 'settings.kcalRef': [0, 5000, 0], 'settings.atividade': [1.2, 1.9, 3],
  };
  async function onBindChange(el) {
    const path = el.dataset.bind;
    const type = el.dataset.type;
    let v;
    if (type === 'bool') v = el.checked;
    else if (type === 'num') {
      const raw = String(el.value).trim();
      if (raw === '' && path === 'settings.kcalRef') v = 0;
      else {
        const n = U.parseNum(raw);
        const [lo, hi, dec] = LIMITS[path] || [-Infinity, Infinity, 2];
        if (!Number.isFinite(n) || n < lo || n > hi) {
          toast('Valor fora do esperado.');
          return render();
        }
        const m = Math.pow(10, dec);
        v = Math.round(n * m) / m;
        if (path === 'settings.kcalRef' && v > 0 && v < 1000) {
          toast('Referência manual muito baixa: o mínimo aceito é 1.000 kcal.');
          return render();
        }
      }
    } else if (el.type === 'time') {
      if (!/^\d{2}:\d{2}$/.test(el.value)) return render();
      v = el.value;
    } else if (el.type === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(el.value)) return render();
      v = el.value;
    } else v = el.value.trim();

    if (path === 'settings.notif' && v) {
      if (!('Notification' in window)) return toast('Este navegador não tem notificações.');
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        toast('Permissão negada no navegador.');
        return render();
      }
    }
    setPath(path, v);
    if (path === 'settings.apiKey') G.resetCache();
    if (path.startsWith('profile.pesoInicial') || path === 'profile.inicio') S.syncSeed();
    S.save();
    if (el.tagName === 'SELECT' || type === 'bool' || type === 'num' || el.type === 'time' || el.type === 'date') render();
    if (path === 'settings.apiKey' && v) toast('Chave salva neste aparelho.');
  }

  document.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.id === 'import-file') {
      const f = el.files[0];
      if (!f) return;
      try {
        S.importJSON(await f.text());
        applyTheme();
        toast('Backup importado.');
        render();
      } catch (err) {
        toast(err.message || 'Não foi possível importar.');
      }
      el.value = '';
      return;
    }
    if (el.closest('#modal-root') && !el.dataset.bind) return; // campos das folhas têm tratamento próprio
    if (el.dataset && el.dataset.bind) onBindChange(el);
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    const fd = new FormData(form);
    const kind = form.dataset.form;
    if (kind === 'coach') {
      const ta = $('#coach-input');
      const text = ta ? ta.value : '';
      if (ta) {
        ta.value = '';
        ta.style.height = 'auto';
      }
      sendToCoach(text);
    } else if (kind === 'weight') {
      const kg = U.parseNum(fd.get('kg'));
      const cint = U.parseNum(fd.get('cintura'));
      const date = String(fd.get('date') || U.key());
      if (!(kg >= 30 && kg <= 400)) return toast('Confira o peso.');
      const r = S.setWeight(date > U.key() ? U.key() : date, Math.round(kg * 10) / 10, Number.isFinite(cint) && cint > 30 ? Math.round(cint * 10) / 10 : undefined);
      S.save();
      closeSheet();
      render();
      toast(`Peso salvo: ${U.num(kg)} kg`, {
        label: 'Desfazer',
        fn: () => {
          S.undo({ added: [], removed: [], peso: r });
          render();
        },
      });
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id !== 'coach-input') return;
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px';
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') dismissSheet();
    // N = registrar o que comeu (fora de campos de texto e sem folha aberta)
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
    if ((e.key === 'n' || e.key === 'N') && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !$('#modal-root').firstChild && S.state.profile.ok) {
      e.preventDefault();
      actions['log-open']();
    }
    if (e.target.id === 'coach-input' && e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) {
      e.preventDefault();
      const f = $('.composer');
      if (f) f.requestSubmit();
    }
  });

  // ===========================================================================
  // Início
  // ===========================================================================
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    ui.installEvt = e;
    if (ui.tab === 'ajustes') render();
  });
  window.addEventListener('hashchange', () => {
    const tab = location.hash.replace('#/', '');
    if (TABS.includes(tab) && tab !== ui.tab) go(tab);
  });

  /** A cada 20 s: atualiza o relógio da tela "Agora" (sem atrapalhar uma folha aberta) e confere os avisos. */
  function tick() {
    checkNotify();
    if (document.hidden || $('#modal-root').firstChild) return;
    if (ui.tab === 'agora') {
      const y = window.scrollY;
      render();
      window.scrollTo(0, y);
    }
  }
  document.addEventListener('visibilitychange', () => !document.hidden && tick());

  window.App = { ui, $, $$, esc, ic, toast, openSheet, closeSheet, sheetHead, render, go, persist, actions, buzz, sendToCoach, afterLog, field, reduceMotion };

  S.load();
  applyTheme();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  const startTab = location.hash.replace('#/', '');
  ui.tab = TABS.includes(startTab) ? startTab : 'agora';
  render();
  if (!S.state.profile.ok) openOnboarding();
  else if (S.state.settings.visto.novidades === false) openNovidades();
  setInterval(tick, 20 * 1000);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW não registrado', e)));
  }
})();

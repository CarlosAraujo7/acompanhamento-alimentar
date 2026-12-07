/*
 * Bichinho na tela: o desenho (SVG feito à mão, sem imagens), o cartão da tela "Agora", a folha com detalhes e
 * conquistas, a adoção (nome e cor) e os avisos de estágio novo e de conquista. A conta fica em js/pet.js.
 */
(function () {
  'use strict';
  const { U, Pet: P, Store: S, App } = window;
  const { ui, esc, ic, $, $$, toast } = App;

  // ===========================================================================
  // Cores (tons calmos; perdem cor quando ele está sem energia)
  // ===========================================================================
  const PALETA = {
    salvia: [128, 24, 62],
    terracota: [16, 44, 64],
    mostarda: [42, 50, 62],
    ardosia: [208, 22, 64],
    lavanda: [262, 26, 72],
    rosa: [346, 34, 74],
  };

  function tons(cor, energia) {
    const [h, s, l] = PALETA[cor] || PALETA.salvia;
    const f = 0.3 + 0.7 * U.clamp(energia / 100, 0, 1);
    const sat = s * f;
    const lum = l + (1 - f) * 5;
    const quente = cor === 'terracota' || cor === 'rosa';
    return {
      corpo: `hsl(${h} ${sat.toFixed(1)}% ${lum.toFixed(1)}%)`,
      barriga: `hsl(${h} ${(sat * 0.7).toFixed(1)}% ${Math.min(lum + 15, 93).toFixed(1)}%)`,
      linha: `hsl(${h} ${(sat * 0.8 + 6).toFixed(1)}% ${(lum - 30).toFixed(1)}%)`,
      bochecha: `hsl(352 ${(50 * f).toFixed(1)}% 74%)`,
      folha: `hsl(112 ${(28 * f + 6).toFixed(1)}% ${(46 + (1 - f) * 10).toFixed(1)}%)`,
      folhaLinha: `hsl(112 ${(26 * f + 4).toFixed(1)}% 27%)`,
      casca: `hsl(30 ${(26 * f + 6).toFixed(1)}% ${(56 + (1 - f) * 6).toFixed(1)}%)`,
      petala: quente ? `hsl(46 ${(62 * f + 8).toFixed(1)}% 82%)` : `hsl(10 ${(52 * f + 6).toFixed(1)}% 74%)`,
      petalaLinha: quente ? 'hsl(40 28% 42%)' : 'hsl(10 30% 42%)',
      miolo: `hsl(40 ${(62 * f + 8).toFixed(1)}% 58%)`,
    };
  }

  // ===========================================================================
  // Desenho
  // ===========================================================================
  const OLHO = '#2f2a26';
  const ESCALA = [0.8, 0.85, 0.9, 0.94, 0.97, 1]; // cresce de tamanho só um pouco: o que muda mais é a planta
  const CAULE = [0, 9, 13, 17, 21, 21];

  /**
   * SVG do bichinho. estagio 0–5 (semente → flor); humor = id de Pet.HUMORES; dormindo e saudade mudam o rosto.
   * anim = 'hop' (pulinho: algo bom acabou de acontecer) ou 'droop' (murchou um pouco).
   */
  function svg(o) {
    const { estagio = 0, energia = 55, humor = 'ok', dormindo = false, saudade = false, cor = 'salvia', size = 96, anim = '', label = '' } = o;
    const T = tons(cor, energia);
    const face = dormindo ? 'sono' : saudade ? 'saudade' : humor;
    const droop = U.clamp((70 - energia) / 60, 0, 1); // folhas caem com a energia baixa
    const sc = ESCALA[estagio] || 1;
    const top = 51;
    const hs = CAULE[estagio] || 0;
    const bend = droop * 7;
    const sx = 60 + bend * 1.4;
    const sy = top - hs;
    const mx = 60 + bend * 0.45;
    const my = top - hs * 0.52;
    const ang = -25 + droop * 55;

    const leaf = (x, y, a, s, flip) =>
      `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})${flip ? ' scale(-1 1)' : ''} rotate(${a.toFixed(1)}) scale(${s})"><path d="M0 0C3-6 10-9 17-7C14-1 7 2 0 0Z" fill="${T.folha}" stroke="${T.folhaLinha}" stroke-width="1.2" stroke-linejoin="round"/><path d="M1.5-.8Q8-3.6 14-6" stroke="${T.folhaLinha}" stroke-width=".9" fill="none" opacity=".5"/></g>`;
    const bud = (x, y, tilt) =>
      `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt.toFixed(1)})"><path d="M0 1C-5.5-1-5-8.5 0-12C5-8.5 5.5-1 0 1Z" fill="${T.petala}" stroke="${T.petalaLinha}" stroke-width="1.1"/><path d="M0 1C-4 .5-5.5-3-5.5-5C-3-3.5-1.5-2 0 1ZM0 1C4 .5 5.5-3 5.5-5C3-3.5 1.5-2 0 1Z" fill="${T.folha}" stroke="${T.folhaLinha}" stroke-width=".9"/></g>`;
    const flower = (x, y, tilt, s) =>
      `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt.toFixed(1)}) scale(${s.toFixed(2)})">${[0, 72, 144, 216, 288]
        .map((a) => `<ellipse cy="-6.3" rx="3.9" ry="5.6" transform="rotate(${a})" fill="${T.petala}" stroke="${T.petalaLinha}" stroke-width="1"/>`)
        .join('')}<circle r="3.6" fill="${T.miolo}" stroke="${T.petalaLinha}" stroke-width="1"/></g>`;

    // caule, folhas e o que nasce no topo
    let planta = '';
    if (estagio >= 1) {
      planta += `<path d="M60 ${top + 1}Q${(60 + bend * 0.2).toFixed(1)} ${(top - hs * 0.55).toFixed(1)} ${sx.toFixed(1)} ${sy.toFixed(1)}" stroke="${T.folhaLinha}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
      if (estagio === 1) planta += leaf(sx, sy, ang, 0.85, false);
      else if (estagio === 2) planta += leaf(sx, sy, ang, 1, false) + leaf(sx, sy, ang, 1, true);
      else {
        planta += leaf(mx, my, ang + 6, 1, false) + leaf(mx, my, ang + 6, 1, true);
        if (estagio === 3) planta += leaf(sx, sy, -70 + droop * 45, 0.72, false);
        else if (estagio === 4 || dormindo) planta += bud(sx, sy, bend * 3);
        else planta += flower(sx, sy - 5, bend * 3, 0.85 + 0.15 * (1 - droop));
      }
    }
    // braços (do ramo em diante) e pés (do botão em diante): atrás do corpo
    let atras = '';
    if (estagio >= 3) {
      const a = face === 'radiante' ? -38 : face === 'abatido' || face === 'cansado' ? 26 : 10;
      const y = face === 'radiante' ? 78 : 87;
      atras += `<ellipse rx="4.6" ry="7" transform="translate(28 ${y}) rotate(${a})" fill="${T.corpo}" stroke="${T.linha}" stroke-width="2"/>`;
      atras += `<ellipse rx="4.6" ry="7" transform="translate(92 ${y}) rotate(${-a})" fill="${T.corpo}" stroke="${T.linha}" stroke-width="2"/>`;
    }
    if (estagio >= 4) atras += `<ellipse cx="49" cy="105.5" rx="7" ry="3.6" fill="${T.linha}" opacity=".85"/><ellipse cx="71" cy="105.5" rx="7" ry="3.6" fill="${T.linha}" opacity=".85"/>`;

    const corpo = `<path d="M60 50C81 50 93 64 93 80C93 96 79 106 60 106C41 106 27 96 27 80C27 64 39 50 60 50Z" fill="${T.corpo}" stroke="${T.linha}" stroke-width="2"/><ellipse cx="60" cy="90" rx="19" ry="12.5" fill="${T.barriga}" opacity=".9"/>`;
    // semente: ainda com a casca na cabeça e uma pontinha de folha
    const casca = estagio === 0
      ? `<path d="M28.5 74C28.5 58 42 50 60 50C78 50 91.5 58 91.5 74C83 67 72 64.5 60 64.5C48 64.5 37 67 28.5 74Z" fill="${T.casca}" stroke="${T.linha}" stroke-width="2" stroke-linejoin="round"/>${leaf(60, 50.5, -72 + droop * 30, 0.42, false)}`
      : '';

    const olho = (x) => {
      switch (face) {
        case 'sono': return `<path d="M${x - 4.5} 76Q${x} 80 ${x + 4.5} 76" stroke="${OLHO}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
        case 'radiante': return `<path d="M${x - 4.5} 77.5Q${x} 71.5 ${x + 4.5} 77.5" stroke="${OLHO}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
        case 'cansado': return `<ellipse cx="${x}" cy="77" rx="3.6" ry="2.3" fill="${OLHO}"/><path d="M${x - 5} 74.4L${x + 5} 75.2" stroke="${T.linha}" stroke-width="1.8" stroke-linecap="round"/>`;
        case 'abatido': return `<ellipse cx="${x}" cy="77" rx="3" ry="3.4" fill="${OLHO}"/><circle cx="${x + 1}" cy="75.8" r="1" fill="#fff"/>`;
        case 'saudade': return `<ellipse cx="${x}" cy="75.5" rx="3.6" ry="4.4" fill="${OLHO}"/><circle cx="${x - 1}" cy="73.3" r="1.4" fill="#fff"/>`;
        default: return `<ellipse cx="${x}" cy="76" rx="3.6" ry="4.4" fill="${OLHO}"/><circle cx="${x + 1.2}" cy="74.2" r="1.3" fill="#fff"/>`;
      }
    };
    const traco = (d, w = 2.2) => `<path d="${d}" stroke="${OLHO}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
    const boca = {
      sono: `<ellipse cx="60" cy="87.5" rx="1.8" ry="1.4" fill="${OLHO}" opacity=".7"/>`,
      radiante: `<path d="M53.5 85Q60 93.5 66.5 85Z" fill="${OLHO}"/>`,
      bem: traco('M54.5 85.5Q60 90.5 65.5 85.5'),
      ok: traco('M55.5 86.5Q60 88.8 64.5 86.5'),
      cansado: traco('M55.5 88Q57.8 86.8 60 88Q62.2 89.2 64.5 88', 2),
      abatido: traco('M55 89Q60 85.2 65 89'),
      saudade: `<ellipse cx="60" cy="88" rx="2.2" ry="2.6" fill="${OLHO}"/>`,
    }[face];
    const sobrancelha = face === 'abatido'
      ? `<path d="M44 70.5L52.5 67.8M76 70.5L67.5 67.8" stroke="${T.linha}" stroke-width="1.8" stroke-linecap="round"/>`
      : '';
    const corBochecha = { radiante: 0.8, bem: 0.65, ok: 0.5, saudade: 0.45, sono: 0.5, cansado: 0.28, abatido: 0.15 }[face] || 0.4;
    const bochechas = `<ellipse cx="41.5" cy="84.5" rx="5.5" ry="3.2" fill="${T.bochecha}" opacity="${corBochecha}"/><ellipse cx="78.5" cy="84.5" rx="5.5" ry="3.2" fill="${T.bochecha}" opacity="${corBochecha}"/>`;

    // extras: brilhos (radiante), zzz (dormindo), gota (sem energia), "?" (saudade)
    let extra = '';
    // a animação (CSS) fica no path de dentro: o "transform" do grupo posiciona sem ser sobrescrito
    const estrela = (x, y, s, d) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="pet-spark" style="animation-delay:${d}s" d="M0-5L1.2-1.2 5 0 1.2 1.2 0 5-1.2 1.2-5 0-1.2-1.2Z" fill="hsl(44 62% 64%)"/></g>`;
    if (face === 'radiante') extra += estrela(22, 50, 1, 0) + estrela(99, 58, 0.8, 0.8) + estrela(94, 26, 0.65, 1.6);
    if (face === 'sono') extra += '<g class="pet-z" fill="currentColor" font-weight="700" font-family="inherit"><text x="86" y="44" font-size="12" opacity=".5">z</text><text x="95" y="33" font-size="9" opacity=".4">z</text></g>';
    if (face === 'abatido') extra += '<path transform="translate(89 66)" d="M0-5C2.6-1.5 3.4.5 3.4 2A3.4 3.4 0 0 1-3.4 2C-3.4.5-2.6-1.5 0-5Z" fill="hsl(205 50% 76%)"/>';
    if (face === 'saudade') extra += '<text x="18" y="52" font-size="15" font-weight="700" fill="currentColor" opacity=".45" font-family="inherit">?</text>';

    const chao = `<ellipse cx="60" cy="107" rx="${(31 * sc).toFixed(1)}" ry="${(3.4 * sc).toFixed(1)}" fill="currentColor" opacity=".1"/>`;
    const g = `translate(60 106) scale(${sc}) translate(-60 -106)`;
    return `<svg class="pet-svg face-${face}${anim ? ` ${anim}` : ''}" viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="${esc(label)}">${chao}<g class="pet-bob"><g transform="${g}">${atras}${planta}${corpo}${casca}${bochechas}${sobrancelha}${olho(49)}${olho(71)}${boca}</g></g>${extra}</svg>`;
  }

  // ===========================================================================
  // Cartão da tela "Agora"
  // ===========================================================================
  const nomeDele = () => S.state.pet.nome || 'Seu bichinho';
  const corteNome = (id) => (S.cortesList().find((c) => c.id === id) || { nome: id }).nome;

  /** Pulinho quando aparece algo bom, murchada quando aparece um deslize (só quando chega acontecimento novo). */
  function animFor(p) {
    const n = p.eventos.length;
    const prev = ui.petEv;
    ui.petEv = n;
    if (prev == null || n <= prev) return '';
    const h = p.eventos.slice(prev).reduce((a, ev) => a + ev.h, 0);
    return h < 0 ? 'droop' : 'hop';
  }

  function figura(p, st, size, anim = '') {
    const sono = P.dormindo(st, st.now);
    return svg({
      estagio: p.estagio.i, energia: p.energia, humor: p.humor.id, dormindo: sono, saudade: p.semNoticias && !sono,
      cor: S.state.pet.cor, size, anim, label: `${nomeDele()}: ${p.estagio.nome}, ${sono ? 'dormindo' : p.humor.nome.toLowerCase()}`,
    });
  }

  const humorTxt = (p, st) => (P.dormindo(st, st.now) ? 'Dormindo' : p.semNoticias ? 'Com saudade' : p.humor.nome);

  function card(st) {
    if (!S.state.settings.pet) return '';
    const p = S.pet(st.now);
    const pt = S.state.pet;
    const prox = p.estagio.prox;
    return `<button class="card pet-card${ui.petNovo ? ' novo' : ''}" data-action="pet-open" aria-label="Abrir ${esc(nomeDele())}">
      <span class="pet-fig">${figura(p, st, 112, animFor(p))}</span>
      <span class="pet-info">
        <span class="pet-top"><b class="pet-name">${esc(nomeDele())}</b><span class="pill">${esc(p.estagio.nome)}</span>${ui.petNovo ? '<span class="pet-new">novidade</span>' : ''}</span>
        <span class="pet-say">${esc(P.fala(p, st, st.now, pt.nome))}</span>
        <span class="meter"><span class="m-l">Energia</span><span class="m-bar e-${p.humor.id}"><i style="width:${p.energia}%"></i></span><span class="m-v">${esc(humorTxt(p, st))}</span></span>
        <span class="meter"><span class="m-l">Crescer</span><span class="m-bar grow"><i style="width:${Math.round(p.estagio.pct * 100)}%"></i></span><span class="m-v">${prox ? `rumo a ${esc(prox.nome)}` : 'completo'}</span></span>
      </span>
    </button>`;
  }

  // ===========================================================================
  // Folha com os detalhes
  // ===========================================================================
  function quando(ev, now) {
    if (ev.tipo.startsWith('dia_')) {
      const hoje = S.today();
      return ev.k === U.addDays(hoje, -1) ? 'ontem (o dia)' : `dia ${U.dateLabel(ev.k)}`;
    }
    if (ev.tipo === 'pesou') return ev.k === U.key(new Date(now)) ? 'hoje' : U.dateLabel(ev.k);
    return U.whenLabel(ev.t, now);
  }

  const sinal = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0');

  function swatches(sel) {
    return `<div class="swatches" role="group" aria-label="Cor">${P.CORES.map(
      (c) => `<button class="swatch ${sel === c.id ? 'on' : ''}" data-action="pet-cor" data-id="${c.id}" style="--c:${tons(c.id, 100).corpo}" aria-pressed="${sel === c.id}" title="${esc(c.nome)}"><span class="sr">${esc(c.nome)}</span></button>`
    ).join('')}</div>`;
  }

  function openPet() {
    ui.petNovo = false;
    const st = S.status();
    const p = S.pet(st.now);
    const pt = S.state.pet;
    const prox = p.estagio.prox;
    const nasc = new Date(p.nascido).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
    const evs = p.recentes.slice(0, 16).map((ev) => `<li class="${ev.h > 0 ? 'bom' : ev.h < 0 ? 'mal' : 'neutro'}">
        <span class="ev-v">${ev.h ? sinal(ev.h) : '·'}</span><span class="ev-t">${esc(P.texto(ev, corteNome))}</span><span class="ev-w">${esc(quando(ev, st.now))}</span></li>`).join('');
    const ganhas = p.conquistas.filter((c) => c.em).length;
    const conq = p.conquistas.map((c) => `<li class="${c.em ? 'ok' : ''}"><span class="cq-ic">${ic(c.ic, 'sm')}</span><span class="cq-t"><b>${esc(c.nome)}</b><small>${esc(c.desc)}</small></span></li>`).join('');
    App.openSheet(`${App.sheetHead(`<span id="pet-title">${esc(nomeDele())}</span>`, `${esc(p.estagio.nome)} · nasceu em ${esc(nasc)}`)}
      <div class="pet-hero">
        <div class="pet-hero-fig">${figura(p, st, 176)}</div>
        <p class="pet-bubble">${esc(P.fala(p, st, st.now, pt.nome))}</p>
      </div>
      <div class="pet-meters">
        <div class="pm"><div class="pm-h"><span class="eyebrow">Energia</span><b>${p.energia}<small>/100</small></b></div>
          <span class="m-bar e-${p.humor.id}"><i style="width:${p.energia}%"></i></span>
          <p class="tiny muted">${esc(humorTxt(p, st))}. Contam os últimos dias: deslize tira um pouco, um dia no plano recupera.</p></div>
        <div class="pm"><div class="pm-h"><span class="eyebrow">Crescimento</span><b>${p.xpMax}</b></div>
          <span class="m-bar grow"><i style="width:${Math.round(p.estagio.pct * 100)}%"></i></span>
          <p class="tiny muted">${prox ? `Faltam ${p.estagio.falta} para virar <b>${esc(prox.nome)}</b>.` : 'Chegou no último estágio.'} Registrar e cumprir o plano faz crescer. Nunca diminui.</p></div>
      </div>
      <h3 class="sh-sub">O que mexeu com ${pt.nome ? esc(pt.nome) : 'ele'} nos últimos 3 dias</h3>
      ${evs ? `<ul class="pet-evs">${evs}</ul>` : '<p class="small muted">Nada ainda. Registre a próxima refeição e veja a reação.</p>'}
      <h3 class="sh-sub">Conquistas · ${ganhas} de ${p.conquistas.length}</h3>
      <ul class="pet-conq">${conq}</ul>
      <details class="pet-how"><summary>Como funciona</summary>
        <ul>
          <li><b>Cresce</b> a cada refeição registrada (inclusive o deslize: contar é seguir o plano), a cada espera cumprida e a cada noite de cozinha fechada. O crescimento nunca diminui.</li>
          <li><b>Energia</b> vem dos últimos dias. Esperar o plano, fechar a cozinha no horário e pôr proteína e vegetais no prato dão energia; comer no meio do jejum, depois da cozinha fechar ou furar uma restrição tiram um pouco.</li>
          <li><b>Sem sequência.</b> Nenhum dia "zera" nada, e passar dias sem registrar só deixa ${pt.nome ? esc(pt.nome) : 'ele'} com saudade.</li>
          <li><b>Seguro:</b> nunca morre, e não ganha nada com jejum acima de 16 h nem com dia de pouquíssima comida.</li>
        </ul>
        <button class="link small" data-action="go-guia" data-id="bichinho">Mais no Guia</button>
      </details>
      <div class="pet-custom">
        <span class="eyebrow">Nome e cor</span>
        <div class="row"><input id="pet-nome" type="text" maxlength="24" value="${esc(pt.nome)}" placeholder="ex.: Pipo" aria-label="Nome do bichinho"><button class="btn sm" data-action="pet-save">Salvar nome</button></div>
        ${swatches(pt.cor)}
      </div>`, { cls: 'tall pet-sheet' });
    App.render();
  }

  // ===========================================================================
  // Adoção (uma vez) e avisos
  // ===========================================================================
  function adopt() {
    const pt = S.state.pet;
    App.openSheet(`<div class="ob">
      <div class="ob-hero pet-adopt"><div class="pet-hero-fig">${svg({ estagio: 0, energia: 75, humor: 'bem', cor: pt.cor, size: 168, label: 'Semente com rostinho' })}</div>
        <h2>Conheça seu bichinho</h2>
        <p>Ele nasce semente e cresce com você. Cada refeição registrada faz ele crescer; esperar o plano e fechar a cozinha no horário dão energia.</p></div>
      <ul class="ob-list">
        <li>${ic('leaf', 'sm')}<span><b>Cresce e nunca encolhe.</b> Registrar conta, inclusive o deslize.</span></li>
        <li>${ic('heart', 'sm')}<span><b>Energia dos últimos dias.</b> Deslize tira um pouco, um dia no plano recupera. Sem sequência.</span></li>
        <li>${ic('check', 'sm')}<span><b>Nunca morre</b>, e não ganha nada com jejum acima de 16 h ou comendo pouco demais.</span></li>
      </ul>
      ${App.field('Nome', `<input id="pet-nome" type="text" maxlength="24" value="${esc(pt.nome)}" placeholder="ex.: Pipo">`)}
      <div><span class="eyebrow">Cor</span>${swatches(pt.cor)}</div>
      <div class="ob-nav"><button class="btn ghost" data-action="pet-later">Agora não</button><button class="btn primary" data-action="pet-adopt">Adotar</button></div>
    </div>`, { cls: 'tall' });
  }

  /** Mostra a adoção uma vez, depois dos primeiros passos (e nunca por cima de outra folha). */
  function maybeAdopt() {
    const st = S.state;
    if (!st.profile.ok || !st.settings.pet || st.settings.visto.pet || $('#modal-root').firstChild) return;
    adopt();
  }

  /** Estágio novo e conquistas: avisa sem atropelar o aviso de "Desfazer". */
  function flushNews() {
    clearTimeout(flushNews._t);
    if (!S.state.profile.ok || !S.state.settings.pet) {
      S.takePetNews();
      return;
    }
    const t = $('#toast');
    if (t && t.classList.contains('show') && ui.toastFn) {
      flushNews._t = setTimeout(flushNews, 2500);
      return;
    }
    const news = S.takePetNews();
    if (!news.length) return;
    const est = news.filter((n) => n.tipo === 'estagio').pop();
    const ids = news.filter((n) => n.tipo === 'conquistas').flatMap((n) => n.ids);
    const nomes = ids.map((id) => (P.CONQUISTAS.find((q) => q.id === id) || { nome: id }).nome);
    const lista = nomes.length > 2 ? `${nomes.slice(0, 2).join(', ')} e mais ${nomes.length - 2}` : nomes.join(' e ');
    let msg;
    if (est && est.estagio.i > 0) msg = `${nomeDele()} virou ${est.estagio.nome}!${nomes.length ? ` E ganhou: ${lista}.` : ''}`;
    else if (nomes.length) msg = `${nomes.length > 1 ? 'Conquistas' : 'Conquista'}: ${lista}.`;
    if (!msg) return;
    ui.petNovo = true;
    toast(msg, { label: 'Ver', fn: openPet });
    if (ui.tab === 'agora' && !$('#modal-root').firstChild) App.render();
  }

  function setCor(id) {
    if (!P.CORES.some((c) => c.id === id)) return;
    S.state.pet.cor = id;
    S.save();
    $$('#modal-root .swatch').forEach((b) => {
      const on = b.dataset.id === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    const fig = $('#modal-root .pet-hero-fig');
    if (fig) {
      const st = S.status();
      fig.innerHTML = $('#modal-root .pet-adopt') ? svg({ estagio: 0, energia: 75, humor: 'bem', cor: id, size: 168 }) : figura(S.pet(st.now), st, 176);
    }
    App.render();
  }

  const lerNome = () => {
    const el = $('#pet-nome');
    return el ? el.value.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
  };

  Object.assign(App.actions, {
    'pet-open': () => openPet(),
    'pet-cor': (el) => setCor(el.dataset.id),
    'pet-save': () => {
      S.state.pet.nome = lerNome();
      S.save();
      const t = $('#pet-title');
      if (t) t.textContent = nomeDele();
      App.render();
      toast(S.state.pet.nome ? `Nome salvo: ${S.state.pet.nome}.` : 'Sem nome, então: “Seu bichinho”.');
    },
    'pet-adopt': () => {
      const st = S.state;
      st.pet.nome = lerNome() || 'Pipo';
      st.settings.visto.pet = true;
      S.save();
      App.closeSheet(true);
      App.render();
      toast(`${st.pet.nome} nasceu! Registre a próxima refeição e veja a reação.`);
    },
    'pet-later': () => {
      S.state.settings.visto.pet = true;
      S.save();
      App.closeSheet(true);
      toast('Tudo bem. Ele fica na tela “Agora”; dá para dar um nome tocando nele.');
    },
  });

  window.PetUI = { svg, tons, card, openPet, adopt, maybeAdopt, flushNews };

  // o app desenhou a primeira tela antes deste arquivo carregar: desenha de novo com o bichinho
  App.render();
  maybeAdopt();
})();

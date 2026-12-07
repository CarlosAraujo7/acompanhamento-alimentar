/*
 * Registro: falar / foto / escrever / "no olho" → a IA estima → você confere e ajusta → grava (com Desfazer).
 * Também edita uma entrada, e transcreve áudio para o coach. Usa a API de js/app.js (window.App).
 * Se a IA falhar, o áudio, a foto e o texto ficam guardados para "Tentar de novo" sem refazer tudo.
 */
(function () {
  'use strict';
  const { U, AppData: D, Engine: E, Store: S, Gemini: G, Voice: V, App } = window;
  const { ui, toast, esc, $, ic } = App;

  let lg = null; // sessão aberta (null = folha fechada)

  const mmss = (ms) => `${Math.floor(ms / 60000)}:${U.pad(Math.floor((ms % 60000) / 1000))}`;
  const num = (v) => {
    const n = U.parseNum(v);
    return Number.isFinite(n) ? n : 0;
  };
  const n0 = (v) => U.num(Math.round(v || 0), 0);
  const paint = (html) => {
    const el = $('#lg');
    if (el) el.innerHTML = html;
  };
  const head = (title, sub) => App.sheetHead(title, sub);
  const SRC = { voz: 'voz', foto: 'foto', texto: 'texto', manual: 'manual' };

  // ===========================================================================
  // Abrir / fechar
  // ===========================================================================
  function open(state = {}) {
    teardown();
    lg = { mode: 'texto', rec: null, audio: null, image: null, text: '', ctl: null, draft: null, raf: 0, exI: 0, exTimer: 0, day: null, editId: null, coach: false, ...state };
    App.openSheet('<div id="lg"></div>', { cls: 'tall' });
    ui.closeHooks.push(teardown);
  }

  function teardown() {
    if (!lg) return;
    cancelAnimationFrame(lg.raf);
    clearInterval(lg.exTimer);
    if (lg.rec) lg.rec.cancel();
    if (lg.ctl) lg.ctl.abort();
    lg = null;
  }

  const close = () => App.closeSheet(true);

  /** Horário padrão de um registro novo: agora, ou 13:00 do dia escolhido no diário. */
  function defaultTime() {
    if (lg && lg.day && lg.day !== S.today()) return E.at(lg.day, '13:00');
    return Date.now();
  }

  // ===========================================================================
  // Escolher como registrar
  // ===========================================================================
  function chooser(opts = {}) {
    open({ day: opts.day || null });
    const hasKey = !!S.state.settings.apiKey;
    const forDay = lg.day && lg.day !== S.today() ? `Para ${U.parse(lg.day).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}.` : 'Conte do jeito que foi: sem balança, sem gramas.';
    paint(`${head('Registrar', esc(forDay))}
      <div class="choose">
        <button class="ch-btn" data-action="lg-go" data-mode="voz">${ic('mic')}<b>Falar</b><small>“Comi 3 miojos”</small></button>
        <button class="ch-btn" data-action="lg-go" data-mode="foto">${ic('cam')}<b>Foto</b><small>do prato ou da embalagem</small></button>
        <button class="ch-btn" data-action="lg-go" data-mode="texto">${ic('pen')}<b>Escrever</b><small>do seu jeito</small></button>
        <button class="ch-btn" data-action="lg-go" data-mode="manual">${ic('hand')}<b>No olho</b><small>sem IA: pequena, normal, cheia…</small></button>
      </div>
      ${hasKey ? '' : '<p class="small muted">Falar, foto e escrever usam a IA do Gemini: cole a chave em Ajustes.</p>'}
      <button class="btn block ghost" data-action="weight-add">${ic('scale', 'sm')} Registrar peso</button>`);
  }

  function start(mode, opts = {}) {
    if (!lg) open({ day: opts.day || null });
    lg.mode = mode;
    if (mode === 'manual') return showManual();
    if (!S.state.settings.apiKey) return showNoKey();
    if (mode === 'voz') return startRecording();
    if (mode === 'foto') return pickPhoto();
    return showText();
  }

  function showNoKey() {
    paint(`${head('Falta a chave do Gemini')}
      <p class="small">Falar, foto e escrever usam a IA para entender o que você comeu e estimar as calorias. Crie uma chave grátis em <b>aistudio.google.com/apikey</b> e cole em Ajustes. Ela fica só neste aparelho.</p>
      <div class="col">
        <button class="btn primary" data-action="go" data-tab="ajustes">Abrir Ajustes</button>
        <button class="btn" data-action="lg-go" data-mode="manual">${ic('hand', 'sm')} Registrar no olho (sem IA)</button>
      </div>`);
  }

  // ===========================================================================
  // Gravação
  // ===========================================================================
  async function startRecording() {
    const me = lg;
    if (!V.supported()) {
      return showError({ message: 'Este navegador não deixa gravar áudio aqui (precisa de HTTPS e microfone). Escreva abaixo.', noRetry: true }, { textFirst: true });
    }
    paint(`${head('Microfone')}<div class="lg-proc"><div class="spinner"></div><p class="muted small">Permita o uso do microfone quando o navegador perguntar…</p></div>`);
    me.audio = null;
    me.rec = new V.Recorder({
      onTick: (ms) => {
        const t = $('#lg-time');
        if (t) t.textContent = mmss(ms);
        const note = $('#lg-note');
        if (note && ms > 6000 && me.rec && me.rec.speechMs < 200) note.textContent = 'Não estou ouvindo nada. Fale mais perto do microfone.';
      },
      onAutoStop: (why) => finishRecording(why),
    });
    const rec = me.rec;
    try {
      await rec.start();
    } catch (e) {
      if (lg !== me || me.rec !== rec || e.code === 'aborted') return;
      me.rec = null;
      return showError({ message: e.message || 'Não consegui acessar o microfone.', noRetry: true }, { textFirst: true });
    }
    if (lg !== me || me.rec !== rec) return;
    showRecording();
  }

  function showRecording() {
    ui.sticky = true;
    const sub = lg.coach ? 'Faça sua pergunta ou desabafe. Eu transcrevo e envio ao coach.' : 'Conte o que comeu ou bebeu. Pode juntar tudo numa fala só (e dizer o horário, se não foi agora).';
    const bars = Array.from({ length: 28 }, () => '<i></i>').join('');
    paint(`${head('Pode falar')}
      <p class="muted small lg-sub">${sub}</p>
      <div class="lg-stage">
        <button class="lg-mic rec" data-action="lg-stop" aria-label="Terminar e enviar"><span class="pulse"></span><span class="pulse p2"></span>${ic('mic')}</button>
        <div class="wave" id="lg-wave" aria-hidden="true">${bars}</div>
        <div class="lg-time" id="lg-time">0:00</div>
        <div class="tiny muted" id="lg-note">Toque no microfone quando terminar</div>
      </div>
      <p class="lg-example" id="lg-ex"></p>
      <div class="grid2">
        <button class="btn primary" data-action="lg-stop">Enviar</button>
        <button class="btn" data-action="lg-close">Cancelar</button>
      </div>
      <button class="link small lg-alt" data-action="lg-go" data-mode="texto">Prefiro escrever</button>`);
    animateWave();
    rotateExamples();
  }

  function animateWave() {
    const bars = Array.from(document.querySelectorAll('#lg-wave i'));
    const me = lg;
    const loop = (t) => {
      if (lg !== me || !me.rec) return;
      const lv = me.rec.level;
      bars.forEach((b, i) => {
        const wob = 0.5 + 0.5 * Math.sin(t / 130 + i * 0.75);
        b.style.transform = `scaleY(${Math.min(1, 0.12 + lv * (0.35 + 0.65 * wob)).toFixed(3)})`;
      });
      me.raf = requestAnimationFrame(loop);
    };
    me.raf = requestAnimationFrame(loop);
  }

  function rotateExamples() {
    const me = lg;
    const list = me.coach ? D.QUICK_PROMPTS : D.EXEMPLOS;
    const show = () => {
      const el = $('#lg-ex');
      if (el) el.textContent = `“${list[me.exI++ % list.length]}”`;
    };
    show();
    clearInterval(me.exTimer);
    me.exTimer = setInterval(show, 4200);
  }

  function finishRecording(why) {
    const me = lg;
    if (!me || !me.rec) return;
    const rec = me.rec;
    me.rec = null;
    cancelAnimationFrame(me.raf);
    clearInterval(me.exTimer);
    const audio = rec.stop();
    if (why === 'max') toast('Limite de 2 minutos: enviei o que deu.');
    if (audio.seconds < 0.8 || audio.speechMs < 250) {
      ui.sticky = false;
      return showError({ message: 'Não ouvi nada. Fale mais perto do microfone e tente de novo.', noRetry: true }, { rerecord: true });
    }
    me.audio = audio;
    me.text = '';
    process();
  }

  // ===========================================================================
  // Foto
  // ===========================================================================
  function pickPhoto() {
    const input = document.getElementById('photo-input');
    if (!input) return showText();
    input.value = '';
    input.click();
    paint(`${head('Foto', 'Do prato, da embalagem ou do cardápio.')}
      <div class="lg-proc">${ic('cam', 'lg')}<p class="muted small">Escolha ou tire a foto…</p>
        <button class="btn" data-action="lg-photo-again">Escolher foto</button>
        <button class="link small" data-action="lg-go" data-mode="texto">Prefiro escrever</button></div>`);
  }

  /** Reduz a foto (lado maior ≤ 1024 px, JPEG): envio mais rápido e mais barato para a IA. */
  function compress(file, max = 1024, q = 0.82) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * s));
        const h = Math.max(1, Math.round(img.naturalHeight * s));
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        const dataUrl = cv.toDataURL('image/jpeg', q);
        resolve({ mime: 'image/jpeg', b64: dataUrl.split(',')[1], preview: dataUrl });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Não consegui abrir essa imagem.'));
      };
      img.src = url;
    });
  }

  async function onPhoto(e) {
    const f = e.target.files && e.target.files[0];
    if (!f || !lg) return;
    paint(`${head('Foto')}<div class="lg-proc"><div class="spinner"></div><p class="muted small">Preparando a foto…</p></div>`);
    try {
      lg.image = await compress(f);
      showPhotoConfirm();
    } catch (err) {
      showError({ message: 'Não consegui abrir essa foto. Tente outra, ou escreva o que comeu.', noRetry: true }, { textFirst: true });
    }
  }

  function showPhotoConfirm() {
    paint(`${head('Foto')}
      <img class="lg-photo" src="${lg.image.preview}" alt="Foto da refeição">
      <form data-lg="photo" class="fields">
        <label class="field"><span>Quer acrescentar algo? (opcional)</span>
          <textarea name="t" rows="2" maxlength="600" placeholder="ex.: comi só metade; tinha 2 colheres de azeite; foi às 13h">${esc(lg.text)}</textarea></label>
        <button class="btn primary block" type="submit">${ic('spark', 'sm')} Analisar</button>
      </form>
      <button class="link small lg-alt" data-action="lg-photo-again">Trocar a foto</button>`);
  }

  // ===========================================================================
  // Texto
  // ===========================================================================
  function showText(prefill) {
    if (lg.rec) {
      lg.rec.cancel();
      lg.rec = null;
    }
    ui.sticky = false;
    cancelAnimationFrame(lg.raf);
    clearInterval(lg.exTimer);
    const ph = lg.coach ? 'Escreva sua pergunta…' : 'ex.: acabei de comer 3 miojos de galinha caipira e tomei um copo de refri';
    paint(`${head(lg.coach ? 'Escrever ao coach' : 'Escrever')}
      <form data-lg="text" class="fields">
        <textarea name="t" rows="4" maxlength="1500" placeholder="${esc(ph)}" aria-label="O que você comeu" autofocus>${esc(prefill == null ? lg.text : prefill)}</textarea>
        <button class="btn primary block" type="submit">${lg.coach ? 'Enviar ao coach' : `${ic('spark', 'sm')} Analisar`}</button>
      </form>
      ${V.supported() ? '<button class="link small lg-alt" data-action="lg-go" data-mode="voz">Prefiro falar</button>' : ''}`);
    const ta = $('#lg textarea');
    if (ta) setTimeout(() => ta.focus(), 50);
  }

  // ===========================================================================
  // Enviar à IA
  // ===========================================================================
  async function process() {
    const me = lg;
    if (!me) return;
    ui.sticky = true;
    me.ctl = new AbortController();
    const what = me.audio ? `áudio de ${Math.max(1, Math.round(me.audio.seconds))} s` : me.image ? 'foto' : 'texto';
    paint(`${head(me.coach ? 'Transcrevendo…' : 'Analisando…')}
      <div class="lg-proc"><div class="spinner"></div>
        <p id="lg-status" class="muted small">Enviando ${what}…</p>
        <button class="btn ghost" data-action="lg-close">Cancelar</button></div>`);
    const status = (t) => {
      const el = $('#lg-status');
      if (el && lg === me) el.textContent = t;
    };
    try {
      if (me.coach) {
        const text = me.audio ? await G.transcribe(me.audio, { signal: me.ctl.signal, onStatus: status }) : me.text;
        if (lg !== me) return;
        me.text = text;
        ui.sticky = false;
        return showCoachConfirm();
      }
      const res = await G.analyze({ audio: me.audio, image: me.image, text: me.text }, { signal: me.ctl.signal, onStatus: status });
      if (lg !== me) return;
      ui.sticky = false;
      me.draft = fromAnalysis(res);
      showReview();
    } catch (e) {
      if (lg !== me || e.code === 'aborted') return;
      ui.sticky = false;
      showError(e);
    }
  }

  function fromAnalysis(res) {
    const today = S.today();
    const groups = res.refeicoes.map((r) => {
      let t = r.t;
      // registrando para um dia passado pelo diário: "agora" vira o mesmo horário naquele dia
      if (lg.day && lg.day !== today && Math.abs(t - Date.now()) < 15 * E.MIN) t = E.at(lg.day, U.hhmm(t));
      return { t, titulo: r.titulo, itens: r.itens.map((i) => ({ ...i })), tags: tagsForReview(r.tags) };
    });
    return {
      transcricao: res.transcricao, comentario: res.comentario, proxima: res.proxima, agora: res.agora, cha: res.cha,
      duvidas: res.duvidas, peso: res.peso, model: res.model, groups,
    };
  }

  function showError(e, o = {}) {
    const canRetry = !e.noRetry && lg && (lg.audio || lg.text || lg.image);
    paint(`${head('Não deu certo')}
      <p>${esc(e.message || 'Algo falhou.')}</p>
      ${e.detail ? `<details class="tiny muted"><summary>Detalhes técnicos</summary><pre>${esc(e.detail)}</pre></details>` : ''}
      <div class="col">
        ${canRetry ? '<button class="btn primary" data-action="lg-retry">Tentar de novo (sem refazer)</button>' : ''}
        ${V.supported() && !o.textFirst ? '<button class="btn" data-action="lg-go" data-mode="voz">Gravar de novo</button>' : ''}
        <button class="btn ${o.textFirst || o.rerecord ? '' : 'ghost'}" data-action="lg-go" data-mode="texto">Escrever</button>
        ${lg && !lg.coach ? `<button class="btn ghost" data-action="lg-go" data-mode="manual">${ic('hand', 'sm')} Registrar no olho (sem IA)</button>` : ''}
        ${e.code === 'all' || e.code === 'key' || e.code === 'referer' || e.code === 'service' ? '<button class="btn ghost" data-action="diagnose">Diagnóstico</button>' : ''}
        <button class="btn ghost" data-action="lg-close">Fechar</button>
      </div>`);
  }

  // ===========================================================================
  // Conferir e ajustar
  // ===========================================================================
  const validGroups = () => lg.draft.groups.filter((g) => g.itens.some((i) => i.nome.trim() || i.kcal > 0));

  function dayOptions(t) {
    const cur = U.key(new Date(t));
    const hoje = U.key();
    const keys = [];
    for (let i = 0; i < 7; i++) keys.push(U.addDays(hoje, -i));
    if (!keys.includes(cur)) keys.push(cur);
    return keys
      .map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${k === hoje ? 'Hoje' : k === U.addDays(hoje, -1) ? 'Ontem' : U.parse(k).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}</option>`)
      .join('');
  }

  const macroLine = (x) => {
    const bits = [];
    if (x.qtd) bits.push(esc(x.qtd));
    if (x.p || x.c || x.f) bits.push(`P ${n0(x.p)} g · C ${n0(x.c)} g · G ${n0(x.f)} g`);
    if (x.sodio) bits.push(`sódio ${U.num(x.sodio / 1000, 1)} g`);
    return bits.join(' · ');
  };

  function itemEdit(x, g, i) {
    return `<div class="rv-item">
      <div class="rv-row">
        <input class="rv-name" data-rv="nome" data-g="${g}" data-i="${i}" value="${esc(x.nome)}" maxlength="70" placeholder="O que comeu" aria-label="Alimento">
        <label class="rv-num"><input data-rv="kcal" data-g="${g}" data-i="${i}" inputmode="numeric" value="${Math.round(x.kcal)}" aria-label="Calorias"><span>kcal</span></label>
        <button class="icon-btn sm" data-action="lg-del-item" data-g="${g}" data-i="${i}" aria-label="Remover ${esc(x.nome)}">${ic('x', 'sm')}</button>
      </div>
      <div class="rv-mac" id="mac-${g}-${i}">${macroLine(x)}</div>
      ${x.obs ? `<div class="rv-obs">${esc(x.obs)}</div>` : ''}
    </div>`;
  }

  /** Restrições que já vêm de uma característica com botão próprio (ex.: ultraprocessado → Ultraprocessados). */
  const covered = () => {
    const out = {};
    for (const [tag, id] of Object.entries(S.TAG_CORTE)) if (D.TAGS_MANUAIS.includes(tag)) out[id] = tag;
    return out;
  };
  /** Se a IA marcou só a restrição ("corte:ultra"), acende a característica correspondente, para dar para desmarcar. */
  function tagsForReview(tags) {
    const out = new Set(tags);
    for (const [id, tag] of Object.entries(covered())) if (out.has('corte:' + id)) out.add(tag);
    return [...out];
  }

  function tagPicker(gr, g) {
    const tags = D.TAGS_MANUAIS.map((t) => `<button class="tchip ${D.TAGS[t].tom} ${gr.tags.includes(t) ? 'on' : ''}" data-action="lg-tag" data-g="${g}" data-tag="${t}" aria-pressed="${gr.tags.includes(t)}">${esc(D.TAGS[t].nome)}</button>`).join('');
    const cov = covered();
    const mine = S.cortesList().filter((c) => c.id !== 'madrugada' && !cov[c.id]);
    const cortes = mine.length
      ? `<span class="eyebrow">Fura alguma restrição?</span><div class="chips">${mine.map((c) => `<button class="tchip bad ${gr.tags.includes('corte:' + c.id) ? 'on' : ''}" data-action="lg-tag" data-g="${g}" data-tag="corte:${c.id}" aria-pressed="${gr.tags.includes('corte:' + c.id)}">${esc(c.nome)}</button>`).join('')}</div>`
      : '';
    return `<details class="rv-tags" ${gr.tags.length ? '' : ''}><summary>Características ${gr.tags.filter((t) => D.TAGS[t]).length ? `<span class="muted">· ${gr.tags.filter((t) => D.TAGS[t]).map((t) => esc(D.TAGS[t].nome)).join(', ')}</span>` : ''}</summary>
      <div class="chips">${tags}</div>${cortes}</details>`;
  }

  function groupEdit(gr, g, many) {
    return `<div class="rv-group">
      ${many ? `<span class="eyebrow">Refeição ${g + 1}</span>` : ''}
      <input class="rv-title" data-rv="titulo" data-g="${g}" value="${esc(gr.titulo)}" maxlength="60" placeholder="Nome da refeição" aria-label="Nome da refeição">
      <div class="rv-when">
        <select data-rv="dia" data-g="${g}" aria-label="Dia">${dayOptions(gr.t)}</select>
        <input type="time" data-rv="hora" data-g="${g}" value="${U.hhmm(gr.t)}" aria-label="Horário">
        ${many ? `<button class="icon-btn sm" data-action="lg-del-group" data-g="${g}" aria-label="Remover esta refeição">${ic('trash', 'sm')}</button>` : ''}
      </div>
      <div class="rv-items">${gr.itens.map((x, i) => itemEdit(x, g, i)).join('')}</div>
      <button class="link small" data-action="lg-add-item" data-g="${g}">${ic('plus', 'xs')} Item</button>
      ${tagPicker(gr, g)}
    </div>`;
  }

  /** Prévia do que muda com este registro (mesmo motor da tela Agora). */
  function previewHTML() {
    const groups = validGroups();
    const d = lg.draft;
    const out = [];
    if (groups.length) {
      const base = S.state.log.filter((e) => e.id !== lg.editId);
      const drafts = groups.map((g) => S.makeEntry({ t: g.t, itens: g.itens, tags: g.tags, titulo: g.titulo, src: 'texto' }));
      const all = base.concat(drafts).sort((a, b) => a.t - b.t);
      const cfg = S.cfg();
      const total = drafts.reduce((a, e) => a + e.kcal, 0);
      const p = drafts.reduce((a, e) => a + e.p, 0);
      out.push(`<div class="pv-total"><b>~${n0(total)} kcal</b>${p ? `<span>proteína ${n0(p)} g</span>` : ''}</div>`);
      const latest = drafts.reduce((a, b) => (b.t > a.t ? b : a));
      const lastMealT = Math.max(0, ...base.filter(E.isMeal).map((e) => e.t));
      if (!E.isMeal(latest)) out.push(`<p>${ic('check', 'sm')}<span>Não quebra o jejum.</span></p>`);
      else if (latest.t >= lastMealT) {
        const plan = E.planOf(all, latest, cfg);
        if (plan) {
          const now = Date.now();
          out.push(plan.overnight
            ? `<p>${ic('moon', 'sm')}<span>Com isso, a cozinha fecha: jejum até <b>${U.whenLabel(plan.ate, now)}</b>.</span></p>`
            : `<p>${ic('clock', 'sm')}<span>Com isso: próxima refeição às <b>${U.whenLabel(plan.ate, now)}</b> (${U.num(Math.round(plan.gapH * 2) / 2, 1)} h)${plan.leve ? ', <b>leve</b>' : ''}.</span></p>`);
          if (plan.junto > 1 && plan.desde < Math.min(...drafts.map((x) => x.t))) {
            out.push(`<p class="muted small">Somei com o que você registrou às ${U.hhmm(plan.desde)}: conta como uma refeição só (~${n0(plan.kcalJunto)} kcal).</p>`);
          } else if (plan.motivo === 'no_jejum') {
            out.push(`<p class="muted small">Você estava em jejum: comer agora não adianta a próxima refeição.</p>`);
          }
        }
      }
      const k = E.dayOf(latest.t);
      out.push(`<p class="muted small">O dia fica em ~${n0(E.daySummary(all, k).kcal)} kcal (referência ~${n0(cfg.ref)}).</p>`);
    }
    if (d.peso > 0) out.push(`<p>${ic('scale', 'sm')}<span>Peso: <b>${U.num(d.peso)} kg</b></span></p>`);
    return out.join('');
  }
  const refreshPreview = () => {
    const el = $('#rv-prev');
    if (el) el.innerHTML = previewHTML();
  };

  function showReview() {
    const d = lg.draft;
    const editing = !!lg.editId;
    const many = d.groups.length > 1;
    const empty = !d.groups.length && !(d.peso > 0);
    const title = editing ? 'Editar' : empty ? 'Não registrei nada' : 'Confere aí';
    const scroll = $('.sheet') ? $('.sheet').scrollTop : 0;
    paint(`${head(title, editing ? '' : 'As calorias são estimativas. Ajuste se souber melhor.')}
      ${d.transcricao && lg.audio ? `<div class="lg-said">“${esc(d.transcricao)}”</div>` : ''}
      ${d.comentario ? `<p class="ai-say">${ic('spark', 'sm')}<span>${esc(d.comentario)}</span></p>` : ''}
      ${d.duvidas && d.duvidas.length ? `<form data-lg="answer" class="lg-ask"><label class="field"><span>${d.duvidas.map(esc).join(' · ')}</span><div class="row"><input name="a" type="text" placeholder="Responder para ajustar" maxlength="160"><button class="btn sm" type="submit">Ajustar</button></div></label></form>` : ''}
      ${d.groups.map((gr, g) => groupEdit(gr, g, many)).join('')}
      ${d.peso > 0 ? `<div class="rv-item rv-weight">${ic('scale', 'sm')}<span>Peso de hoje</span><label class="rv-num"><input data-rv="peso" inputmode="decimal" value="${String(d.peso).replace('.', ',')}" aria-label="Peso"><span>kg</span></label><button class="icon-btn sm" data-action="lg-del-peso" aria-label="Não registrar o peso">${ic('x', 'sm')}</button></div>` : ''}
      ${!editing && !d.groups.length ? `<button class="btn block ghost" data-action="lg-add-group">${ic('plus', 'sm')} Adicionar refeição</button>` : ''}
      <div class="rv-prev" id="rv-prev">${previewHTML()}</div>
      <div class="grid2">
        <button class="btn primary" data-action="lg-ok" ${empty ? 'disabled' : ''}>${ic('check', 'sm')} ${editing ? 'Salvar' : 'Registrar'}</button>
        ${editing ? `<button class="btn danger ghost" data-action="lg-delete">${ic('trash', 'sm')} Excluir</button>` : `<button class="btn" data-action="lg-redo">${lg.audio ? 'Falar de novo' : lg.image ? 'Outra foto' : 'Reescrever'}</button>`}
      </div>
      <button class="link small lg-alt" data-action="lg-close">${editing ? 'Cancelar' : 'Descartar'}</button>`);
    const sh = $('.sheet');
    if (sh) sh.scrollTop = scroll;
  }

  function showCoachConfirm() {
    paint(`${head('O que entendi')}
      <form data-lg="coach" class="fields">
        <textarea name="t" rows="4" maxlength="1500" aria-label="Mensagem para o coach">${esc(lg.text)}</textarea>
        <button class="btn primary block" type="submit">Enviar ao coach</button>
      </form>
      <div class="grid2"><button class="btn" data-action="lg-go" data-mode="voz">Falar de novo</button><button class="btn ghost" data-action="lg-close">Cancelar</button></div>`);
  }

  // ===========================================================================
  // Sem IA: "no olho"
  // ===========================================================================
  function showManual() {
    lg.mode = 'manual';
    if (!lg.draft || !lg.draft.manual) {
      lg.draft = { manual: true, size: 'normal', groups: [{ t: defaultTime(), titulo: '', itens: [{ nome: '', qtd: '', kcal: 500, p: 0, c: 0, f: 0, fibra: 0, sodio: 0, obs: '' }], tags: [] }], peso: 0, duvidas: [] };
    }
    const d = lg.draft;
    const gr = d.groups[0];
    const it = gr.itens[0];
    paint(`${head('No olho', 'Sem IA: escolha o tamanho. Dá para ajustar as calorias.')}
      <input class="rv-title" data-rv="titulo" data-g="0" value="${esc(gr.titulo)}" maxlength="60" placeholder="O que foi? (ex.: pizza, marmita)" aria-label="O que foi">
      <div class="sizes">${D.TAMANHOS.map((s) => `<button class="size ${d.size === s.id ? 'on' : ''}" data-action="lg-size" data-id="${s.id}" aria-pressed="${d.size === s.id}"><b>${esc(s.nome)}</b><span>~${n0(s.kcal)} kcal</span><small>${esc(s.ex)}</small></button>`).join('')}
        <button class="size ${d.size === 'zero' ? 'on' : ''}" data-action="lg-size" data-id="zero" aria-pressed="${d.size === 'zero'}"><b>Só bebida zero</b><span>0 kcal</span><small>água, café puro, chá, refri zero</small></button></div>
      <div class="rv-when">
        <label class="rv-num"><input data-rv="kcal" data-g="0" data-i="0" inputmode="numeric" value="${Math.round(it.kcal)}" aria-label="Calorias"><span>kcal</span></label>
        <select data-rv="dia" data-g="0" aria-label="Dia">${dayOptions(gr.t)}</select>
        <input type="time" data-rv="hora" data-g="0" value="${U.hhmm(gr.t)}" aria-label="Horário">
      </div>
      ${tagPicker(gr, 0)}
      <div class="rv-prev" id="rv-prev">${previewHTML()}</div>
      <button class="btn primary block" data-action="lg-ok">${ic('check', 'sm')} Registrar</button>
      ${S.state.settings.apiKey ? '<button class="link small lg-alt" data-action="lg-go" data-mode="texto">Prefiro que a IA estime</button>' : ''}`);
  }

  // ===========================================================================
  // Editar uma entrada
  // ===========================================================================
  function edit(id) {
    const e = S.findEntry(id);
    if (!e) return;
    open({ editId: id, editSrc: e.src, editIa: e.ia, editCriado: e.criado, mode: e.src });
    lg.draft = {
      transcricao: '', comentario: '', proxima: null, agora: [], cha: '', duvidas: [], peso: 0,
      groups: [{
        t: e.t,
        titulo: e.titulo,
        itens: e.itens.length ? e.itens.map((i) => ({ ...i })) : [{ nome: e.titulo, qtd: '', kcal: e.kcal, p: e.p, c: e.c, f: e.f, fibra: e.fibra, sodio: e.sodio, obs: '' }],
        tags: tagsForReview(e.tags),
      }],
    };
    showReview();
  }

  // ===========================================================================
  // Gravar
  // ===========================================================================
  function confirm() {
    const d = lg.draft;
    const sizeName = d.manual ? (D.TAMANHOS.find((s) => s.id === d.size) || { nome: 'Bebida zero' }).nome : '';
    const groups = d.groups
      .map((g) => {
        const titulo = String(g.titulo || '').trim();
        const itens = g.itens
          .map((i) => ({ ...i, nome: i.nome.trim() || (d.manual ? titulo || sizeName : '') }))
          .filter((i) => i.nome || i.kcal > 0)
          .map((i) => ({ ...i, nome: i.nome || titulo || 'Item' }));
        return { ...g, titulo, itens };
      })
      .filter((g) => g.itens.length);
    const peso = d.peso >= 30 && d.peso <= 400 ? d.peso : 0;
    if (!groups.length && !peso) return toast('Não há nada para registrar.');
    if (groups.some((g) => g.t > Date.now() + 10 * E.MIN)) return toast('O horário está no futuro. Confira a hora.');
    const editing = !!lg.editId;
    let latest = 0;
    groups.forEach((g, i) => {
      if (g.t >= groups[latest].t) latest = i;
    });
    const ia = d.comentario || d.proxima || (d.agora && d.agora.length) || d.cha ? { comentario: d.comentario || '', proxima: d.proxima || null, agora: d.agora || [], cha: d.cha || '' } : null;
    const entries = groups.map((g, i) => ({
      id: editing && i === 0 ? lg.editId : undefined,
      t: g.t,
      criado: editing ? lg.editCriado : Date.now(),
      src: editing ? lg.editSrc : SRC[lg.mode] || 'texto',
      titulo: g.titulo || sizeName,
      itens: g.itens,
      tags: g.tags,
      ia: editing ? lg.editIa : i === latest ? ia : null,
    }));
    const rec = S.commit({ entries, peso, replace: editing ? lg.editId : null });
    const total = entries.reduce((a, e) => a + e.itens.reduce((s, x) => s + (x.kcal || 0), 0), 0);
    const bits = [];
    if (entries.length) bits.push(`~${n0(total)} kcal`);
    if (peso) bits.push(`${U.num(peso)} kg`);
    const speakText = editing ? '' : d.comentario;
    App.afterLog(rec, `${editing ? 'Salvo' : 'Registrado'}: ${bits.join(' · ')}`, speakText);
  }

  function removeEntry() {
    const id = lg.editId;
    const e = S.findEntry(id);
    close();
    if (!e) return;
    const rec = S.remove(id);
    App.render();
    toast(`Excluído: ${e.titulo}`, {
      label: 'Desfazer',
      fn: () => {
        S.undo(rec);
        App.render();
      },
    });
  }

  // ===========================================================================
  // Edição dentro da conferência
  // ===========================================================================
  function setWhen(gr, dia, hora) {
    const k = dia || U.key(new Date(gr.t));
    const h = /^\d{2}:\d{2}$/.test(hora || '') ? hora : U.hhmm(gr.t);
    gr.t = E.at(k, h);
  }

  function onInput(e) {
    const el = e.target;
    if (!lg || !lg.draft || !el.dataset || !el.dataset.rv) return;
    const d = lg.draft;
    const k = el.dataset.rv;
    const gr = d.groups[Number(el.dataset.g)];
    const x = gr && gr.itens[Number(el.dataset.i)];
    if (k === 'titulo' && gr) gr.titulo = el.value;
    else if (k === 'nome' && x) x.nome = el.value;
    else if (k === 'kcal' && x) {
      const nk = Math.max(0, Math.round(num(el.value)));
      if (x.kcal > 0 && nk > 0) {
        // os outros números acompanham as calorias
        const r = nk / x.kcal;
        for (const f of ['p', 'c', 'f', 'fibra', 'sodio']) x[f] = (x[f] || 0) * r;
      }
      x.kcal = nk;
      const m = $(`#mac-${el.dataset.g}-${el.dataset.i}`);
      if (m) m.innerHTML = macroLine(x);
    } else if (k === 'peso') d.peso = Math.max(0, num(el.value));
    else return;
    refreshPreview();
  }

  function onChange(e) {
    const el = e.target;
    if (!lg || !lg.draft || !el.dataset || !el.dataset.rv) return;
    const gr = lg.draft.groups[Number(el.dataset.g)];
    if (!gr) return;
    if (el.dataset.rv === 'dia') setWhen(gr, el.value, null);
    else if (el.dataset.rv === 'hora') setWhen(gr, null, el.value);
    else return;
    refreshPreview();
  }

  function onSubmit(e) {
    const form = e.target.closest && e.target.closest('form[data-lg]');
    if (!form || !lg) return;
    e.preventDefault();
    const fd = new FormData(form);
    const kind = form.dataset.lg;
    if (kind === 'text' || kind === 'coach') {
      const text = String(fd.get('t') || '').trim();
      if (!text) return toast('Escreva alguma coisa.');
      if (lg.coach) {
        close();
        App.sendToCoach(text);
        return;
      }
      lg.text = text;
      lg.audio = null;
      lg.image = null;
      process();
    } else if (kind === 'photo') {
      lg.text = String(fd.get('t') || '').trim();
      lg.audio = null;
      process();
    } else if (kind === 'answer') {
      const a = String(fd.get('a') || '').trim();
      if (!a) return;
      const base = lg.draft.transcricao || lg.text || (lg.image ? 'Refeição da foto.' : '');
      lg.text = `${base}\nEsclarecimento: ${a}`;
      lg.audio = null;
      process();
    }
  }

  // ===========================================================================
  // Ações (cliques)
  // ===========================================================================
  Object.assign(App.actions, {
    'lg-go': (el) => lg && start(el.dataset.mode),
    'lg-close': () => close(),
    'lg-stop': () => finishRecording(),
    'lg-retry': () => lg && (lg.audio || lg.text || lg.image) && process(),
    'lg-photo-again': () => lg && pickPhoto(),
    'lg-redo': () => {
      if (!lg) return;
      if (lg.audio) return startRecording();
      if (lg.image) return pickPhoto();
      showText();
    },
    'lg-ok': () => lg && lg.draft && confirm(),
    'lg-delete': () => lg && lg.editId && removeEntry(),
    'lg-del-item'(el) {
      const gr = lg && lg.draft && lg.draft.groups[Number(el.dataset.g)];
      if (!gr) return;
      gr.itens.splice(Number(el.dataset.i), 1);
      if (!gr.itens.length && lg.draft.groups.length > 1) lg.draft.groups.splice(Number(el.dataset.g), 1);
      showReview();
    },
    'lg-add-item'(el) {
      const gr = lg && lg.draft && lg.draft.groups[Number(el.dataset.g)];
      if (!gr) return;
      gr.itens.push({ nome: '', qtd: '', kcal: 0, p: 0, c: 0, f: 0, fibra: 0, sodio: 0, obs: '' });
      showReview();
      const inputs = document.querySelectorAll(`#lg .rv-name[data-g="${el.dataset.g}"]`);
      if (inputs.length) inputs[inputs.length - 1].focus();
    },
    'lg-add-group'() {
      if (!lg || !lg.draft) return;
      lg.draft.groups.push({ t: defaultTime(), titulo: '', itens: [{ nome: '', qtd: '', kcal: 0, p: 0, c: 0, f: 0, fibra: 0, sodio: 0, obs: '' }], tags: [] });
      showReview();
    },
    'lg-del-group'(el) {
      if (!lg || !lg.draft) return;
      lg.draft.groups.splice(Number(el.dataset.g), 1);
      showReview();
    },
    'lg-del-peso'() {
      if (!lg || !lg.draft) return;
      lg.draft.peso = 0;
      showReview();
    },
    'lg-tag'(el) {
      const gr = lg && lg.draft && lg.draft.groups[Number(el.dataset.g)];
      if (!gr) return;
      const t = el.dataset.tag;
      const off = gr.tags.includes(t);
      gr.tags = off ? gr.tags.filter((x) => x !== t) : [...gr.tags, t];
      if (off && S.TAG_CORTE[t]) gr.tags = gr.tags.filter((x) => x !== 'corte:' + S.TAG_CORTE[t]);
      // proteína: "boa" e "pouca" não convivem
      if (t === 'boa_proteina' && gr.tags.includes(t)) gr.tags = gr.tags.filter((x) => x !== 'pouca_proteina');
      el.classList.toggle('on', gr.tags.includes(t));
      el.setAttribute('aria-pressed', gr.tags.includes(t));
      refreshPreview();
    },
    'lg-size'(el) {
      if (!lg || !lg.draft || !lg.draft.manual) return;
      const d = lg.draft;
      d.size = el.dataset.id;
      const s = D.TAMANHOS.find((x) => x.id === d.size);
      d.groups[0].itens[0].kcal = s ? s.kcal : 0;
      showManual();
    },
  });

  const root = document.getElementById('modal-root');
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('submit', onSubmit);
  const photo = document.getElementById('photo-input');
  if (photo) photo.addEventListener('change', onPhoto);

  window.LogUI = {
    chooser,
    start,
    edit,
    coachVoice() {
      if (!S.state.settings.apiKey) {
        toast('Cole a chave do Gemini em Ajustes.');
        return App.go('ajustes');
      }
      open({ coach: true, mode: 'voz' });
      startRecording();
    },
  };
})();

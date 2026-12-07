/* Gráficos em SVG puro (sem bibliotecas, funciona offline). */
(function (g) {
  'use strict';
  const U = g.U;
  const S = g.Store;

  /** Anel de progresso (sem texto: o texto fica no HTML por cima). */
  function ring({ pct, size = 168, stroke = 10, label = '' }) {
    const m = size / 2;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const p = U.clamp(pct || 0, 0, 1);
    return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${U.esc(label)}">
      <circle class="ring-track" cx="${m}" cy="${m}" r="${r}" fill="none" stroke-width="${stroke}"/>
      <circle class="ring-arc" cx="${m}" cy="${m}" r="${r}" fill="none" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p)).toFixed(1)}" stroke-opacity="${p > 0.004 ? 1 : 0}"
        transform="rotate(-90 ${m} ${m})"/>
    </svg>`;
  }

  // W = largura real em pixels (quem chama mede o espaço), para o texto não crescer em telas largas.
  const largura = (W) => Math.max(260, Math.round(W) || 340);

  /**
   * Calorias dos dias da semana contra a faixa de referência (ref ± 150).
   * Sem vermelho de "fracasso": até 10% acima é ok; mais que isso fica âmbar.
   * A referência aparece no cabeçalho do cartão, não aqui (não briga com o número das barras).
   */
  function weekBars(wk, largo) {
    const W = largura(largo), H = W > 520 ? 190 : 160, pad = { l: 8, r: 8, t: 18, b: 22 };
    const ref = wk.ref;
    const max = Math.max(ref * 1.3, ...wk.days.map((d) => d.kcal)) * 1.05;
    const bw = (W - pad.l - pad.r) / wk.days.length;
    const y = (v) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
    const bandTop = y(ref + 150);
    const bandBot = y(Math.max(0, ref - 150));
    let bars = '';
    wk.days.forEach((d, i) => {
      const w = Math.min(bw * 0.6, 46);
      const x = pad.l + i * bw + (bw - w) / 2;
      const label = U.parse(d.k).toLocaleDateString('pt-BR', { weekday: 'narrow' }).toUpperCase();
      if (d.kcal > 0) {
        const cls = d.kcal > ref * 1.35 ? 'hi2' : d.kcal > ref * 1.1 ? 'hi' : 'ok';
        const top = y(d.kcal);
        bars += `<rect class="wb ${cls}${d.hoje ? ' today' : ''}" x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${(H - pad.b - top).toFixed(1)}" rx="6"><title>${U.dateLabel(d.k)} · ${d.kcal} kcal</title></rect>
          <text class="wv" x="${(x + w / 2).toFixed(1)}" y="${(top - 5).toFixed(1)}" text-anchor="middle">${U.num(d.kcal, 0)}</text>`;
      } else {
        bars += `<rect class="wb none" x="${x.toFixed(1)}" y="${(H - pad.b - 4).toFixed(1)}" width="${w.toFixed(1)}" height="4" rx="2"/>`;
      }
      bars += `<text class="wl${d.hoje ? ' today' : ''}" x="${(x + w / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${label}</text>`;
    });
    return `<svg class="wbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calorias de cada dia da semana; referência ~${U.num(ref, 0)} kcal">
      <rect class="wband" x="${pad.l}" y="${bandTop.toFixed(1)}" width="${W - pad.l - pad.r}" height="${(bandBot - bandTop).toFixed(1)}" rx="4"/>
      ${bars}
    </svg>`;
  }

  /** Peso: pontos, média de 7 dias e as metas. */
  function weightChart(largo) {
    const pr = S.state.profile;
    const W = largura(largo), H = W > 520 ? 250 : 220, pad = { l: 40, r: 12, t: 14, b: 26 };
    const ws = S.weightsSorted();
    const hoje = U.key();
    const first = ws[0].date < pr.inicio ? ws[0].date : pr.inicio;
    const lastDate = ws[ws.length - 1].date;
    const spanDays = Math.max(28, U.diffDays(first, hoje > lastDate ? hoje : lastDate) + 7);
    const kgs = ws.map((w) => w.kg);
    const top = Math.max(...kgs) + 2;
    let bottom = Math.min(...kgs, pr.meta1 || Infinity) - 2;
    if (top - bottom < 10) bottom = top - 10;

    const x = (d) => pad.l + (d / spanDays) * (W - pad.l - pad.r);
    const y = (kg) => pad.t + ((top - kg) / (top - bottom)) * (H - pad.t - pad.b);
    const dayOf = (k) => U.diffDays(first, k);

    const tick = top - bottom > 20 ? 5 : 2;
    let grid = '';
    for (let kg = Math.ceil(bottom / tick) * tick; kg <= top; kg += tick) {
      grid += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(kg).toFixed(1)}" y2="${y(kg).toFixed(1)}" class="gl"/>
        <text x="${pad.l - 6}" y="${(y(kg) + 4).toFixed(1)}" text-anchor="end" class="gt">${kg}</text>`;
    }
    let xt = '';
    const tickEvery = spanDays > 120 ? 56 : spanDays > 70 ? 28 : 14;
    for (let d = 0; d <= spanDays; d += tickEvery) {
      // a última data encosta na borda: alinha pela direita para não ser cortada
      const fim = x(d) > W - 22;
      xt += `<text x="${(fim ? W - 2 : x(d)).toFixed(1)}" y="${H - 6}" text-anchor="${fim ? 'end' : 'middle'}" class="gt">${U.dateLabel(U.addDays(first, d))}</text>`;
    }
    const metaLine = (kg, txt) =>
      kg > bottom && kg < top
        ? `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(kg).toFixed(1)}" y2="${y(kg).toFixed(1)}" class="meta"/>
           <text x="${W - pad.r}" y="${(y(kg) - 4).toFixed(1)}" text-anchor="end" class="gt meta-t">${txt} ${U.num(kg)} kg</text>`
        : '';
    const maPts = ws.map((w) => [dayOf(w.date), S.ma7(w.date)]).filter((p) => p[1] != null);
    const maPath = maPts.length > 1 ? `<polyline class="ma" points="${maPts.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')}"/>` : '';
    const dots = ws.map((w) => `<circle cx="${x(dayOf(w.date)).toFixed(1)}" cy="${y(w.kg).toFixed(1)}" r="3.4" class="dot"/>`).join('');

    return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico do peso ao longo do tempo">
      ${grid}${xt}${metaLine(pr.meta1, 'meta 1:')}${pr.metaFinal !== pr.meta1 ? metaLine(pr.metaFinal, 'meta final:') : ''}${maPath}${dots}
    </svg>`;
  }

  g.Charts = { ring, weekBars, weightChart };
})(typeof window !== 'undefined' ? window : globalThis);

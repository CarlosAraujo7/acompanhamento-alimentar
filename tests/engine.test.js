/* Testes do motor (node --test tests/). Sem dependências: carrega os scripts do app no globalThis. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const root = path.join(__dirname, '..');
require(path.join(root, 'js/util.js'));
require(path.join(root, 'js/data.js'));
require(path.join(root, 'js/engine.js'));
const { U, Engine: E } = globalThis;

const DAY = '2026-12-07';
const t = (hhmm, k = DAY) => E.at(k, hhmm);
const meal = (hhmm, kcal, extra = {}, k = DAY) => ({ t: t(hhmm, k), kcal, tags: [], ...extra });
const cfg = { abre: '11:00', fecha: '21:30', ref: 1800, evitarCafeina: false, refriZero: true };
const hm = (ms) => U.whenLabel(ms, t('12:00'));

test('o tamanho da refeição define a espera (3, 4, 6, 8 h)', () => {
  const cases = [[150, 3], [450, 4], [800, 6], [1200, 8]];
  for (const [kcal, h] of cases) {
    const p = E.plans([meal('10:00', kcal)], cfg).plans[0];
    assert.equal(p.gapH, h, `${kcal} kcal → ${h} h`);
    assert.equal(p.overnight, false);
  }
});

test('café puro e água não quebram o jejum', () => {
  const st = E.status([meal('09:00', 5)], cfg, t('10:00'));
  assert.equal(st.plan, null);
  assert.equal(st.modo, 'manha'); // antes da janela abrir
});

test('3 miojos às 14h com o dia leve: jantar leve antes de fechar, sem pular a noite', () => {
  const p = E.plans([meal('14:00', 1143, { tags: ['ultraprocessado', 'muito_sal'] })], cfg).plans[0];
  // 8 h cairia às 22:00, depois da cozinha (21:30); dia em 63% da referência → jantar leve
  assert.equal(p.motivo, 'jantar_leve');
  assert.equal(hm(p.ate), '20:00');
  assert.equal(p.leve, true);
  assert.equal(p.overnight, false);
});

test('3 miojos às 12h: 8 h de jejum, próxima leve', () => {
  const p = E.plans([meal('12:00', 1143)], cfg).plans[0];
  assert.equal(hm(p.ate), '20:00');
  assert.equal(p.gapH, 8);
  assert.equal(p.leve, true);
});

test('refeição pesada à tarde com o dia cheio: cozinha fecha, jejum noturno de até 16 h', () => {
  const p = E.plans([meal('09:00', 500), meal('15:00', 1143)], cfg).plans[1];
  assert.equal(p.overnight, true);
  assert.equal(p.motivo, 'fecha');
  assert.equal(hm(p.ate), 'amanhã 07:00'); // 15:00 + 16 h (teto), antes da janela das 11:00
  assert.ok(p.gapH <= E.MAX_FAST_H);
});

test('jantar depois da cozinha fechar: jejum até a janela de amanhã (12 a 16 h)', () => {
  const p = E.plans([meal('22:30', 700)], cfg).plans[0];
  assert.equal(p.overnight, true);
  assert.equal(p.motivo, 'tarde');
  assert.equal(hm(p.ate), 'amanhã 11:00');
  assert.ok(p.gapH >= E.MIN_NIGHT_H && p.gapH <= E.MAX_FAST_H);
});

test('jantar à meia-noite e meia: mínimo de 12 h de jejum', () => {
  const p = E.plans([meal('00:30', 600, {}, '2026-12-08')], cfg).plans[0];
  assert.equal(p.k, DAY); // madrugada conta para a noite anterior
  assert.equal(p.overnight, true);
  assert.equal(U.hhmm(p.ate), '12:30');
});

test('beliscada no meio do jejum não zera o relógio', () => {
  const ps = E.plans([meal('12:00', 900), meal('16:30', 120)], cfg).plans;
  assert.equal(hm(ps[0].ate), '18:00');
  assert.equal(ps[1].motivo, 'beliscada');
  assert.equal(hm(ps[1].ate), '18:30'); // só garante 2 h, não 3 h a partir da beliscada
});

test('beliscada no jejum da noite não estica a noite', () => {
  const ps = E.plans([meal('20:00', 700), meal('23:00', 150)], cfg).plans;
  assert.equal(ps[0].overnight, true);
  assert.equal(ps[1].overnight, true);
  assert.equal(ps[1].ate, ps[0].ate);
});

test('o que vem até 1 h depois soma: é a mesma refeição', () => {
  // 3 miojos às 14:00 + um prato de 500 kcal às 14:20 = ~1.643 kcal numa sentada só (pesada, contada das 14:20)
  const ps = E.plans([meal('14:00', 1143), meal('14:20', 500)], cfg).plans;
  assert.equal(ps[1].junto, 2);
  assert.equal(ps[1].kcalJunto, 1643);
  assert.equal(ps[1].desde, t('14:00'));
  assert.equal(ps[1].tier.id, 'pesada');
  assert.ok(ps[1].ate > ps[0].ate, 'comer mais nunca adianta a próxima');
  // sobremesa 20 min depois de um prato cheio: soma, e o relógio conta da sobremesa
  const sob = E.plans([meal('12:00', 900), meal('12:20', 120)], cfg).plans[1];
  assert.equal(sob.motivo, 'tamanho');
  assert.equal(hm(sob.ate), '18:20');
  // a mais de 1 h não soma
  assert.equal(E.plans([meal('12:00', 900), meal('13:30', 500)], cfg).plans[1].junto, 1);
});

test('comer de novo no meio do jejum nunca adianta a próxima refeição', () => {
  const ps = E.plans([meal('12:00', 1200), meal('15:00', 500)], cfg).plans;
  assert.equal(hm(ps[0].ate), '20:00');
  assert.equal(ps[1].motivo, 'no_jejum');
  assert.equal(hm(ps[1].ate), '20:00'); // 15:00 + 4 h seria 19:00
  assert.match(E.explain(ps[1], cfg)[0], /não adianta/);

  // propriedade: em qualquer sequência, a próxima refeição nunca fica mais cedo por ter comido no meio do jejum
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let n = 0; n < 300; n++) {
    const entries = [];
    let at = t('07:00') + Math.floor(rnd() * 6) * E.H;
    for (let i = 0; i < 4; i++) {
      entries.push({ t: at, kcal: Math.round(60 + rnd() * 1400), tags: [] });
      at += Math.round((10 + rnd() * 360) * E.MIN);
    }
    const p = E.plans(entries, cfg).plans;
    for (let i = 1; i < p.length; i++) {
      if (p[i - 1].ate > p[i].t) assert.ok(p[i].ate >= p[i - 1].ate, JSON.stringify(entries.map((x) => [U.hhmm(x.t), x.kcal])));
      assert.ok(p[i].ate - p[i].t <= E.MAX_FAST_H * E.H);
    }
  }
});

test('mealOf junta a refeição em vários registros', () => {
  const entries = [
    meal('14:00', 1143, { titulo: '3 miojos', p: 25, tags: ['muito_sal'], ia: { comentario: 'pesada' } }),
    meal('14:20', 500, { titulo: 'Pão com ovo', p: 20, tags: ['caseira'] }),
  ];
  const plan = E.plans(entries, cfg).plans[1];
  const m = E.mealOf(entries, plan);
  assert.equal(m.titulo, '3 miojos + Pão com ovo');
  assert.equal(m.kcal, 1643);
  assert.equal(m.p, 45);
  assert.deepEqual(m.tags.sort(), ['caseira', 'muito_sal']);
  assert.equal(m.ia.comentario, 'pesada'); // o comentário da IA da primeira parte continua valendo
  assert.equal(E.nowActions(m, plan)[0].ic, 'agua'); // o sal do miojo conta
});

test('dia muito acima da referência cedo: jantar leve em vez de fechar até a madrugada', () => {
  // 2.300 kcal até o meio-dia: fechar faria o jejum acabar às 04:00 → jantar leve
  const p = E.plans([meal('08:00', 800), meal('12:00', 1500)], cfg).plans[1];
  assert.equal(p.overnight, false);
  assert.equal(p.motivo, 'jantar_leve');
  assert.equal(hm(p.ate), '20:00');
});

test('status: em jejum mostra quanto falta e o progresso', () => {
  const st = E.status([meal('14:00', 1143)], cfg, t('17:00'));
  assert.equal(st.modo, 'jejum');
  assert.equal(st.ate, t('20:00'));
  assert.ok(Math.abs(st.pct - 0.5) < 0.01);
});

test('status: jejum acabou → liberado até a cozinha fechar; depois, fechada até amanhã', () => {
  const entries = [meal('18:00', 500)];
  const lib = E.status(entries, cfg, t('22:00'));
  assert.equal(lib.modo, 'fechada'); // 18:00 + 4 h passaria das 21:30: a própria refeição fechou a cozinha
  const st = E.status([meal('16:00', 500)], cfg, t('20:30'));
  assert.equal(st.modo, 'liberado');
  assert.equal(st.ate, t('21:30'));
  const noite = E.status([meal('16:00', 500)], cfg, t('22:00'));
  assert.equal(noite.modo, 'fechada');
  assert.equal(noite.ate, t('08:00', '2026-12-08')); // pulou o jantar: no máximo 16 h desde as 16:00
});

test('status: sem dado recente, de manhã espera a janela abrir', () => {
  const st = E.status([], cfg, t('08:00', '2026-12-08'));
  assert.equal(st.modo, 'manha');
  assert.equal(st.ate, t('11:00', '2026-12-08'));
});

test('status: jejum da noite pelo plano, já de manhã', () => {
  const st = E.status([meal('20:00', 700)], cfg, t('08:00', '2026-12-08'));
  assert.equal(st.modo, 'manha');
  assert.equal(st.ate, t('11:00', '2026-12-08'));
});

test('status: jejum nunca passa de 16 h (refeição pesada às 15h → liberado às 7h)', () => {
  const entries = [meal('09:00', 500), meal('15:00', 1143)];
  assert.equal(E.status(entries, cfg, t('06:30', '2026-12-08')).modo, 'manha');
  const st = E.status(entries, cfg, t('07:30', '2026-12-08'));
  assert.equal(st.modo, 'liberado');
  // pulou o jantar e já são 23h: 17 h sem comer → não manda esperar até amanhã
  assert.equal(E.status([meal('06:00', 400)], cfg, t('23:00')).modo, 'liberado');
});

test('ações imediatas: água se salgado, caminhada se carboidrato, dentes à noite', () => {
  const e1 = meal('14:00', 1143, { tags: ['muito_sal', 'carbo_refinado'] });
  const a1 = E.nowActions(e1, E.plans([e1], cfg).plans[0]).map((a) => a.ic);
  assert.deepEqual(a1, ['agua', 'andar']);
  const e2 = meal('21:00', 900, { tags: [] });
  const a2 = E.nowActions(e2, E.plans([e2], cfg).plans[0]).map((a) => a.ic);
  assert.ok(a2.includes('sofa') && a2.includes('dente'));
});

test('chá: respeita quem evita cafeína e o horário', () => {
  for (let seed = 0; seed < 20; seed++) {
    assert.equal(E.teaFor({ hour: 10, evitarCafeina: true, seed }).cafeina, false);
    assert.equal(E.teaFor({ hour: 17, seed }).cafeina, false);
  }
  assert.equal(E.pickTea('chá mate', { hour: 20, evitarCafeina: false }).cafeina, false); // mate à noite → troca
  assert.equal(E.pickTea('hortelã', { hour: 20 }).id, 'hortela');
});

test('fome: perto do fim antecipa; longe, válvula de escape com proteína', () => {
  const entries = [meal('14:00', 1143)];
  const perto = E.hungerHelp(E.status(entries, cfg, t('19:30')), cfg, t('19:30'), null);
  assert.equal(perto.antecipar, true);
  const longe = E.hungerHelp(E.status(entries, cfg, t('15:00')), cfg, t('15:00'), null);
  assert.equal(longe.antecipar, false);
  assert.match(longe.passos[longe.passos.length - 1], /proteína/);
});

test('referência: déficit moderado com piso de segurança', () => {
  const r = E.reference({ sexo: 'M', idade: 35, altura: 175, metaFinal: 85 }, 105, { atividade: 1.2, kcalRef: 0 });
  assert.equal(r.ref, 1750);
  assert.equal(r.prot, 110);
  const baixo = E.reference({ sexo: 'M', idade: 60, altura: 160, metaFinal: 60 }, 62, { atividade: 1.2, kcalRef: 0 });
  assert.equal(baixo.ref, 1500);
  const manual = E.reference({ sexo: 'M', idade: 35, altura: 175, metaFinal: 85 }, 105, { atividade: 1.2, kcalRef: 2000 });
  assert.equal(manual.ref, 2000);
});

test('etiquetas derivadas dos números', () => {
  // 3 miojos: 25 g de proteína em 1.143 kcal (9% das calorias) é pouca proteína, mesmo a IA dizendo o contrário
  assert.deepEqual(E.deriveTags({ kcal: 1143, p: 25, sodio: 4224, tags: ['boa_proteina'] }).sort(), ['muito_sal', 'pouca_proteina']);
  assert.ok(E.deriveTags({ kcal: 500, p: 8, tags: [] }).includes('pouca_proteina'));
  assert.ok(E.deriveTags({ kcal: 700, p: 40, tags: ['pouca_proteina'] }).includes('boa_proteina'));
  assert.deepEqual(E.deriveTags({ kcal: 150, p: 2, tags: ['doce'] }), ['doce']); // beliscada: não julga proteína
});

test('jejum noturno entre dois dias', () => {
  const entries = [meal('20:00', 700), meal('11:30', 500, {}, '2026-12-08')];
  assert.equal(E.nightFast(entries, '2026-12-08'), 15.5);
});

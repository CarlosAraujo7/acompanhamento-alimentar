/* Testes do bichinho: acontecimentos, energia que se recupera, crescimento que não volta, conquistas e segurança. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const root = path.join(__dirname, '..');
require(path.join(root, 'js/util.js'));
require(path.join(root, 'js/data.js'));
require(path.join(root, 'js/engine.js'));
require(path.join(root, 'js/pet.js'));
const { Engine: E, Pet: P } = globalThis;

const cfg = { abre: '11:00', fecha: '21:30', ref: 1800, evitarCafeina: false, refriZero: true };
const A = '2026-12-01';
const B = '2026-12-02';
const C = '2026-12-03';
const D = '2026-12-04';
const F = '2026-12-05';
const at = (k, hm) => E.at(k, hm);
let seq = 0;
const meal = (k, hm, kcal, extra = {}) => ({ id: `e${++seq}`, t: at(k, hm), kcal, tags: [], ...extra });
const tipos = (evs) => evs.map((e) => e.tipo);
const count = (evs, tipo) => evs.filter((e) => e.tipo === tipo).length;
const run = (log, now, extra = {}) => P.eventos({ log, cfg, desde: at(A, '00:00'), now, ...extra });
const goodDay = (k) => [meal(k, '11:30', 500, { tags: ['boa_proteina'] }), meal(k, '15:30', 600, { tags: ['com_vegetais'] }), meal(k, '19:30', 500)];

test('dia no plano: jejum da noite, esperas, cozinha fechada; energia sobe e o bichinho brota', () => {
  const log = [meal(A, '19:30', 600), meal(B, '11:30', 500), meal(B, '15:30', 600), meal(B, '19:30', 500)];
  const now = at(C, '09:00');
  const evs = run(log, now);
  assert.equal(count(evs, 'noite'), 1, 'jantar 19:30 → primeira refeição 11:30 = jejum da noite');
  assert.equal(count(evs, 'esperou'), 2);
  assert.equal(count(evs, 'registro'), 4);
  assert.ok(tipos(evs).includes('dia_cozinha'));
  assert.ok(tipos(evs).includes('dia_equilibrado')); // 1.600 de 1.800
  assert.ok(!tipos(evs).some((t) => ['furou', 'beliscou', 'madrugada'].includes(t)));
  const p = P.calc({ log, cfg, weights: [], profile: {}, pet: { nascido: at(A, '00:00') }, now }, evs);
  assert.ok(p.energia >= 75, `energia ${p.energia}`);
  assert.equal(p.estagio.id, 'broto');
  assert.ok(p.novas.includes('primeiro') && p.novas.includes('espera1') && p.novas.includes('noite1'));
});

test('deslizes: comer no meio do jejum, beliscar e comer com a cozinha fechada derrubam a energia', () => {
  const log = [meal(A, '19:30', 600), meal(B, '11:30', 500), meal(B, '13:00', 400), meal(B, '14:30', 150), meal(B, '23:00', 800)];
  const now = at(B, '23:30');
  const evs = run(log, now);
  const furou = evs.find((e) => e.tipo === 'furou');
  assert.ok(furou, 'refeição de 400 kcal às 13:00, com a próxima marcada para 15:30');
  assert.equal(furou.det, '15:30');
  assert.equal(count(evs, 'beliscou'), 1, 'lanche de 150 kcal no meio do jejum');
  assert.equal(count(evs, 'madrugada'), 1, 'pizza às 23:00, cozinha fechada às 21:30');
  const p = P.calc({ log, cfg, weights: [], profile: {}, pet: { nascido: at(A, '00:00') }, now }, evs);
  assert.ok(p.energia < P.BASE, `energia ${p.energia}`);
  assert.ok(p.novas.includes('honesto'), 'registrar o deslize vale uma conquista');
  assert.ok(p.xp > 0, 'registrar continua fazendo crescer, mesmo no dia ruim');
  assert.ok(evs.every((e) => e.xp >= 0), 'crescimento nunca é negativo');
});

test('depois de um deslize, esperar o plano seguinte é "de volta ao plano"', () => {
  const log = [meal(A, '19:30', 600), meal(B, '11:30', 500), meal(B, '13:00', 400), meal(B, '17:00', 500)];
  const now = at(B, '17:10');
  const evs = run(log, now);
  assert.deepEqual(tipos(evs).filter((t) => ['noite', 'furou', 'esperou'].includes(t)), ['noite', 'furou', 'esperou']);
  const p = P.calc({ log, cfg, weights: [], profile: {}, pet: { nascido: at(A, '00:00') }, now }, evs);
  assert.equal(p.contagem.volta, 1);
  assert.ok(p.novas.includes('volta'));
  assert.match(P.fala(p, E.status(log, cfg, now), now), /certinho|Plano cumprido/);
});

test('segurança: jejum acima de 17 h e dia de pouquíssima comida não valem nada', () => {
  const log = [meal(A, '19:30', 600), meal(B, '14:00', 350), meal(B, '18:00', 350)];
  const evs = run(log, at(C, '10:00'));
  const longo = evs.find((e) => e.tipo === 'longo');
  assert.ok(longo, '18 h 30 sem comer');
  assert.equal(longo.h, 0);
  assert.equal(longo.xp, 0);
  assert.ok(!tipos(evs).includes('noite'), 'o jejum de 18 h 30 não vira "jejum da noite cumprido"');
  assert.equal(count(evs, 'esperou'), 1, 'a refeição das 18:00 esperou as 4 h do plano');
  // dia com 700 kcal (39% da referência): sem bônus de "dia equilibrado"
  assert.ok(!tipos(evs).includes('dia_equilibrado'));
  assert.ok(!tipos(evs).includes('dia_exagero'));
});

test('um dia ruim derruba, dois dias bons recuperam', () => {
  const bad = [meal(A, '19:30', 600), meal(B, '11:30', 500), meal(B, '13:00', 1200), meal(B, '14:30', 150), meal(B, '23:00', 1000)];
  const nascido = at(A, '00:00');
  const depoisRuim = at(C, '08:00');
  const p1 = P.calc({ log: bad, cfg, weights: [], profile: {}, pet: { nascido }, now: depoisRuim });
  assert.ok(p1.energia < 45, `depois do dia ruim: ${p1.energia}`);
  assert.ok(tipos(p1.eventos).includes('dia_exagero'));
  assert.ok(tipos(p1.eventos).includes('pesado'));
  const log = [...bad, ...goodDay(C), ...goodDay(D)];
  const p2 = P.calc({ log, cfg, weights: [], profile: {}, pet: { nascido }, now: at(F, '09:00') });
  assert.ok(p2.energia >= 60, `depois de dois dias bons: ${p2.energia}`);
  assert.ok(['bem', 'radiante'].includes(p2.humor.id));
});

test('o crescimento nunca volta: o estágio usa o maior já alcançado', () => {
  const log = [meal(B, '12:00', 500)];
  const p = P.calc({ log, cfg, weights: [], profile: {}, pet: { nascido: at(A, '00:00'), xpMax: 1000 }, now: at(B, '13:00') });
  assert.ok(p.xp < 1000);
  assert.equal(p.xpMax, 1000);
  assert.equal(p.estagio.id, 'ramo');
  assert.equal(p.estagio.prox.id, 'botao');
  assert.equal(p.estagio.falta, 300);
  assert.equal(P.estagioOf(0).id, 'semente');
  assert.equal(P.estagioOf(99999).id, 'flor');
  assert.equal(P.estagioOf(99999).prox, null);
});

test('conquista ganha não aparece de novo como nova', () => {
  const log = [meal(A, '19:30', 600), meal(B, '11:30', 500)];
  const now = at(B, '12:00');
  const p = P.calc({ log, cfg, weights: [], profile: {}, pet: { nascido: at(A, '00:00'), conquistas: { primeiro: 1 } }, now });
  assert.ok(!p.novas.includes('primeiro'));
  assert.ok(p.novas.includes('noite1'));
  assert.equal(p.conquistas.find((c) => c.id === 'primeiro').em, 1);
});

test('o que aconteceu antes do bichinho nascer não conta', () => {
  const log = [meal(A, '19:30', 600), meal(B, '11:30', 500), meal(B, '15:30', 600)];
  const evs = P.eventos({ log, cfg, desde: at(B, '12:00'), now: at(B, '16:00') });
  assert.deepEqual(tipos(evs), ['registro', 'esperou']);
});

test('segundo prato e sobremesa (até 1 h depois) são a mesma refeição: sem "beliscou"', () => {
  const log = [meal(A, '19:30', 600), meal(B, '12:00', 800), meal(B, '12:40', 200)];
  const evs = run(log, at(B, '13:00'));
  assert.equal(count(evs, 'registro'), 3);
  assert.equal(count(evs, 'noite'), 1);
  assert.equal(count(evs, 'beliscou') + count(evs, 'furou'), 0);
});

test('sem registrar por dias: volta ao normal e sente saudade, sem perder energia por isso', () => {
  const log = [meal(A, '12:00', 500), meal(A, '16:00', 500)];
  const p = P.calc({ log, cfg, weights: [], profile: {}, pet: { nascido: at(A, '00:00') }, now: at(A, '12:00') + 8 * 24 * E.H });
  assert.equal(p.energia, P.BASE);
  assert.equal(p.semNoticias, true);
  assert.match(P.fala(p, { modo: 'liberado', ate: null }, at(A, '12:00') + 8 * 24 * E.H), /falta/);
});

test('restrição furada conta uma vez por dia; comer tarde não conta duas vezes', () => {
  const hits = (e) => (e.tags.includes('ultraprocessado') ? ['ultra', 'madrugada'] : []);
  const log = [meal(B, '12:00', 1143, { tags: ['ultraprocessado'] }), meal(B, '18:00', 300, { tags: ['ultraprocessado'] })];
  const evs = run(log, at(C, '09:00'), { hits, temCortes: true });
  const cortes = evs.filter((e) => e.tipo === 'corte');
  assert.equal(cortes.length, 1);
  assert.equal(cortes[0].det, 'ultra');
  assert.ok(!tipos(evs).includes('dia_limpo'));
  const limpo = run([meal(B, '12:00', 500), meal(B, '17:00', 500)], at(C, '09:00'), { hits, temCortes: true });
  assert.ok(tipos(limpo).includes('dia_limpo'));
});

test('falas: dorme com a cozinha fechada, acompanha o jejum e acolhe o deslize', () => {
  const log = [meal(A, '19:30', 600), meal(B, '11:30', 500), meal(B, '13:00', 400)];
  const base = { log, cfg, weights: [], profile: {}, pet: { nascido: at(A, '00:00') } };
  // logo depois do deslize: acolhe e aponta o plano novo
  const n1 = at(B, '13:05');
  const f1 = P.fala(P.calc({ ...base, now: n1 }), E.status(log, cfg, n1), n1);
  assert.match(f1, /acontece|deslize/);
  assert.match(f1, /17:00/);
  // no meio do jejum, mais tarde: acompanha
  const n2 = at(B, '15:00');
  assert.match(P.fala(P.calc({ ...base, now: n2 }), E.status(log, cfg, n2), n2), /falt|esperar/i);
  // à noite, cozinha fechada: dorme
  const n3 = at(B, '23:00');
  const st3 = E.status(log, cfg, n3);
  assert.equal(P.dormindo(st3, n3), true);
  assert.match(P.fala(P.calc({ ...base, now: n3 }), st3, n3), /Zzz/);
  // semente recém-nascida, sem nada registrado
  const n4 = at(C, '12:00');
  const f4 = P.fala(P.calc({ log: [], cfg, weights: [], profile: {}, pet: { nascido: n4 }, now: n4 }), { modo: 'liberado' }, n4, 'Broto');
  assert.match(f4, /semente/);
});

test('conquistas de peso usam a média da última semana', () => {
  const profile = { pesoInicial: 100, meta1: 93 };
  const weights = [{ date: '2026-11-20', kg: 100, inicial: true }, { date: B, kg: 99.0 }, { date: C, kg: 98.6 }, { date: D, kg: 98.8 }];
  const info = P.pesoInfo(weights, profile);
  assert.equal(info.perdido, 1.2);
  assert.equal(info.meta1, false);
  const p = P.calc({ log: [], cfg, weights, profile, pet: { nascido: at(A, '00:00') }, now: at(D, '12:00') });
  assert.ok(p.novas.includes('kg1'));
  assert.ok(!p.novas.includes('kg5'));
  assert.equal(count(p.eventos, 'pesou'), 3);
});

test('energia fica entre 3 e 100', () => {
  const ev = (h, t) => ({ tipo: 'x', t, h, xp: 0 });
  const now = at(B, '12:00');
  assert.equal(P.energiaOf([ev(500, now)], now), 100);
  assert.equal(P.energiaOf([ev(-500, now)], now), 3);
  assert.equal(P.energiaOf([ev(-500, now - 7 * 24 * E.H)], now), P.BASE, 'mais de 6 dias: não pesa mais');
});

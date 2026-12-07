/* Testes do armazenamento: migração da versão antiga, backup sem a chave, desfazer, restrições. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
const root = path.join(__dirname, '..');
require(path.join(root, 'js/util.js'));
require(path.join(root, 'js/data.js'));
require(path.join(root, 'js/engine.js'));
require(path.join(root, 'js/pet.js'));
require(path.join(root, 'js/store.js'));
const { U, Engine: E, Store: S } = globalThis;

const K1 = '2026-12-01';
const at = (k, hm) => E.at(k, hm);
const V2 = {
  v: 2,
  profile: { ok: true, nome: 'Teste', idade: 35, altura: 175, pesoInicial: 110, inicio: '2026-11-20', meta1: 100, metaFinal: 85, ritmo: 1.2 },
  settings: { apiKey: 'CHAVE-SECRETA', model: 'gemini-3.7-flash', tema: 'oceano', horarios: { r1: '10:30', r2: '13:30' }, cozinhaFecha: '22:00', lowcarb: false, sobreMim: 'trabalho à noite', falar: true },
  days: {
    [K1]: {
      meals: { r1: { done: true, opt: 2, at: at(K1, '10:40') }, r2: { done: true, opt: 0, at: at(K1, '13:35') } },
      foods: [
        { id: 'a', ts: at(K1, '13:40'), src: 'voz', meal: 'r2', nome: 'Arroz', kcal: 200, p: 4, c: 44, f: 0 },
        { id: 'b', ts: at(K1, '13:40'), src: 'voz', meal: 'r2', nome: 'Frango', kcal: 250, p: 45, c: 0, f: 6 },
        { id: 'c', ts: at(K1, '23:10'), src: 'texto', meal: 'ex', nome: 'Pizza', kcal: 800, p: 30, c: 90, f: 35, fora: true },
      ],
      extras: [{ id: 'x', label: 'Beliscada', kcal: 150 }],
      agua: 2000, refri: 1, caminhada: 30, fissuras: [{ t: 1, won: true }], fechou: true, treinos: [],
    },
  },
  weights: [{ id: 'inicio', inicial: true, date: '2026-11-20', kg: 110 }, { id: 'w1', date: K1, kg: 108.4, cintura: null }],
  chat: [{ role: 'user', text: 'oi' }],
  notified: {},
};

function fresh(data) {
  mem.clear();
  if (data) mem.set(S.KEY, JSON.stringify(data));
  return S.load();
}

test('migra a versão antiga: refeições, comidas contadas, extras, peso e ajustes', () => {
  const st = fresh(V2);
  assert.equal(st.v, 3);
  assert.ok(mem.has(S.BACKUP_V2), 'guarda a cópia intacta da versão antiga');
  // r1 marcado no plano (opção 2 = Tapioca de atum); r2 tinha comidas contadas, então o plano marcado não conta
  const day = S.dayEntries(K1);
  const tit = day.map((e) => e.titulo);
  assert.ok(tit.some((x) => /Tapioca de atum/.test(x)));
  assert.ok(!tit.some((x) => /Frango grelhado/.test(x)));
  const almoco = day.find((e) => e.itens.length === 2);
  assert.equal(almoco.kcal, 450);
  assert.equal(U.hhmm(almoco.t), '13:40');
  // pizza às 23:10 do dia 1 continua no dia 1 (dia alimentar vira às 4h)
  assert.ok(day.some((e) => e.titulo === 'Pizza' && U.hhmm(e.t) === '23:10'));
  assert.ok(day.some((e) => e.titulo === 'Beliscada' && e.kcal === 150));
  assert.equal(S.daySummary(K1).kcal, 444 + 450 + 800 + 150);
  // ajustes
  assert.equal(st.settings.apiKey, 'CHAVE-SECRETA');
  assert.equal(st.settings.model, 'auto'); // modelo antigo morto → automático
  assert.equal(st.settings.tema, 'escuro');
  assert.equal(st.settings.abre, '10:30');
  assert.equal(st.settings.fecha, '22:00');
  assert.equal(st.settings.evitarCafeina, true);
  assert.equal(st.settings.visto.novidades, false);
  assert.ok(st.settings.cortes.includes('madrugada'));
  assert.deepEqual(st.chat, []);
  assert.equal(S.currentWeight().kg, 108.4);
  // nada de pontos/sequência no estado novo
  assert.equal(st.days, undefined);
});

test('a pizza depois da cozinha fechar conta na restrição "madrugada"', () => {
  fresh(V2);
  const pizza = S.dayEntries(K1).find((e) => e.titulo === 'Pizza');
  assert.ok(S.corteHits(pizza).includes('madrugada'));
});

test('backup nunca leva a chave nem a conversa; importar mantém a chave do aparelho', () => {
  fresh(V2);
  const json = S.exportJSON();
  assert.ok(!json.includes('CHAVE-SECRETA'));
  assert.ok(!JSON.parse(json).chat);
  assert.ok(!S.oldBackup().includes('CHAVE-SECRETA'));
  S.state.settings.apiKey = 'OUTRA';
  S.importJSON(json);
  assert.equal(S.state.settings.apiKey, 'OUTRA');
  assert.equal(S.dayEntries(K1).length, 4);
  // backup da versão antiga também é aceito
  S.importJSON(JSON.stringify(V2));
  assert.equal(S.dayEntries(K1).length, 4);
});

test('gravar, editar e desfazer', () => {
  fresh(null);
  const t = Date.now();
  const r1 = S.commit({ entries: [{ t, src: 'texto', itens: [{ nome: '3 miojos', kcal: 1143, p: 25, c: 159, f: 45, sodio: 4224 }], tags: ['ultraprocessado'] }] });
  const e = S.findEntry(r1.added[0]);
  assert.equal(e.kcal, 1143);
  assert.ok(e.tags.includes('muito_sal') && e.tags.includes('pouca_proteina'));
  assert.equal(e.titulo, '3 miojos');
  const r2 = S.commit({ entries: [{ ...e, itens: [{ nome: '2 miojos', kcal: 762 }] }], replace: e.id });
  assert.equal(S.findEntry(e.id).kcal, 762);
  S.undo(r2);
  assert.equal(S.findEntry(e.id).kcal, 1143);
  const r3 = S.remove(e.id);
  assert.equal(S.findEntry(e.id), null);
  S.undo(r3);
  assert.ok(S.findEntry(e.id));
  const r4 = S.commit({ entries: [], peso: 97.5 });
  assert.equal(S.currentWeight().kg, 97.5);
  S.undo(r4);
  assert.notEqual(S.currentWeight().kg, 97.5);
});

test('registro manual (só calorias) não ganha etiqueta de proteína', () => {
  fresh(null);
  const r = S.commit({ entries: [{ src: 'manual', titulo: 'Normal', kcal: 500 }] });
  assert.deepEqual(S.findEntry(r.added[0]).tags, []);
});

test('restrições: etiquetas viram cortes e a semana conta dias, não sequência', () => {
  fresh(null);
  S.state.settings.cortes = ['ultra', 'refri'];
  assert.deepEqual(S.autoCortes(['ultraprocessado', 'muito_sal']).sort(), ['corte:ultra', 'muito_sal', 'ultraprocessado']);
  const k = S.today();
  S.commit({ entries: [{ t: E.at(k, '12:00'), kcal: 800, tags: S.autoCortes(['ultraprocessado']) }] });
  const w = S.weekStats();
  assert.equal(w.cortes.find((c) => c.id === 'ultra').dias, 1);
  assert.equal(w.cortes.find((c) => c.id === 'refri').dias, 0);
  // característica marcada à mão (sem "corte:") também conta, em outro dia
  S.commit({ entries: [{ t: E.at(U.addDays(k, -2), '13:00'), kcal: 140, tags: ['bebida_calorica'] }] });
  assert.deepEqual(S.corteHits(S.state.log.find((e) => e.kcal === 140)), ['refri']);
  const w2 = S.weekStats();
  assert.equal(w2.cortes.find((c) => c.id === 'refri').dias, 1);
  assert.equal(w2.cortes.find((c) => c.id === 'ultra').dias, 1);
});

test('bichinho: guarda o maior crescimento e as conquistas, avisa uma vez só e não vai sem nome errado no backup', () => {
  fresh(null);
  const st = S.state;
  st.profile.ok = true;
  st.pet.nascido = at('2026-12-01', '00:00');
  const dia = (k) => [{ t: at(k, '11:30'), kcal: 500 }, { t: at(k, '15:30'), kcal: 600 }, { t: at(k, '19:30'), kcal: 500 }];
  S.commit({ entries: [{ t: at('2026-12-01', '19:30'), kcal: 600 }, ...dia('2026-12-02'), ...dia('2026-12-03')] });
  const now = at('2026-12-04', '09:00');
  const p = S.pet(now);
  assert.ok(p.xp >= 30, `crescimento ${p.xp}`);
  assert.equal(st.pet.xpMax, p.xpMax);
  assert.ok(st.pet.conquistas.primeiro && st.pet.conquistas.noite1);
  const news = S.takePetNews();
  assert.ok(news.some((n) => n.tipo === 'conquistas' && n.ids.includes('espera1')));
  assert.ok(news.some((n) => n.tipo === 'estagio' && n.estagio.id === p.estagio.id));
  S.pet(now);
  assert.equal(S.takePetNews().length, 0, 'a mesma novidade não volta');
  // apagar os registros não faz o bichinho encolher nem tira conquista
  for (const e of st.log.slice()) S.remove(e.id);
  const p2 = S.pet(now);
  assert.equal(p2.estagio.id, p.estagio.id);
  assert.ok(st.pet.conquistas.espera1);
  // o backup leva o bichinho (sem a chave); importar mantém
  st.pet.nome = 'Broto';
  st.settings.apiKey = 'CHAVE-SECRETA';
  const json = S.exportJSON();
  assert.ok(!json.includes('CHAVE-SECRETA'));
  S.importJSON(json);
  assert.equal(S.state.pet.nome, 'Broto');
  assert.equal(S.state.pet.xpMax, p.xpMax);
});

test('bichinho: dados estranhos no aparelho são limpos', () => {
  const st = fresh({ v: 3, profile: { ok: true }, settings: {}, log: [], weights: [], pet: { nome: '  x'.repeat(30), cor: 'neon', xpMax: -5, conquistas: { inventada: 1, primeiro: 'abc' } } });
  assert.equal(st.pet.cor, 'salvia');
  assert.equal(st.pet.xpMax, 0);
  assert.ok(st.pet.nome.length <= 24);
  assert.deepEqual(Object.keys(st.pet.conquistas), ['primeiro']);
  assert.ok(st.pet.nascido > 0);
});

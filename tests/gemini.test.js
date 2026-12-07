/* Testes do registro com IA: limpeza do JSON, horários e o caminho completo com o Gemini simulado. */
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
for (const f of ['util', 'data', 'engine', 'pet', 'store', 'gemini']) require(path.join(root, `js/${f}.js`));
const { U, Store: S, Gemini: G } = globalThis;

S.load();
S.state.settings.apiKey = 'CHAVE-DE-TESTE';
S.state.settings.cortes = ['ultra', 'refri'];

const MIOJO = {
  transcricao: 'acabei de comer 3 miojos de galinha caipira',
  refeicoes: [{ quando: 'agora', titulo: '3 miojos de galinha caipira', itens: [{ nome: 'Miojo galinha caipira', qtd: '3 pacotes', kcal: 1143, proteina_g: 25, carbo_g: 159, gordura_g: 45, fibra_g: 5, sodio_mg: 4224 }], tags: ['ultraprocessado', 'muito_sal', 'inventada', 'corte:alcool'] }],
  comentario: 'Refeição pesada e muito salgada.',
  proxima: { o_que: 'Omelete com salada', alternativas: ['Frango com legumes', 'Atum com salada'], evitar: 'massa' },
  agora: ['Beba 500 ml de água'],
  cha: 'hortelã',
  peso_kg: null,
  duvidas: [],
};

test('normaliza o JSON da IA: etiquetas conhecidas, só as restrições da pessoa, números limpos', () => {
  const now = Date.now();
  const r = G.normalize(MIOJO, now);
  assert.equal(r.refeicoes.length, 1);
  const m = r.refeicoes[0];
  assert.equal(m.t, now);
  assert.equal(m.itens[0].kcal, 1143);
  assert.equal(m.itens[0].sodio, 4224);
  assert.ok(m.tags.includes('ultraprocessado'));
  assert.ok(m.tags.includes('corte:ultra')); // vem da etiqueta
  assert.ok(!m.tags.includes('inventada'));
  assert.ok(!m.tags.includes('corte:alcool')); // a pessoa não escolheu essa restrição
  assert.equal(r.proxima.alternativas.length, 2);
  assert.equal(r.vazio, false);
});

test('"quando": agora, HH:MM de hoje, horário que ainda não chegou = ontem', () => {
  const now = new Date(2026, 11, 7, 14, 0).getTime();
  assert.equal(G.whenOf('agora', now), now);
  assert.equal(U.whenLabel(G.whenOf('12:30', now), now), '12:30');
  assert.equal(U.whenLabel(G.whenOf('22:00', now), now), 'ontem 22:00');
  assert.equal(U.whenLabel(G.whenOf('ontem 13h', now), now), 'ontem 13:00');
  assert.equal(U.whenLabel(G.whenOf('às 9h30', now), now), '09:30');
});

test('só peso, sem refeição', () => {
  const r = G.normalize({ refeicoes: [], peso_kg: '98,4 kg', comentario: 'Peso anotado.' });
  assert.equal(r.peso, 98.4);
  assert.equal(r.vazio, false);
});

test('prompts montam sem erro e nunca levam a chave', () => {
  const a = G.buildAnalyzeSystem();
  const c = G.buildSystem();
  assert.ok(!a.includes('CHAVE-DE-TESTE') && !c.includes('CHAVE-DE-TESTE'));
  assert.match(a, /NUNCA cite horários/);
  assert.match(c, /nunca mais que 16 h/);
  assert.ok(!c.includes('"bichinho"'), 'antes dos primeiros passos, sem bichinho');
  // com o perfil pronto, o coach recebe o estágio e a energia do bichinho, mas não o nome dele
  S.state.profile.ok = true;
  S.state.pet.nome = 'NomeDoBichinho';
  const c2 = G.buildSystem();
  assert.match(c2, /"bichinho":\{"estagio":"Semente","energia_0a100":\d+/);
  assert.ok(!c2.includes('NomeDoBichinho'));
  S.state.settings.pet = false;
  assert.ok(!G.buildSystem().includes('"bichinho"'), 'bichinho desligado nos ajustes');
  S.state.settings.pet = true;
  S.state.profile.ok = false;
});

test('caminho completo: analyze() com o Gemini simulado', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const json = (o) => ({ ok: true, status: 200, json: async () => o });
    if (url.includes('/models?')) return json({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] });
    const body = JSON.parse(init.body);
    assert.equal(init.headers['x-goog-api-key'], 'CHAVE-DE-TESTE');
    assert.ok(body.contents[0].parts.some((p) => p.inline_data && p.inline_data.mime_type === 'image/jpeg'));
    return json({ candidates: [{ content: { parts: [{ text: JSON.stringify(MIOJO) }] }, finishReason: 'STOP' }] });
  };
  const r = await G.analyze({ text: '3 miojos', image: { b64: 'AAAA', mime: 'image/jpeg' } });
  assert.equal(r.refeicoes[0].itens[0].kcal, 1143);
  assert.ok(r.model);
  assert.ok(calls.every((c) => !String(c.url).includes('CHAVE-DE-TESTE')), 'a chave vai no cabeçalho, nunca na URL');
});

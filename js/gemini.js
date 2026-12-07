/*
 * Cliente do Gemini (chamado direto do navegador, com a SUA chave).
 * A chave fica só no localStorage deste aparelho e vai no cabeçalho x-goog-api-key.
 *
 * Por que isto é mais elaborado do que um fetch:
 *  - o app descobre (models.list) quais modelos a SUA chave enxerga e escolhe o melhor, em vez de
 *    depender de um nome fixo que pode sair do ar;
 *  - um modelo que trava (nome inexistente não dá erro, fica pendurado) não segura o app: se o melhor não responde
 *    em poucos segundos, o próximo é disparado SEM largar o primeiro e vale quem responder antes ("hedge");
 *  - erros definitivos (404, sem cota, travou) passam para o próximo na hora; o tempo total é limitado de verdade;
 *  - erros passageiros (503, 429) ganham uma segunda rodada depois de uma pausa curta;
 *  - cada falha é registrada para a tela de diagnóstico mostrar o motivo real.
 */
(function (g) {
  'use strict';
  const U = g.U;
  const S = g.Store;
  const D = g.AppData;

  const BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const CACHE_KEY = 'plano-emagrecer-modelos-2';
  // tempos (ms). Ajustáveis em Gemini.config (os testes usam valores menores)
  const config = { attemptMs: 15000, hedgeMs: 8000, listMs: 2000, badMs: 6 * 3600 * 1000, slowMs: 30 * 60 * 1000 };
  const DAY_MS = 24 * 3600 * 1000;
  // fora desta lista ficam modelos de imagem, voz, embeddings, agentes etc.
  const SKIP = /tts|image|live|embed|robotics|transcribe|omni|computer|deep-research|antigravity|lyria|veo|imagen|banana|audio|aqa|learnlm|gemma|customtools/i;

  class GeminiError extends Error {
    constructor(code, message, status, extra) {
      super(message);
      this.code = code;
      this.status = status || 0;
      if (extra) Object.assign(this, extra);
    }
  }

  const sleep = (ms, signal) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new GeminiError('aborted', 'Cancelado.', 0, { fatal: true })); }, { once: true });
    });

  // ---- Cache de modelos (fora do backup: vale só para esta chave/aparelho) ----
  const cache = {
    read() {
      try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch (e) { return {}; }
    },
    write(o) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(o)); } catch (e) { /* ignore */ }
    },
    patch(fn) {
      const c = cache.read();
      fn(c);
      cache.write(c);
    },
  };
  // nova chave = outra lista de modelos: esquece o cache e qualquer consulta de lista em andamento
  const resetCache = () => {
    cache.write({});
    listing = null;
  };

  // ===========================================================================
  // Contexto (um resumo dos dados do app: vai para o registro e para o coach)
  // ===========================================================================
  const nowLabel = (d) => `${U.key(d)} ${U.hhmm(d)} (${d.toLocaleDateString('pt-BR', { weekday: 'long' })})`;
  const MODO_TXT = {
    jejum: 'esperando a próxima refeição (jejum)',
    fechada: 'cozinha fechada (jejum da noite)',
    manha: 'jejum da noite, já de manhã',
    liberado: 'pode comer (fora de jejum)',
  };
  const corteNome = (id) => (S.cortesList().find((c) => c.id === id) || {}).nome || id;

  function situacao(now) {
    const st = S.status(now);
    const out = { modo: MODO_TXT[st.modo], muda_as: st.ate ? U.whenLabel(st.ate, now) : null };
    if (st.last) out.ultima_refeicao = { hora: U.whenLabel(st.last.t, now), titulo: st.last.titulo, kcal: st.last.kcal };
    if (st.plan) {
      out.plano_do_app = {
        proxima_refeicao_as: U.whenLabel(st.plan.ate, now),
        cozinha_fechou: st.plan.overnight,
        proxima_deve_ser_leve: st.plan.leve,
        motivo: st.plan.motivo,
      };
      if (st.plan.junto > 1) out.plano_do_app.refeicao_somada = { desde: U.whenLabel(st.plan.desde, now), kcal: st.plan.kcalJunto };
    }
    return out;
  }

  function entryBrief(e, now) {
    const o = { hora: U.whenLabel(e.t, now), titulo: e.titulo, kcal: e.kcal };
    if (e.p) o.proteina_g = Math.round(e.p);
    if (e.sodio) o.sodio_mg = e.sodio;
    const tags = e.tags.filter((t) => !t.startsWith('corte:'));
    if (tags.length) o.etiquetas = tags;
    const furou = S.corteHits(e);
    if (furou.length) o.furou_restricao = furou.map(corteNome);
    return o;
  }

  function buildContext(now = Date.now()) {
    const st = S.state;
    const set = st.settings;
    const pr = st.profile;
    const cur = S.currentWeight();
    const kg = cur ? cur.kg : pr.pesoInicial;
    const r = S.ref();
    const tr = S.trend();
    const hoje = S.today();
    const sum = S.daySummary(hoje);
    const wk = S.weekStats();
    return {
      agora: nowLabel(new Date(now)),
      perfil: {
        idade: pr.idade, sexo: pr.sexo === 'F' ? 'feminino' : 'masculino', altura_cm: pr.altura,
        peso_inicial_kg: pr.pesoInicial, peso_atual_kg: kg, imc: Number(S.bmi(kg).toFixed(1)),
        meta_fase1_kg: pr.meta1, meta_final_kg: pr.metaFinal, tendencia_kg_semana: tr == null ? null : Number(tr.toFixed(2)),
      },
      referencia: { kcal_dia: r.ref, proteina_g_dia: r.prot, gasto_estimado_kcal: r.tdee, obs: 'referência informativa (gasto estimado menos ~600 kcal), não meta rígida' },
      janela: { abre: set.abre, cozinha_fecha: set.fecha },
      preferencias: { evita_cafeina: !!set.evitarCafeina, refri_zero_liberado: !!set.refriZero },
      restricoes: S.cortesList().map((c) => c.nome),
      situacao_agora: situacao(now),
      hoje: { entradas: S.dayEntries(hoje).map((e) => entryBrief(e, now)), kcal: sum.kcal, proteina_g: sum.p },
      ultimos_7_dias: wk.days
        .filter((d) => d.entradas > 0)
        .map((d) => ({
          data: d.k, kcal: d.kcal, proteina_g: d.p, refeicoes: d.refeicoes,
          jejum_noturno_h: d.noite == null ? null : Number(d.noite.toFixed(1)),
          furou: [...d.cortes].map(corteNome),
        })),
      pesos_recentes: S.weightsSorted().slice(-10).map((w) => ({ data: w.date, kg: w.kg })),
    };
  }

  function buildSystem() {
    const set = S.state.settings;
    const ctx = buildContext();
    // bichinho: só estágio e energia (o nome dele não vai, como o da pessoa)
    const bicho = g.Pet && set.pet !== false && S.state.profile.ok ? S.pet() : null;
    if (bicho) ctx.bichinho = { estagio: bicho.estagio.nome, energia_0a100: bicho.energia, humor: bicho.humor.nome };
    const sobre = String(set.sobreMim || '').trim().slice(0, 300);
    const piso = S.state.profile.sexo === 'F' ? '1.300' : '1.500';
    return `Você é o Coach do app "E agora?", um app para emagrecer SEM dieta de gramas, SEM pontos e SEM sequência de dias. A pessoa conta o que comeu (voz, foto ou texto), a IA estima as calorias e o app diz o que fazer em seguida.

COMO O APP FUNCIONA (é a regra da casa; não contradiga):
- O tamanho da refeição define a espera até a próxima: beliscada (até 250 kcal) 3 h, normal (250–650) 4 h, cheia (650–1.100) 6 h, pesada (mais de 1.100) 8 h. Água, café puro, chá sem açúcar e refri zero não quebram o jejum.
- Janela de comer: das ${set.abre} até a cozinha fechar às ${set.fecha}. Se a próxima refeição cairia depois disso, a cozinha fecha e vem o jejum da noite (12 a 16 h, nunca mais que 16 h). Se o dia ainda está leve, cabe um jantar leve antes de fechar.
- O que vem até 1 h depois (segundo prato, sobremesa) soma com a refeição. Beliscada no meio do jejum não zera o relógio, e comer de novo no meio do jejum nunca adianta a próxima refeição. Depois de exagero: próxima refeição leve, sem pular refeição e sem compensar.
- Calorias são referência (~${ctx.referencia.kcal_dia} kcal/dia), não meta rígida. Proteína (~${ctx.referencia.proteina_g_dia} g/dia), vegetais e comida de verdade seguram a fome. Refeições pequenas de 3 em 3 horas NÃO funcionam para esta pessoa: prefira menos refeições, bem montadas.
- Restrições que a pessoa escolheu: ${ctx.restricoes.length ? ctx.restricoes.join('; ') : 'nenhuma'}.${set.evitarCafeina ? ' Ela evita cafeína.' : ''}
${bicho ? '- Bichinho virtual ("bichinho" no JSON): cresce com os registros, ganha energia quando a pessoa espera o plano e fecha a cozinha, perde com deslizes e se recupera em 1–2 dias bons. Nunca morre, nunca encolhe e não ganha nada com jejum acima de 16 h. Pode citá-lo de leve para animar, nunca para culpar.\n' : ''}${sobre ? `\nSobre a pessoa (escrito por ela mesma): ${sobre}\n` : ''}
ESTILO: direto, prático e gentil. Sem sermão, sem culpa, sem tom de pena. Português do Brasil, frases curtas, no máximo ~150 palavras (a menos que peçam mais). Dê instruções concretas ("até as 18h, só água e chá de hortelã; depois, omelete com salada"), com medidas caseiras, nunca gramas. Emojis com moderação.

REGRAS:
- Baseie-se nos dados do app (JSON abaixo). Não invente refeições nem números. As calorias são estimativas da IA: trate como aproximação.
- Para "o que eu faço agora?": use "situacao_agora" e os horários que o app já calculou. Não invente outro horário.
- Ajude a manter as restrições: sugira trocas práticas (ex.: refri comum → água com gás e limão, ou refri zero) e o que fazer quando a vontade aperta. Escorregou: sem drama, diga a próxima ação.
- Nunca recomende: jejum maior que 16 h, pular refeição como castigo, compensar com exercício extremo, laxantes, diuréticos, "detox", chás ou suplementos "que emagrecem", nem comer menos de ~${piso} kcal/dia.
- Remédios, diabetes, pressão alta, gravidez ou amamentação: jejum e mudanças grandes só com o médico (insulina e alguns remédios para diabetes podem dar hipoglicemia em jejum).
- Se a pessoa falar de compulsão, culpa intensa com comida, vômito provocado ou restrição extrema: acolha, sem julgamento, e sugira ajuda profissional (médico, nutricionista ou psicólogo). Pensamentos de se machucar: CVV 188 (24 h).
- Sinais de alerta (tontura forte, desmaio, palpitação, dor no peito, falta de ar, vômitos persistentes, confusão): procurar atendimento agora (SAMU 192).
- Análise da semana: 1) o que foi bem, 2) o que pesou (com números), 3) UMA mudança concreta para a próxima semana. Compare com a referência sem drama.

DADOS DO APP (JSON):
${JSON.stringify(ctx)}`;
  }

  /** Instruções do registro: entender o que a pessoa comeu, estimar e devolver JSON. */
  function buildAnalyzeSystem(now = Date.now()) {
    const set = S.state.settings;
    const hoje = S.today();
    const cur = S.currentWeight();
    const cortes = S.cortesList();
    const ctx = {
      agora: nowLabel(new Date(now)),
      janela: { abre: set.abre, cozinha_fecha: set.fecha },
      ja_registrado_hoje: S.dayEntries(hoje).slice(-10).map((e) => `${U.hhmm(e.t)} ${e.titulo} (~${e.kcal} kcal)`),
      kcal_hoje: S.daySummary(hoje).kcal,
      referencia_kcal_dia: S.ref().ref,
      restricoes: cortes.map((c) => ({ id: c.id, nome: c.nome, exemplos: c.ex })),
      evita_cafeina: !!set.evitarCafeina,
      peso_atual_kg: cur ? cur.kg : S.state.profile.pesoInicial,
    };
    const sobre = String(set.sobreMim || '').trim().slice(0, 300);
    const tags = Object.entries(D.TAGS).map(([id, t]) => `${id} (${t.nome})`).join(', ');
    return `Você é o assistente de REGISTRO do app "E agora?" (emagrecer sem dieta de gramas). A pessoa conta, em português do Brasil, o que comeu ou bebeu: por áudio, por texto ou por FOTO do prato. Sua tarefa: entender e devolver SOMENTE um JSON com uma estimativa honesta. Nada de texto fora do JSON, nem markdown.

COMO ESTIMAR
- Use a tabela TACO e rótulos de produtos vendidos no Brasil. Se citar marca ou sabor, use o rótulo (ex.: 1 pacote de miojo galinha caipira, 85 g, com o tempero: ~381 kcal, 8 g de proteína, 53 g de carboidrato, 15 g de gordura, 1.408 mg de sódio).
- Os valores de cada item já devem estar multiplicados pela quantidade dita ("3 miojos" = os 3 pacotes).
- Quantidade não dita: assuma a porção típica brasileira e escreva a suposição em "obs". Se a pessoa se corrigir no meio da fala, vale a versão final.
- Foto: identifique os alimentos e estime as porções pelo tamanho do prato, talheres e embalagens. Se houver texto junto, o texto manda.
- Não subestime: na dúvida, arredonde para cima (óleo do preparo, molhos e bebidas contam). Medidas: copo americano 200 ml, lata 350 ml, colher de sopa cheia de arroz 25 g, concha de feijão ~140 g, pão francês 50 g, ovo 50 g, fatia de pizza grande ~120 g.
- Um alimento ou bebida por item. Preencha kcal, proteina_g, carbo_g, gordura_g, fibra_g e sodio_mg de TODOS os itens.
- Água, café puro, chá sem açúcar e refri zero também viram item (kcal 0 a 5): eles não quebram o jejum.
- Se contar momentos diferentes (ex.: "almocei X e às 16h comi Y"), separe em "refeicoes". "quando": "agora" (padrão), "HH:MM" para hoje, ou "ontem HH:MM". Não repita o que já está em "ja_registrado_hoje", a menos que a pessoa diga que comeu de novo.
- "titulo": nome curto da refeição (até 40 caracteres), ex.: "3 miojos de galinha caipira".
- "tags" de cada refeição, só desta lista: ${tags}. E, para cada restrição da pessoa que a refeição fura, acrescente "corte:<id>" (ids em "restricoes"; nada de inventar outros).
- "peso_kg": só se a pessoa disse que se pesou. Pode vir sem refeição nenhuma.
- Não invente o que não foi dito ou mostrado. Se não der para entender, devolva "refeicoes": [] e explique em "comentario".

O QUE DIZER (o app calcula os HORÁRIOS e as horas de jejum sozinho: NUNCA cite horários, horas de espera nem duração de jejum)
- "comentario": 1 ou 2 frases curtas, diretas, sem culpa e sem sermão: o que mais pesa na refeição, com número (ex.: "Muito sódio: ~4.200 mg, o dobro do limite de um dia inteiro"). Se furou uma restrição, diga uma vez, sem drama. Se a refeição foi boa, diga por quê.
- "proxima": o que comer na PRÓXIMA refeição, pensando no que foi comido agora (ex.: depois de muito carboidrato e pouca proteína → proteína com salada). Comida brasileira fácil, medidas caseiras ("1 filé", "3 colheres de arroz"), nunca gramas. Respeite as restrições. "alternativas": 2 opções curtas. "evitar": poucas palavras.
- "agora": de 0 a 3 ações curtas para a próxima hora (ex.: "Beba 500 ml de água: muito sódio segura líquido", "Caminhe 10–15 min em ritmo leve"). Sem horários.
- "cha": UM chá sem açúcar que combine com o momento (sem cafeína se "evita_cafeina" for true ou se já passou das 16h).
- "duvidas": até 2 perguntas curtas, só se a resposta mudar muito a estimativa (senão []).
- Nunca sugira pular refeição como castigo, compensar, laxante, diurético, "detox" ou chá "que emagrece". Se a pessoa contar sintomas preocupantes (tontura forte, desmaio, dor no peito, vômitos), diga no "comentario" para procurar atendimento.
${sobre ? `\nSobre a pessoa (escrito por ela mesma): ${sobre}\n` : ''}
FORMATO (JSON puro). Exemplo para "acabei de comer 3 miojos de galinha caipira":
{"transcricao":"acabei de comer 3 miojos de galinha caipira","refeicoes":[{"quando":"agora","titulo":"3 miojos de galinha caipira","itens":[{"nome":"Miojo galinha caipira","qtd":"3 pacotes (85 g cada), com tempero","kcal":1143,"proteina_g":25,"carbo_g":159,"gordura_g":45,"fibra_g":5,"sodio_mg":4224,"obs":"rótulo: 381 kcal e 1.408 mg de sódio por pacote"}],"tags":["ultraprocessado","muito_sal","carbo_refinado","pouca_proteina"]}],"comentario":"Refeição pesada e muito salgada: ~1.140 kcal e ~4.200 mg de sódio, o dobro do limite de um dia.","proxima":{"o_que":"Omelete de 3 ovos com tomate e uma salada grande","alternativas":["Frango grelhado com legumes","Atum com salada e ovo cozido"],"evitar":"massa, pão e embutidos"},"agora":["Beba 500 ml de água na próxima hora: o sódio segura líquido","Caminhe 10–15 min em ritmo leve"],"cha":"hortelã","peso_kg":null,"duvidas":[]}

CONTEXTO (JSON):
${JSON.stringify(ctx)}`;
  }

  // ===========================================================================
  // Transporte: erros classificados, nova tentativa e troca de modelo
  // ===========================================================================
  async function rawFetch(url, init, timeoutMs, outer) {
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    if (outer) {
      if (outer.aborted) ctl.abort();
      else outer.addEventListener('abort', onAbort, { once: true });
    }
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: ctl.signal });
      let data = null;
      try {
        data = await res.json();
      } catch (e) {
        /* corpo vazio ou não-JSON */
      }
      return { res, data };
    } catch (e) {
      if (outer && outer.aborted) throw new GeminiError('aborted', 'Cancelado.', 0, { fatal: true });
      if (ctl.signal.aborted) throw new GeminiError('timeout', 'O modelo não respondeu a tempo.', 0);
      throw new GeminiError('network', 'Sem conexão com o Gemini (ou o app foi para segundo plano durante o envio).', 0);
    } finally {
      clearTimeout(timer);
      if (outer) outer.removeEventListener('abort', onAbort);
    }
  }

  function classify(status, data) {
    const err = (data && data.error) || {};
    const msg = String(err.message || '');
    const details = Array.isArray(err.details) ? err.details : [];
    const reason = String((details.find((d) => d && d.reason) || {}).reason || '');
    const retryInfo = details.find((d) => d && /RetryInfo/.test(d['@type'] || ''));
    const retryAfter = retryInfo && retryInfo.retryDelay ? Math.round(parseFloat(retryInfo.retryDelay) * 1000) || 0 : 0;
    const mk = (code, text, extra) => new GeminiError(code, text, status, { raw: msg, ...extra });

    if (reason === 'API_KEY_INVALID' || /api key not valid|api key expired|invalid api key/i.test(msg)) {
      return mk('key', 'Chave de API inválida ou expirada. Confira em Ajustes.', { fatal: true });
    }
    if (/leaked/i.test(msg)) {
      return mk('key', 'O Google bloqueou esta chave (marcada como vazada). Gere outra em aistudio.google.com/apikey.', { fatal: true });
    }
    if (/REFERRER|API_KEY_.*BLOCKED|IP_ADDRESS_BLOCKED/i.test(reason) || /referer .* are blocked|referrer/i.test(msg)) {
      return mk('referer', 'A chave tem restrição de site e este endereço não está liberado. No Google Cloud (Credenciais), libere este site ou remova a restrição.', { fatal: true });
    }
    if (/SERVICE_DISABLED/i.test(reason) || /has not been used in project|is disabled/i.test(msg)) {
      return mk('service', 'A API Generative Language está desativada no projeto desta chave. Ative-a no Google Cloud ou gere uma chave nova no AI Studio.', { fatal: true });
    }
    if (/location is not supported/i.test(msg)) {
      return mk('region', 'O Gemini não está disponível na sua região para esta chave.', { fatal: true });
    }
    if (status === 400 && /thinking/i.test(msg)) return mk('thinking', msg);
    if (status === 401) return mk('key', 'A chave foi recusada (401). Confira em Ajustes.', { fatal: true });
    if (status === 403) return mk('denied', 'Sua chave não tem permissão para este modelo.');
    if (status === 404) return mk('model', 'Modelo indisponível para a sua chave.');
    if (status === 429) {
      const zero = /limit: ?0/i.test(msg);
      const daily = /per ?day|daily/i.test(msg);
      const text = zero ? 'Este modelo não está liberado no plano gratuito da sua chave.' : daily ? 'A cota diária deste modelo acabou.' : 'Limite de uso do Gemini atingido por agora.';
      return mk('quota', text, { retry: !zero && !daily && retryAfter <= 10000, retryAfter });
    }
    if (status === 408 || status >= 500) return mk('server', 'O Gemini está sobrecarregado agora.', { retry: true, retryAfter });
    if (status === 400) return mk('bad', `Pedido recusado pelo modelo: ${msg || 'sem detalhe'}`);
    return mk('http', `Erro do Gemini (${status}): ${msg || 'sem detalhe'}`);
  }

  function extractText(data) {
    const cand = data && data.candidates && data.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    const text = parts
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim();
    return { text, finish: cand && cand.finishReason, block: data && data.promptFeedback && data.promptFeedback.blockReason };
  }

  async function callOnce(model, apiKey, body, opts) {
    const { res, data } = await rawFetch(
      `${BASE}/models/${encodeURIComponent(model)}:generateContent`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(body) },
      opts.timeoutMs || config.attemptMs,
      opts.signal
    );
    if (!res.ok) throw classify(res.status, data);
    const { text, finish, block } = extractText(data);
    if (text) return { text, finish };
    if (block) throw new GeminiError('blocked', 'O Gemini bloqueou essa mensagem. Reformule e tente de novo.', 200, { fatal: true });
    if (finish === 'MAX_TOKENS') throw new GeminiError('truncated', 'A resposta foi cortada antes de terminar.', 200, { retry: true });
    if (finish && finish !== 'STOP') throw new GeminiError('blocked', `O Gemini não respondeu (${finish}).`, 200);
    throw new GeminiError('empty', 'O Gemini devolveu uma resposta vazia.', 200, { retry: true });
  }

  // ---- Descoberta de modelos ------------------------------------------------
  function rank(id) {
    const i = D.MODEL_PREF.indexOf(id);
    if (i >= 0) return i;
    const m = id.match(/^gemini-(\d+(?:\.\d+)?)-(flash-lite|flash|pro)/);
    if (!m) return 500;
    const tier = { flash: 0, 'flash-lite': 3, pro: 12 }[m[2]];
    return 100 + (10 - parseFloat(m[1])) * 5 + tier + (/preview|exp/.test(id) ? 2 : 0);
  }

  async function listModels(apiKey, signal, timeoutMs) {
    const out = [];
    let token = '';
    for (let page = 0; page < 4; page++) {
      const url = `${BASE}/models?pageSize=200${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
      const { res, data } = await rawFetch(url, { method: 'GET', headers: { 'x-goog-api-key': apiKey } }, timeoutMs || 10000, signal);
      if (!res.ok) throw classify(res.status, data);
      for (const m of (data && data.models) || []) {
        const id = String(m.name || '').replace(/^models\//, '');
        if (/^gemini-/.test(id) && !SKIP.test(id) && (m.supportedGenerationMethods || []).includes('generateContent')) out.push(id);
      }
      token = data && data.nextPageToken;
      if (!token) break;
    }
    return out;
  }

  let listing = null; // atualização da lista em andamento (uma só por vez)
  function refreshList(apiKey) {
    if (!listing) {
      listing = listModels(apiKey, null, 10000)
        .then((avail) => {
          cache.patch((x) => {
            x.list = avail;
            x.ts = Date.now();
          });
          return avail;
        })
        .finally(() => {
          listing = null;
        });
    }
    return listing;
  }

  const isBad = (c, m) => c.bad && c.bad[m] && c.bad[m] > Date.now(); // bad[m] = até quando evitar
  const markBad = (model, ms) =>
    cache.patch((c) => {
      c.bad = { ...(c.bad || {}), [model]: Date.now() + ms };
    });

  /**
   * Modelos a tentar, em ordem: o que você escolheu, o último que funcionou, os comprovados, depois os demais.
   * Nunca espera muito pela lista de modelos: sem cache, tenta a lista padrão já e atualiza a lista por baixo.
   */
  async function candidates(apiKey, opts, second) {
    const set = S.state.settings;
    const c = cache.read();
    const list = [];
    const add = (m) => {
      if (m && !list.includes(m) && !isBad(c, m)) list.push(m);
    };
    if (set.model && set.model !== 'auto') add(set.model);
    add(c.ok);
    let avail = c.list && c.ts && Date.now() - c.ts < DAY_MS ? c.list : null;
    if (!avail) {
      const pending = refreshList(apiKey);
      pending.catch(() => {}); // não deixa erro solto
      try {
        avail = await Promise.race([pending, sleep(config.listMs, opts.signal).then(() => null)]);
      } catch (e) {
        if (e instanceof GeminiError && e.fatal) throw e; // chave inválida/bloqueada: não adianta seguir
        avail = null;
      }
    }
    // modelos conhecidos e bons primeiro; os que a sua chave enxerga (se a lista chegou) completam
    const known = avail && avail.length ? D.MODEL_PREF.filter((m) => avail.includes(m)) : D.MODEL_PREF.slice();
    known.forEach(add);
    (avail || []).slice().sort((a, b) => rank(a) - rank(b)).forEach(add);
    if (!list.length && !second) {
      // tudo marcado como ruim (soluço temporário do Google?): esquece as marcas e tenta os conhecidos
      cache.patch((x) => {
        x.bad = {};
      });
      D.MODEL_PREF.slice(0, 3).forEach((m) => list.push(m));
    }
    return list.slice(0, 5);
  }

  const noThink = new Set(); // modelos que recusaram thinkingConfig nesta sessão

  function bodyFor(model, body, thinking, tokens) {
    const b = { ...body, generationConfig: { ...(body.generationConfig || {}), maxOutputTokens: tokens } };
    // raciocínio curto só quando pedido explicitamente (o padrão é o do próprio modelo, como no app de inglês)
    if (thinking && !noThink.has(model)) b.generationConfig.thinkingConfig = { thinkingLevel: thinking };
    return b;
  }


  function summarize(tried) {
    const codes = tried.map((t) => t.code);
    const has = (c) => codes.includes(c);
    const last = tried[tried.length - 1];
    let msg;
    if (!tried.length) msg = 'O tempo acabou antes de qualquer modelo responder. Tente de novo.';
    else if (codes.every((c) => c === 'network')) msg = 'Sem conexão com o Gemini. Verifique a internet e tente de novo.';
    else if (codes.every((c) => c === 'network' || c === 'timeout')) msg = `Nenhum modelo respondeu a tempo (${new Set(tried.map((t) => t.model)).size} tentado${new Set(tried.map((t) => t.model)).size > 1 ? 's' : ''}). Pode ser sua internet ou o Google lento agora. Tente de novo.`;
    else if (has('server')) msg = `O Gemini está sobrecarregado agora (tentei ${new Set(tried.map((t) => t.model)).size} modelo(s)). Tente de novo em instantes.`;
    else if (codes.every((c) => c === 'quota')) msg = 'Limite de uso do Gemini atingido nos modelos testados. Espere alguns minutos e tente de novo.';
    else if (codes.every((c) => c === 'model' || c === 'denied' || c === 'quota' || c === 'timeout')) msg = 'Nenhum dos modelos testados respondeu para a sua chave. Abra Ajustes → Diagnóstico para ver o motivo de cada um.';
    else msg = `Não consegui falar com o Gemini. Último erro: ${last.message}`;
    const detail = tried.map((t) => `${t.model} · ${t.code}${t.status ? ' ' + t.status : ''} · ${String(t.message).slice(0, 160)}`).join('\n');
    return new GeminiError('all', msg, 0, { tried, detail });
  }

  /**
   * Chama o Gemini com troca de modelo, tentativas em paralelo ("hedge") e tempo total limitado.
   * Começa pelo melhor modelo; se ele não responder em `hedgeMs`, dispara o próximo sem largar o primeiro, e vale
   * quem responder antes (os outros são cancelados). Erro definitivo (404, sem cota, travou) dispara o próximo já.
   * opts: { onStatus(texto), signal, thinking:'low'|…|null, timeoutMs, budgetMs, hedgeMs }
   */
  async function generate(body, opts = {}) {
    const apiKey = S.state.settings.apiKey;
    if (!apiKey) throw new GeminiError('nokey', 'Cole sua chave do Gemini em Ajustes para usar a IA (registro por voz, foto e texto, e o coach).', 0, { fatal: true });
    const status = opts.onStatus || (() => {});
    const deadline = Date.now() + (opts.budgetMs || 60000);
    const hedgeMs = opts.hedgeMs || config.hedgeMs;
    const perTry = opts.timeoutMs || config.attemptMs;
    const thinking = opts.thinking === undefined ? null : opts.thinking;
    const baseTokens = (body.generationConfig && body.generationConfig.maxOutputTokens) || 4096;
    const tried = [];

    status('Preparando…');
    let chain = await candidates(apiKey, opts);

    // uma chamada a UM modelo: trata "thinking" não suportado e resposta cortada
    async function attempt(model, signal) {
      let tokens = baseTokens;
      for (let n = 0; n < 3; n++) {
        const left = deadline - Date.now();
        if (left < 1500) throw new GeminiError('timeout', 'Tempo esgotado.', 0);
        try {
          const r = await callOnce(model, apiKey, bodyFor(model, body, thinking, tokens), { ...opts, signal, timeoutMs: Math.min(perTry, left) });
          return { text: r.text, model };
        } catch (e) {
          if (!(e instanceof GeminiError)) throw e;
          if (e.code === 'thinking' && !noThink.has(model)) {
            noThink.add(model); // este modelo não aceita o ajuste: repete sem ele
            continue;
          }
          if (e.code === 'truncated' && tokens < 16384) {
            tokens *= 2;
            continue;
          }
          throw e;
        }
      }
      throw new GeminiError('empty', 'O modelo não conseguiu completar a resposta.', 0, { retry: true });
    }

    // uma rodada: dispara os modelos em ordem (com hedge) e resolve com o primeiro sucesso
    function round(models) {
      return new Promise((resolve, reject) => {
        let next = 0;
        let done = false;
        let hedge = null;
        const live = new Map(); // modelo -> AbortController das chamadas em andamento
        const cut = setTimeout(() => finish(reject, summarize(tried)), Math.max(0, deadline - Date.now()));
        function finish(fn, v, winner) {
          if (done) return;
          done = true;
          clearTimeout(hedge);
          clearTimeout(cut);
          // quem ainda estava pendurado perdeu para um modelo disparado depois: evita por um tempo
          if (winner) live.forEach((_, m) => m !== winner && markBad(m, config.slowMs));
          live.forEach((ctl) => ctl.abort());
          fn(v);
        }
        function arm() {
          clearTimeout(hedge);
          if (next < models.length) {
            hedge = setTimeout(() => {
              if (!done && next < models.length) {
                status(`Lento… tentando também ${models[next]}`);
                launch();
              }
            }, hedgeMs);
          }
        }
        function launch() {
          if (done || next >= models.length) return;
          const model = models[next++];
          const ctl = new AbortController();
          live.set(model, ctl);
          if (opts.signal) {
            if (opts.signal.aborted) ctl.abort();
            else opts.signal.addEventListener('abort', () => ctl.abort(), { once: true });
          }
          status(`Consultando ${model}…`);
          arm();
          attempt(model, ctl.signal).then(
            (r) => {
              cache.patch((c) => {
                c.ok = r.model;
              });
              finish(resolve, { ...r, tried }, model);
            },
            (e) => {
              live.delete(model);
              if (done) return;
              if (!(e instanceof GeminiError)) return finish(reject, e);
              tried.push({ model, code: e.code, status: e.status, message: e.raw || e.message });
              if (e.fatal) return finish(reject, Object.assign(e, { tried, detail: summarize(tried).detail }));
              if (e.code === 'network') return finish(reject, summarize(tried)); // sem internet: trocar de modelo não ajuda
              if (e.code === 'model' || e.code === 'denied') markBad(model, config.badMs); // não existe / sem acesso
              else if (e.code === 'timeout' || (e.code === 'quota' && !e.retry)) markBad(model, config.slowMs);
              if (next < models.length) launch(); // falhou de vez: o próximo já
              else if (!live.size) finish(reject, summarize(tried));
            }
          );
        }
        launch();
      });
    }

    for (let pass = 0; pass < 2; pass++) {
      try {
        return await round(chain);
      } catch (e) {
        if (pass === 1 || !(e instanceof GeminiError) || e.fatal || e.code !== 'all') throw e;
        const codes = tried.map((t) => t.code);
        const gone = codes.length > 0 && codes.every((c) => c === 'model' || c === 'denied');
        const transient = codes.some((c) => c === 'server' || c === 'empty' || c === 'quota' || c === 'truncated');
        if (Date.now() + 8000 > deadline || !(gone || transient)) throw e;
        if (gone) {
          // todos os conhecidos "não existem" para a sua chave: espera a lista do Google e tenta os que ela mostrar
          status('Procurando modelos disponíveis…');
          try {
            await Promise.race([listing || refreshList(apiKey), sleep(6000, opts.signal).then(() => null)]);
          } catch (e2) {
            if (e2 instanceof GeminiError && e2.fatal) throw e2;
          }
        } else {
          status('Tentando de novo…');
          await sleep(2000 + Math.random() * 500, opts.signal);
        }
        chain = await candidates(apiKey, opts, true);
        if (!chain.length) throw e;
      }
    }
    throw summarize(tried);
  }

  // ===========================================================================
  // Operações
  // ===========================================================================
  /** Junta mensagens consecutivas do mesmo papel e garante que comece com "user". */
  function toContents(history) {
    const out = [];
    for (const m of history.filter((x) => x.role === 'user' || x.role === 'model').slice(-14)) {
      const last = out[out.length - 1];
      if (last && last.role === m.role) last.parts[0].text += '\n' + m.text;
      else out.push({ role: m.role, parts: [{ text: m.text }] });
    }
    while (out.length && out[0].role !== 'user') out.shift();
    return out;
  }

  /** Conversa com o coach. Retorna { text, model }. */
  async function ask(history, opts = {}) {
    const out = await generate(
      { systemInstruction: { parts: [{ text: buildSystem() }] }, contents: toContents(history), generationConfig: { maxOutputTokens: 6144 } },
      { timeoutMs: 30000, hedgeMs: 8000, budgetMs: 70000, ...opts }
    );
    return { text: out.text, model: out.model };
  }

  /** Transcreve um áudio (WAV em base64). */
  async function transcribe(audio, opts = {}) {
    const out = await generate(
      {
        systemInstruction: { parts: [{ text: 'Transcreva fielmente o áudio em português do Brasil. Responda SOMENTE com a transcrição, sem comentários, sem aspas.' }] },
        contents: [{ role: 'user', parts: [{ text: 'Transcreva este áudio.' }, { inline_data: { mime_type: audio.mime, data: audio.b64 } }] }],
        generationConfig: { maxOutputTokens: 2048 },
      },
      { timeoutMs: 40000, hedgeMs: 12000, budgetMs: 90000, ...opts }
    );
    return out.text.replace(/^["“]|["”]$/g, '').trim();
  }

  function parseJSON(text) {
    const t = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    try {
      return JSON.parse(t);
    } catch (e) {
      /* tenta recortar o objeto */
    }
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1));
      } catch (e) {
        /* cai no erro abaixo */
      }
    }
    throw new GeminiError('parse', 'Não consegui entender a resposta da IA.', 200, { retry: true, raw: t.slice(0, 160) });
  }

  /** Número tolerante: aceita "150", "1,5", "150-200" (média) e texto com unidade. */
  function toNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const m = String(v == null ? '' : v).match(/\d+(?:[.,]\d+)?/g);
    if (!m) return 0;
    const n = m.slice(0, 2).map((x) => parseFloat(x.replace(',', '.')));
    return n.reduce((a, b) => a + b, 0) / n.length;
  }

  /** "agora" | "HH:MM" (hoje; se ainda não chegou, foi ontem) | "ontem HH:MM" → instante (ms). */
  function whenOf(q, now) {
    const s = String(q == null ? '' : q).toLowerCase();
    const ontem = /ontem/.test(s);
    const m = s.match(/(\d{1,2})\s*(?::|h)\s*(\d{2})?/);
    const d = new Date(now);
    if (!m) {
      if (!ontem) return now;
      d.setDate(d.getDate() - 1);
      d.setHours(20, 0, 0, 0);
      return d.getTime();
    }
    const h = Number(m[1]);
    const mi = Number(m[2] || 0);
    if (h > 23 || mi > 59) return now;
    d.setHours(h, mi, 0, 0);
    if (ontem || d.getTime() > now + 10 * 60000) d.setDate(d.getDate() - 1);
    return d.getTime();
  }

  /** Valida e limpa o JSON do modelo: nada que venha dele entra no app sem passar por aqui. */
  function normalize(raw, now = Date.now()) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const obj = (x) => (x && typeof x === 'object' ? x : {});
    const num = (v, lo, hi, dec = 0) => {
      const m = Math.pow(10, dec);
      return Math.round(U.clamp(toNum(v), lo, hi) * m) / m;
    };
    const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
    const known = new Set(Object.keys(D.TAGS));
    const mine = new Set(S.cortesList().map((c) => c.id));

    const refeicoes = (Array.isArray(o.refeicoes) ? o.refeicoes : [])
      .slice(0, 6)
      .map((r) => {
        r = obj(r);
        const itens = (Array.isArray(r.itens) ? r.itens : [])
          .slice(0, 25)
          .map((x) => {
            x = obj(x);
            const p = num(x.proteina_g, 0, 300, 1);
            const c = num(x.carbo_g, 0, 500, 1);
            const f = num(x.gordura_g, 0, 300, 1);
            let kcal = num(x.kcal, 0, 5000);
            if (!kcal && (p || c || f)) kcal = Math.round(p * 4 + c * 4 + f * 9);
            return { nome: str(x.nome, 70), qtd: str(x.qtd, 40), kcal, p, c, f, fibra: num(x.fibra_g, 0, 100, 1), sodio: num(x.sodio_mg, 0, 20000), obs: str(x.obs, 140) };
          })
          .filter((x) => x.nome);
        const tags = (Array.isArray(r.tags) ? r.tags : [])
          .map((t) => str(t, 40).toLowerCase())
          .filter((t) => known.has(t) || (t.startsWith('corte:') && mine.has(t.slice(6))));
        return { t: whenOf(r.quando, now), titulo: str(r.titulo, 60), itens, tags: S.autoCortes([...new Set(tags)]) };
      })
      .filter((r) => r.itens.length)
      .sort((a, b) => a.t - b.t);

    const px = obj(o.proxima);
    const proxima = {
      o_que: str(px.o_que, 200),
      alternativas: (Array.isArray(px.alternativas) ? px.alternativas : []).slice(0, 3).map((x) => str(x, 90)).filter(Boolean),
      evitar: str(px.evitar, 120),
    };
    const peso = num(o.peso_kg, 0, 400, 1);
    const out = {
      transcricao: str(o.transcricao, 500),
      refeicoes,
      comentario: str(o.comentario, 320),
      proxima: proxima.o_que ? proxima : null,
      agora: (Array.isArray(o.agora) ? o.agora : []).slice(0, 3).map((x) => str(x, 140)).filter(Boolean),
      cha: str(o.cha, 40),
      peso: peso >= 30 ? peso : 0,
      duvidas: (Array.isArray(o.duvidas) ? o.duvidas : []).slice(0, 2).map((d) => str(d, 140)).filter(Boolean),
    };
    out.vazio = !out.refeicoes.length && !out.peso;
    return out;
  }

  /**
   * Entende um relato e devolve as refeições estimadas e o que fazer.
   * input = { audio?: { b64, mime }, image?: { b64, mime }, text?: string }
   */
  async function analyze(input, opts = {}) {
    const parts = [];
    if (input.text) parts.push({ text: `Relato escrito pela pessoa:\n"""${String(input.text).slice(0, 1500)}"""` });
    if (input.image) {
      parts.push({ text: input.text ? 'Foto da refeição (o texto acima manda, se houver diferença):' : 'Foto do que a pessoa comeu (ou vai comer agora):' });
      parts.push({ inline_data: { mime_type: input.image.mime, data: input.image.b64 } });
    }
    if (input.audio) {
      parts.push({ text: 'Registre o que a pessoa disse neste áudio.' });
      parts.push({ inline_data: { mime_type: input.audio.mime, data: input.audio.b64 } });
    }
    if (!parts.length) throw new GeminiError('empty', 'Nada para analisar.', 0, { fatal: true });
    const now = Date.now();
    const body = {
      systemInstruction: { parts: [{ text: buildAnalyzeSystem(now) }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4096 },
    };
    let lastErr;
    for (let i = 0; i < 2; i++) {
      const out = await generate(body, { timeoutMs: 45000, hedgeMs: 12000, budgetMs: 95000, ...opts });
      try {
        const res = normalize(parseJSON(out.text), now);
        res.model = out.model;
        return res;
      } catch (e) {
        if (!(e instanceof GeminiError) || e.code !== 'parse') throw e;
        lastErr = e; // JSON malformado: pede de novo uma vez
      }
    }
    throw lastErr;
  }

  const PING = { contents: [{ role: 'user', parts: [{ text: 'Responda apenas com a palavra: ok' }] }], generationConfig: { maxOutputTokens: 1024 } };

  /** Teste rápido: mostra qual modelo respondeu. Tempo total limitado (25 s no pior caso). */
  async function test(opts = {}) {
    const t0 = performance.now();
    const out = await generate(PING, { budgetMs: 25000, hedgeMs: 4000, ...opts });
    return { model: out.model, ms: Math.round(performance.now() - t0) };
  }

  /**
   * Diagnóstico: testa vários modelos AO MESMO TEMPO (uma tentativa cada, tempo curto) e mostra o motivo de cada falha.
   * Termina em poucos segundos mesmo que algum modelo trave. Deixa o melhor que respondeu como preferido.
   */
  async function diagnose(onUpdate) {
    const apiKey = S.state.settings.apiKey;
    if (!apiKey) throw new GeminiError('nokey', 'Cole a chave primeiro.', 0, { fatal: true });
    const res = { listed: null, listError: null, rows: [] };
    const push = () => onUpdate && onUpdate(res);
    let avail = null;
    try {
      avail = await listModels(apiKey, null, 10000);
      res.listed = avail.length;
      cache.patch((x) => {
        x.list = avail;
        x.ts = Date.now();
        x.bad = {};
      });
    } catch (e) {
      res.listError = e.message;
      if (e.fatal) {
        push();
        return res;
      }
    }
    // os comprovados primeiro; depois o que a chave enxerga, por ranking
    const pool = avail && avail.length ? [...D.MODEL_PREF.filter((m) => avail.includes(m)), ...avail.slice().sort((a, b) => rank(a) - rank(b))] : D.MODEL_PREF;
    const models = pool.filter((m, i, a) => a.indexOf(m) === i).slice(0, 6);
    res.rows = models.map((model) => ({ model, ok: false, ms: 0, code: '', message: '', done: false }));
    push();
    await Promise.all(
      res.rows.map(async (row) => {
        const t0 = performance.now();
        try {
          await callOnce(row.model, apiKey, { ...PING, generationConfig: { ...PING.generationConfig } }, { timeoutMs: config.attemptMs });
          row.ok = true;
        } catch (e) {
          row.code = e.code || 'erro';
          row.message = e.code === 'timeout' ? 'travou: não respondeu em ' + Math.round(config.attemptMs / 1000) + ' s (nome inexistente ou modelo lento)' : e.raw || e.message;
          if (e.code === 'truncated') {
            row.ok = true; // respondeu; só cortou pelo limite minúsculo do teste
            row.message = '';
          }
          if (!row.ok && (e.code === 'model' || e.code === 'denied')) markBad(row.model, config.badMs);
          if (!row.ok && e.code === 'timeout') markBad(row.model, config.slowMs);
        }
        row.ms = Math.round(performance.now() - t0);
        row.done = true;
        push();
      })
    );
    const best = res.rows.find((r) => r.ok); // rows já está em ordem de preferência
    if (best) cache.patch((c) => { c.ok = best.model; });
    return res;
  }

  g.Gemini = { config, ask, transcribe, analyze, test, diagnose, resetCache, buildContext, buildSystem, buildAnalyzeSystem, toContents, normalize, whenOf, parseJSON, GeminiError };
})(typeof window !== 'undefined' ? window : globalThis);

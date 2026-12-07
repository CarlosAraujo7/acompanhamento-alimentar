/*
 * Conteúdo do app "E agora?": guia (com fontes), chás, cortes, etiquetas e textos fixos.
 * Nada de dado pessoal aqui: o que é seu fica só no aparelho (localStorage).
 * O GUIA.md é gerado a partir daqui: node tools/gerar-guia.js
 */
(function (g) {
  'use strict';

  // ---- Etiquetas de cada refeição (a IA marca; dá para marcar/desmarcar à mão) ----
  const TAGS = {
    ultraprocessado: { nome: 'ultraprocessado', tom: 'bad' },
    muito_sal: { nome: 'muito sal', tom: 'bad' },
    alcool: { nome: 'álcool', tom: 'bad' },
    doce: { nome: 'doce', tom: 'warn' },
    carbo_refinado: { nome: 'carbo refinado', tom: 'warn' },
    frito: { nome: 'frito', tom: 'warn' },
    gorduroso: { nome: 'gorduroso', tom: 'warn' },
    bebida_calorica: { nome: 'bebida calórica', tom: 'warn' },
    pouca_proteina: { nome: 'pouca proteína', tom: 'warn' },
    boa_proteina: { nome: 'boa proteína', tom: 'good' },
    com_vegetais: { nome: 'com vegetais', tom: 'good' },
    integral_fibra: { nome: 'fibra', tom: 'good' },
    caseira: { nome: 'caseira', tom: 'good' },
  };
  /** As que aparecem para marcar à mão no registro e na edição. */
  const TAGS_MANUAIS = ['ultraprocessado', 'muito_sal', 'doce', 'carbo_refinado', 'frito', 'alcool', 'boa_proteina', 'com_vegetais'];

  // ---- Coisas que você quer cortar ou maneirar (Ajustes) -----------------------------
  // "auto" = o app percebe sozinho (pelo horário), sem depender da IA.
  const CORTES = [
    { id: 'refri', nome: 'Refrigerante comum', ex: 'refri com açúcar, suco de caixinha' },
    { id: 'doce', nome: 'Doces', ex: 'chocolate, sorvete, bolo, biscoito recheado' },
    { id: 'fritura', nome: 'Frituras', ex: 'batata frita, pastel, salgado frito' },
    { id: 'delivery', nome: 'Fast-food e delivery', ex: 'hambúrguer, pizza, lanche' },
    { id: 'ultra', nome: 'Ultraprocessados', ex: 'miojo, salgadinho, embutidos, nuggets' },
    { id: 'alcool', nome: 'Bebida alcoólica', ex: 'cerveja, vinho, drinques' },
    { id: 'pao', nome: 'Pão e massa branca', ex: 'pão francês, macarrão, pizza' },
    { id: 'madrugada', nome: 'Comer depois da cozinha fechar', ex: 'o app percebe pelo horário', auto: true },
  ];

  // ---- Chás (todos sem açúcar). "bom" = em que situação o app sugere ------------------
  const CHAS = [
    { id: 'hortela', nome: 'hortelã', cafeina: false, bom: ['pesada', 'dia'], por: 'refresca e costuma aliviar a sensação de estufado' },
    { id: 'gengibre', nome: 'gengibre', cafeina: false, bom: ['pesada'], por: 'quente e picante: ocupa a boca e costuma assentar o estômago' },
    { id: 'erva-doce', nome: 'erva-doce', cafeina: false, bom: ['noite', 'pesada', 'doce'], por: 'adocicado sem ter açúcar' },
    { id: 'camomila', nome: 'camomila', cafeina: false, bom: ['noite'], por: 'sem cafeína, bom para fechar a noite' },
    { id: 'cidreira', nome: 'erva-cidreira', cafeina: false, bom: ['noite'], por: 'sem cafeína e calmante' },
    { id: 'hibisco', nome: 'hibisco gelado', cafeina: false, bom: ['dia', 'doce'], por: 'azedinho e gelado: substitui bem o refri' },
    { id: 'canela', nome: 'canela', cafeina: false, bom: ['doce', 'noite'], por: 'dá sensação de doce sem açúcar' },
    { id: 'mate', nome: 'mate', cafeina: true, bom: ['dia'], por: 'a cafeína pode ajudar a segurar a vontade por um tempo' },
    { id: 'verde', nome: 'chá verde', cafeina: true, bom: ['dia'], por: 'tem cafeína: bom à tarde, não à noite' },
  ];

  // ---- Registro sem IA: tamanho "no olho" --------------------------------------------
  const TAMANHOS = [
    { id: 'beliscada', nome: 'Beliscada', kcal: 150, ex: 'fruta, biscoito, pão de queijo' },
    { id: 'normal', nome: 'Normal', kcal: 500, ex: 'prato feito, marmita' },
    { id: 'cheia', nome: 'Cheia', kcal: 850, ex: 'prato cheio, repetiu, sobremesa' },
    { id: 'pesada', nome: 'Exagerei', kcal: 1300, ex: 'pizza, rodízio, fast-food' },
  ];

  // ---- Frases de exemplo que giram no botão de registrar -------------------------------
  const EXEMPLOS = [
    'Acabei de comer 3 miojos de galinha caipira',
    'Almocei arroz, feijão, bife acebolado e salada',
    'Comi 2 pães franceses com manteiga e café com leite',
    'Tomei 3 latas de cerveja e comi uma porção de batata frita',
    'Comi 3 fatias de pizza de calabresa',
    'Comi uma marmita de frango com batata-doce e brócolis',
    'Bebi um café puro e uma garrafa de água',
    'Me pesei agora: 98,4 quilos',
  ];

  const QUICK_PROMPTS = [
    'O que eu faço agora?',
    'Vou comer fora hoje. O que pedir?',
    'Tô com vontade de doce. E agora?',
    'Exagerei hoje. Qual o plano?',
    'Como foi minha semana?',
    'Me dá ideias de refeição que seguram a fome',
  ];

  // ---- Fontes do guia ---------------------------------------------------------------------
  const FONTES = {
    guia: { nome: 'Guia Alimentar para a População Brasileira (Ministério da Saúde, 2014)', url: 'https://bvsms.saude.gov.br/bvs/publicacoes/guia_alimentar_populacao_brasileira_2ed.pdf' },
    freq_rct: { nome: '3 × 6 refeições por dia numa dieta para emagrecer: ensaio randomizado (Food & Function, 2021)', url: 'https://pubs.rsc.org/en/content/articlehtml/2021/fo/d1fo00484k' },
    freq_nma: { nome: 'Frequência de refeições e peso: meta-análise em rede', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7490164' },
    tre_jama: { nome: 'Horário e frequência das refeições e peso: meta-análise de 29 ensaios (JAMA Network Open, 2024)', url: 'https://jamanetwork.com/journals/jamanetworkopen/article-abstract/2825747' },
    tre_nejm: { nome: 'Restrição calórica com ou sem janela de 8 h (New England Journal of Medicine, 2022)', url: 'https://pubmed.ncbi.nlm.nih.gov/35443107/' },
    tarde: { nome: 'Comer tarde aumenta a fome e reduz o gasto (Cell Metabolism, 2022)', url: 'https://pubmed.ncbi.nlm.nih.gov/36198293/' },
    proteina: { nome: 'Proteína na perda e na manutenção de peso (American Journal of Clinical Nutrition, 2015)', url: 'https://pubmed.ncbi.nlm.nih.gov/25926512/' },
    ultra: { nome: 'Dieta ultraprocessada: ~500 kcal/dia a mais (Cell Metabolism, 2019)', url: 'https://pubmed.ncbi.nlm.nih.gov/31105044/' },
    ordem: { nome: 'Ordem dos alimentos e glicose depois da refeição (Diabetes Care, 2015)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4876745' },
    ordem2: { nome: 'Carboidrato por último reduz o pico de glicose (BMJ Open Diabetes Research & Care, 2017)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5604719' },
    caminhada: { nome: 'Exercício depois de comer e glicose: meta-análise de ensaios', url: 'https://pubmed.ncbi.nlm.nih.gov/36715875/' },
    caminhada2: { nome: 'Caminhada leve interrompendo o tempo sentado (Sports Medicine, 2022)', url: 'https://link.springer.com/article/10.1007/s40279-022-01649-4' },
    agua: { nome: '500 ml de água antes das refeições principais (Obesity, 2015)', url: 'https://pubmed.ncbi.nlm.nih.gov/26237305/' },
    sopa: { nome: 'Sopa antes da refeição reduz o que se come (Appetite, 2007)', url: 'https://pubmed.ncbi.nlm.nih.gov/17574705/' },
    sono: { nome: 'Dormir pouco e calorias: meta-análise (European Journal of Clinical Nutrition, 2017)', url: 'https://www.nature.com/articles/ejcn2016201' },
    adocantes: { nome: 'OMS: adoçantes não são recomendados para controlar o peso (2023)', url: 'https://www.who.int/publications/i/item/9789240073616' },
    sodio: { nome: 'OMS: redução do consumo de sódio', url: 'https://www.who.int/news-room/fact-sheets/detail/sodium-reduction' },
    cha_verde: { nome: 'Chá verde para emagrecer: revisão Cochrane', url: 'https://pubmed.ncbi.nlm.nih.gov/23235664/' },
    flexivel: { nome: 'Estratégias de dieta flexíveis × rígidas (Appetite, 1999)', url: 'https://pubmed.ncbi.nlm.nih.gov/10336790/' },
    jejum_diabetes: { nome: 'NIDDK: jejum com segurança no diabetes', url: 'https://www.niddk.nih.gov/health-information/professionals/diabetes-discoveries-practice/fasting-safely-with-diabetes' },
    jejum_quem: { nome: 'NIDDK: jejum intermitente — para quem não é indicado', url: 'https://www.niddk.nih.gov/health-information/professionals/diabetes-discoveries-practice/patients-intermittent-fasting' },
    miojo: { nome: 'Rótulo do macarrão instantâneo sabor galinha caipira 85 g (Open Food Facts)', url: 'https://world.openfoodfacts.org/product/7891079000229/' },
    automonitorar: { nome: 'Anotar o que come e se pesar ajuda a emagrecer: revisão sistemática (Journal of the American Dietetic Association, 2011)', url: 'https://pubmed.ncbi.nlm.nih.gov/21185970/' },
    gamificacao: { nome: 'Jogos e recompensas em apps e atividade física: meta-análise de ensaios randomizados (Journal of Medical Internet Research, 2022)', url: 'https://www.jmir.org/2022/1/e26779' },
  };

  // ---- As regras em uma tela ------------------------------------------------------------------
  const REGRAS = [
    ['Conte do jeito que foi.', 'Sem balança e sem gramas: “comi 3 miojos” basta. O app estima as calorias e o resto.'],
    ['O tamanho define a espera.', 'Beliscada: 3 h · refeição normal: 4 h · cheia: 6 h · pesada: 8 h até a próxima. O que vier até 1 h depois soma.'],
    ['No jejum: água, chá, café puro.', 'Refri zero só como ponte, não como hábito.'],
    ['Proteína e vegetais primeiro.', 'Toda próxima refeição começa por eles; carboidrato por último.'],
    ['A cozinha fecha à noite.', 'Jejum noturno entre 12 e 16 h. O app nunca passa de 16 h.'],
    ['Exagerou? Sem castigo.', 'Segue o plano das próximas horas e amanhã é dia normal. Sem “compensar”.'],
  ];

  // ---- Guia (blocos: ['p', texto] · ['ul', [...]] · ['ol', [...]] · ['tabela', [[cabeçalho], [linha]...]] · ['nota', texto]) ----
  // **negrito** funciona dentro dos textos.
  const GUIA = [
    {
      id: 'como',
      icone: '🧭',
      titulo: 'Como o app decide o “e agora?”',
      blocos: [
        ['p', 'Você conta o que comeu. A IA estima as calorias e marca as características da refeição (ultraprocessado, muito sal, pouca proteína…). Com isso, o app diz **quanto tempo esperar** e **o que comer depois**.'],
        ['tabela', [
          ['Refeição', 'Calorias', 'Até a próxima'],
          ['Beliscada', 'até 250 kcal', '3 h'],
          ['Normal', '250 a 650 kcal', '4 h'],
          ['Cheia', '650 a 1.100 kcal', '6 h'],
          ['Pesada', 'acima de 1.100 kcal', '8 h'],
        ]],
        ['ul', [
          '**A cozinha fecha** no horário que você escolher (Ajustes). Se a próxima refeição cairia depois disso, ela fica para o dia seguinte, com um **jejum noturno de 12 a 16 h**.',
          'Se o dia ainda estiver leve, em vez de fechar a cozinha o app marca um **jantar leve** — fome demais à noite é o que costuma virar exagero.',
          'Se o dia já passou bem da sua referência de calorias, a próxima refeição fica **leve** ou a cozinha fecha mais cedo.',
          'O que vier **até 1 h depois** (segundo prato, sobremesa, o refri que chegou atrasado) **soma com a refeição**: é tudo uma refeição só, e o relógio conta da última garfada.',
          '**Beliscada no meio do jejum não zera o relógio**: ela só garante 2 h até a próxima. E comer de novo no meio do jejum **nunca adianta** a próxima refeição.',
          'Água, chá sem açúcar, café puro e refri zero **não quebram o jejum** (menos de 40 kcal).',
          'O app **nunca** sugere mais de 16 h sem comer.',
        ]],
        ['nota', 'Calorias aqui são informação, não meta rígida. A referência diária (Ajustes) é seu gasto estimado menos ~600 kcal: um déficit moderado, que rende algo como 0,5 a 0,8 kg por semana.'],
      ],
      fontes: ['tre_jama', 'tre_nejm'],
    },
    {
      id: 'bichinho',
      icone: '🌱',
      titulo: 'Seu bichinho',
      blocos: [
        ['p', 'O bichinho mostra, sem números, como o plano está indo. Ele tem duas medidas, separadas de propósito:'],
        ['ul', [
          '**Crescimento:** soma a cada refeição registrada (inclusive o deslize), a cada espera cumprida e a cada noite de cozinha fechada. **Nunca diminui.** Os estágios: semente, broto, muda, ramo, botão e flor.',
          '**Energia (0 a 100):** mostra só os últimos dias. Cada acontecimento pesa metade a cada ~36 h, então um dia ruim derruba e um ou dois dias no plano recuperam.',
        ]],
        ['tabela', [
          ['Dá energia', 'Tira energia'],
          ['Registrar o que comeu (+1)', 'Beliscar no meio do jejum (−3)'],
          ['Esperar o tempo do plano (+6)', 'Comer no meio do jejum (−10)'],
          ['Jejum da noite cumprido (+10)', 'Comer com a cozinha fechada (−12)'],
          ['Proteína ou vegetais no prato (+2)', 'Quebrar o jejum da noite antes de 12 h (−5)'],
          ['Dia com a cozinha fechada no horário (+4)', 'Furar uma restrição (−5, uma vez por dia)'],
          ['Dia sem furar restrição (+4)', 'Refeição pesada, acima de 1.100 kcal (−4)'],
          ['Dia perto da referência de calorias (+3)', 'Dia bem acima da referência (−5)'],
        ]],
        ['p', '**Por que registrar o deslize faz crescer:** anotar o que come é um dos hábitos mais ligados à perda de peso. O que atrapalha é esconder o deslize, não o deslize.'],
        ['p', '**Por que não tem sequência:** o "já estraguei tudo" depois de um escorregão é o que costuma virar exagero, e quem segue regras flexíveis se sai melhor que quem segue regras rígidas. Aqui nenhum dia zera nada, e passar dias sem registrar só deixa o bichinho com saudade.'],
        ['nota', 'Segurança: o bichinho nunca morre e **não ganha nada** com jejum acima de 16 h nem com dia de pouquíssima comida (menos de 60% da referência). Se ele estiver sem energia, a saída é a próxima refeição no plano, nunca pular refeição.'],
        ['p', 'Nos estudos, jogos e recompensas em apps de saúde ajudam um pouco a manter um hábito (efeito pequeno a moderado). Use o bichinho como lembrete, não como cobrança. Dá para desligar em **Ajustes**.'],
      ],
      fontes: ['automonitorar', 'flexivel', 'gamificacao'],
    },
    {
      id: 'frequencia',
      icone: '⏰',
      titulo: 'Por que não de 3 em 3 horas',
      blocos: [
        ['p', 'A ideia de que comer pouco e muitas vezes “acelera o metabolismo” não se confirmou. Em ensaios com a mesma quantidade de calorias, **3 ou 6 refeições por dia emagrecem igual**, e comer mais vezes pode até aumentar a vontade de comer.'],
        ['p', 'Janelas de alimentação (o “jejum intermitente” do dia a dia) dão uma perda de peso **modesta, parecida com a de contar calorias**. A vantagem é prática: menos ocasiões para comer, menos decisões. Quem emagrece é o total do dia — a janela é só um jeito mais fácil de chegar lá.'],
        ['p', 'Comer cedo também ajuda: no mesmo cardápio, atrasar as refeições para a noite **aumentou a fome** e reduziu o gasto de energia. Por isso a cozinha fecha à noite.'],
      ],
      fontes: ['freq_rct', 'freq_nma', 'tre_jama', 'tre_nejm', 'tarde'],
    },
    {
      id: 'jejum',
      icone: '🍵',
      titulo: 'No jejum, pode',
      blocos: [
        ['ul', [
          '**Água** à vontade: gelada, com gás, com limão.',
          '**Chá sem açúcar**: ajuda a passar a vontade e conta como água.',
          '**Café puro** (sem açúcar e sem leite), se você não evita cafeína. Depois das 16 h, prefira os sem cafeína.',
          '**Refri zero**: não tem calorias, mas a OMS não recomenda adoçante como estratégia para emagrecer. Use como ponte para largar o refri comum, não como hábito.',
          '**Gelatina zero** e **caldo de legumes caseiro** quase não têm calorias: bons para enganar a vontade.',
        ]],
        ['tabela', [
          ['Chá', 'Cafeína', 'Quando'],
          ['Hortelã', 'não', 'depois de refeição pesada'],
          ['Gengibre', 'não', 'estufado, enjoo'],
          ['Erva-doce', 'não', 'vontade de doce, noite'],
          ['Camomila / erva-cidreira', 'não', 'noite'],
          ['Hibisco (gelado)', 'não', 'no lugar do refri'],
          ['Canela', 'não', 'vontade de doce'],
          ['Mate / chá verde', 'sim', 'manhã e começo da tarde'],
        ]],
        ['nota', 'Chá não emagrece sozinho: a revisão Cochrane sobre chá verde achou efeito pequeno e sem importância clínica. Ele serve para passar a vontade e hidratar. Hibisco pode baixar um pouco a pressão: se você toma remédio de pressão, não exagere.'],
      ],
      fontes: ['adocantes', 'cha_verde'],
    },
    {
      id: 'prato',
      icone: '🍽️',
      titulo: 'Como montar a próxima refeição',
      blocos: [
        ['ol', [
          '**Proteína em toda refeição**: uns 25–30 g, que é 1 filé do tamanho da mão, 3 ovos, 1 lata de atum ou 1 pote grande de iogurte natural. É o nutriente que mais segura a fome.',
          '**Comece pela salada, legumes ou uma sopa de legumes.** Um primeiro prato com pouca caloria e muito volume reduz o quanto se come na refeição.',
          '**Carboidrato por último.** Comer vegetais e proteína antes do arroz ou do pão diminui o pico de açúcar no sangue depois da refeição.',
          '**500 ml de água uns 30 minutos antes** das refeições principais: ajuda um pouco a comer menos.',
          '**Prato de referência**: metade salada e legumes, um quarto proteína, um quarto carboidrato (arroz, feijão, mandioca, batata).',
        ]],
        ['p', 'Arroz e feijão estão liberados: é uma das combinações mais equilibradas que existem. O que pesa é a quantidade e o que vem junto (fritura, refri, sobremesa).'],
      ],
      fontes: ['proteina', 'sopa', 'ordem', 'ordem2', 'agua', 'guia'],
    },
    {
      id: 'exagero',
      icone: '🛟',
      titulo: 'Exagerei. E agora?',
      blocos: [
        ['ol', [
          '**Sem culpa e sem castigo.** Não pule o dia seguinte, não faça 24 h de jejum, não “pague” na academia. Compensação extrema é o que transforma um exagero numa semana perdida.',
          '**Foi salgado** (miojo, fast-food, embutido)? 500 ml de água na próxima hora.',
          '**Foi muito carboidrato ou doce?** Caminhe 10–15 minutos logo depois — é quando a caminhada mais ajuda a baixar o pico de açúcar.',
          '**Foi à noite?** Não deite nas próximas 2 horas e escove os dentes: cozinha fechada.',
          '**Siga o plano do app**: jejum pelo tempo indicado e próxima refeição com proteína e vegetais.',
        ]],
        ['p', 'Para pôr em perspectiva: 1 kg de gordura são uns 7.700 kcal. Um exagero de 1.000 kcal vira, no máximo, uns 130 g de gordura. A balança de amanhã sobe mais do que isso, mas é **água e sal**, e some em 2 ou 3 dias. Olhe a média da semana, não o ponto.'],
      ],
      fontes: ['caminhada', 'flexivel', 'sodio'],
    },
    {
      id: 'fome',
      icone: '🫠',
      titulo: 'Fome ou vontade?',
      blocos: [
        ['ol', [
          '**Teste do ovo cozido:** você comeria um ovo cozido agora? Se não, é vontade de algo específico, não fome.',
          '**Água ou chá** agora: 500 ml.',
          '**Espere 10 minutos fazendo outra coisa**: banho, uma volta, escovar os dentes. Vontade vem em onda e costuma passar.',
          '**Falta pouco** para a próxima refeição? Antecipe a refeição, não belisque.',
          '**Falta muito e é fome de verdade?** Coma algo pequeno de proteína (~150 kcal): 2 ovos cozidos, 1 iogurte natural, 2 fatias de queijo branco. Registre: o plano se ajusta.',
        ]],
        ['p', 'Ter uma válvula de escape faz parte do plano. Regras rígidas, do tipo “nunca” e “tudo ou nada”, estão ligadas a mais episódios de exagero do que regras flexíveis.'],
      ],
      fontes: ['flexivel', 'proteina'],
    },
    {
      id: 'fora',
      icone: '🛵',
      titulo: 'Comer fora e delivery',
      blocos: [
        ['ul', [
          '**Self-service:** monte metade do prato com salada e legumes antes de tudo; depois proteína; carboidrato por último. Uma volta só.',
          '**Churrascaria:** carnes, salada e vinagrete à vontade; vá com calma em farofa, pão de alho, linguiça e sobremesa.',
          '**Hamburgueria:** 1 hambúrguer, sem batata e sem refri (ou troque a batata por salada). Peça sem molho extra.',
          '**Pizza:** 2 fatias com uma salada antes. Prefira sabores com menos embutido e queijo.',
          '**Japonês:** sashimi, temaki de peixe e sunomono; poucos hot rolls e cream cheese.',
          '**Lanchonete/padaria:** omelete, misto quente simples ou pão na chapa com ovo; suco natural sem açúcar ou café.',
          '**Bebida:** água, refri zero ou chá. Álcool soma calorias e solta o freio da fome.',
        ]],
        ['nota', 'Antes de sair, peça ajuda ao Coach: “vou na pizzaria, o que pedir?”.'],
      ],
      fontes: ['guia'],
    },
    {
      id: 'ultra',
      icone: '📦',
      titulo: 'Ultraprocessados: por que pesam tanto',
      blocos: [
        ['p', 'Num estudo controlado do NIH, as mesmas pessoas comeram **~500 kcal por dia a mais** quando a dieta era ultraprocessada, mesmo com cardápios oferecendo calorias, açúcar, gordura e fibra parecidos. Elas comiam mais rápido e engordaram; na dieta com comida de verdade, emagreceram.'],
        ['p', 'A regra de ouro do Guia Alimentar brasileiro: **prefira alimentos in natura ou minimamente processados e preparações caseiras a ultraprocessados.**'],
        ['ul', [
          '**Como reconhecer:** lista de ingredientes longa, com nomes que você não tem na cozinha (xarope, aromatizante, realçador de sabor, gordura vegetal).',
          '**Exemplos:** miojo, salgadinho de pacote, biscoito recheado, refrigerante, nuggets, salsicha, presunto, temperos prontos, cereal açucarado.',
          '**Exemplo real:** 1 miojo de galinha caipira (85 g) tem 381 kcal, 8 g de proteína e 1.408 mg de sódio. Três pacotes dão ~1.140 kcal e ~4,2 g de sódio — mais que o dobro do limite diário da OMS (2 g).',
        ]],
      ],
      fontes: ['ultra', 'guia', 'miojo', 'sodio'],
    },
    {
      id: 'habitos',
      icone: '🌙',
      titulo: 'Sono, álcool e movimento',
      blocos: [
        ['ul', [
          '**Sono:** dormir pouco faz comer mais — de ~250 a ~385 kcal por dia nos estudos. Proteger 7–8 h de sono é estratégia de emagrecimento.',
          '**Álcool:** além das calorias da bebida (uma lata de cerveja tem ~150 kcal), solta o freio e puxa petisco. Se for beber, defina antes quantas doses e alterne com água.',
          '**Caminhada depois de comer:** 10–15 minutos em ritmo leve logo após a refeição baixam o pico de açúcar do sangue.',
          '**Musculação 2–3× por semana:** preserva músculo enquanto você perde gordura.',
          '**Exercício não é crédito para comer:** o déficit vem do prato; o exercício melhora a saúde e ajuda a manter o peso.',
        ]],
      ],
      fontes: ['sono', 'caminhada', 'caminhada2'],
    },
    {
      id: 'mitos',
      icone: '🧂',
      titulo: 'Mitos que atrapalham',
      blocos: [
        ['ul', [
          '**“Tem que comer de 3 em 3 horas.”** Não tem. O total do dia é o que conta.',
          '**“Chá X ou termogênico seca a barriga.”** Não há evidência de efeito relevante.',
          '**“Refri zero é liberado à vontade.”** Não engorda direto, mas não ajuda a emagrecer e mantém o hábito do doce.',
          '**“Jaquei, o dia está perdido.”** Não existe dia perdido: existe a próxima refeição.',
          '**“Dia do lixo semanal é necessário.”** Não é. Se um dia sair do plano, o app só ajusta as próximas horas.',
          '**“Pesei mais hoje, engordei.”** Variação de 1–2 kg de um dia para o outro é água. Olhe a tendência.',
        ]],
      ],
      fontes: ['freq_rct', 'cha_verde', 'adocantes'],
    },
    {
      id: 'saude',
      icone: '🩺',
      titulo: 'Saúde e segurança',
      blocos: [
        ['p', '**Jejum só com acompanhamento médico se você:**'],
        ['ul', [
          'usa **insulina** ou remédio que pode dar hipoglicemia (como glibenclamida ou gliclazida) — a dose costuma precisar de ajuste;',
          'tem ou já teve **transtorno alimentar** (compulsão, bulimia, anorexia);',
          'está grávida ou amamentando, tem menos de 18 anos ou está abaixo do peso.',
        ]],
        ['p', '**Procure atendimento se houver:**'],
        ['ul', [
          'Tontura forte, desmaio ou visão escurecendo',
          'Palpitação, dor no peito ou falta de ar fora do normal',
          'Vômitos persistentes, câimbras fortes, urina muito escura, confusão',
          'Piora importante do humor, desânimo intenso ou pensamentos de se machucar (SAMU 192; CVV 188)',
        ]],
        ['p', '**Exames que valem pedir ao médico:** glicemia de jejum e hemoglobina glicada; colesterol e triglicerídeos; TGO/TGP e gama-GT (gordura no fígado); creatinina e ureia; sódio, potássio, TSH, vitamina D e B12; hemograma. Vale perguntar sobre apneia do sono.'],
        ['nota', 'Com a perda de peso, remédios de pressão e diabetes podem precisar de ajuste. Não pare nem mude remédios de uso contínuo (antidepressivos, por exemplo) por causa da dieta: isso é decisão do seu médico. Este app não substitui médico nem nutricionista.'],
      ],
      fontes: ['jejum_diabetes', 'jejum_quem'],
    },
  ];

  // ---- Modelos do Gemini ------------------------------------------------------------------
  // 'auto' = o app pergunta à API quais modelos a SUA chave enxerga e usa o melhor disponível.
  // Ordem de preferência. Os dois primeiros foram testados e respondem rápido; os mais novos ficam depois porque
  // um nome que não existe NÃO dá erro: a chamada fica pendurada até estourar o tempo.
  const MODEL_PREF = ['gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash-lite'];
  const MODELS = ['auto', ...MODEL_PREF.slice(0, 5)];
  // modelos que já foram o padrão do app mas não existem na API: migrados para 'auto'
  const MODELS_MORTOS = ['gemini-3.7-flash'];

  g.AppData = { TAGS, TAGS_MANUAIS, CORTES, CHAS, TAMANHOS, EXEMPLOS, QUICK_PROMPTS, FONTES, REGRAS, GUIA, MODEL_PREF, MODELS, MODELS_MORTOS };
})(typeof window !== 'undefined' ? window : globalThis);

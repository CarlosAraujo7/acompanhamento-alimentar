# E agora? (PWA)

App para celular e computador (instalável) para emagrecer **sem dieta de gramas, sem pontos e sem sequência de dias**.

Você conta o que comeu, do jeito que foi: por voz, foto, texto ou só escolhendo o tamanho. Por exemplo: *“acabei de comer 3 miojos de galinha caipira”*. A IA estima as calorias e o app responde o que fazer agora:

> **Refeição pesada (~1.140 kcal) e muito salgada.**
> **Agora:** 500 ml de água e 10–15 min de caminhada leve.
> **Até 20:00:** jejum; só água, chá de hortelã ou café puro.
> **20:00:** refeição leve, como omelete de 3 ovos com tomate e salada grande. Evite massa e pão.
> **21:30:** a cozinha fecha.

Tudo roda no navegador, sem servidor e sem build: são só arquivos estáticos.

Navegação no celular: **Agora · Diário · ➕ (registrar) · Guia · Coach**, embaixo. Os **Ajustes** ficam na engrenagem do canto superior direito. No computador, o menu vira uma barra lateral (veja [Usar no computador](#usar-no-computador)).

## Como o app decide

As regras estão explicadas, com as fontes, na aba **Guia** do app e em [GUIA.md](GUIA.md). Em resumo:

| Refeição | Calorias | Até a próxima |
|---|---|---|
| Beliscada | até 250 kcal | 3 h |
| Normal | 250 a 650 kcal | 4 h |
| Cheia | 650 a 1.100 kcal | 6 h |
| Pesada | acima de 1.100 kcal | 8 h |

- O que vier até 1 h depois (segundo prato, sobremesa) **soma com a refeição**.
- Beliscada no meio do jejum **não zera o relógio**, e comer de novo no meio do jejum **nunca adianta** a próxima refeição.
- **A cozinha fecha à noite** no horário que você escolher. Se a próxima refeição cairia depois disso, fica para amanhã, com um jejum noturno de 12 a 16 h. Se o dia ainda está leve, o app marca um **jantar leve** antes.
- Água, chá sem açúcar, café puro e refri zero **não quebram o jejum**.
- O app **nunca** sugere mais de 16 h sem comer, nem “compensar” um exagero.
- Calorias são **informação**, não meta rígida. A referência diária é o gasto estimado (Mifflin-St Jeor × atividade) menos ~600 kcal, com piso de segurança.

Os horários vêm de um motor simples (`js/engine.js`), que funciona **sem internet e sem IA**. A IA só estima as calorias, marca as características (ultraprocessado, muito sal, pouca proteína…), comenta e sugere o que comer. Ela não decide horários.

## Restrições (o que você quer cortar)

Em **Ajustes → O que você quer cortar** você escolhe, por exemplo: refrigerante comum, doces, frituras, delivery, ultraprocessados, álcool ou comer depois da cozinha fechar. Também dá para escrever outra coisa.

Quando uma refeição fura uma restrição, ela aparece marcada (“furou: Frituras”). Na semana, o app conta **em quantos dias** aconteceu, nunca uma sequência: um dia ruim não apaga nada.

## O bichinho

Depois do cadastro o app apresenta um bichinho: você dá o nome e escolhe a cor. Ele fica na tela **Agora**, reage a cada registro e mostra como o plano está indo. Tem duas medidas, separadas de propósito:

- **Crescimento:** soma a cada refeição registrada (inclusive o deslize), a cada espera cumprida e a cada noite de cozinha fechada. **Nunca diminui.** Estágios: semente, broto, muda, ramo, botão e flor.
- **Energia (0 a 100):** mostra só os últimos dias. Esperar o tempo do plano, cumprir o jejum da noite e pôr proteína e vegetais no prato dão energia; comer no meio do jejum, comer com a cozinha fechada e furar uma restrição tiram. Cada acontecimento pesa metade a cada ~36 h, então um dia ruim derruba e um ou dois dias no plano recuperam.

Ele **não morre** e não tem sequência para perder. As conquistas, depois de ganhas, ficam para sempre. Também **não ganha nada** com jejum acima de 16 h nem com dia de pouquíssima comida: o app não premia comer menos do que precisa. Dias sem registrar só deixam o bichinho com saudade.

Toque nele para ver o que mexeu com a energia nos últimos dias, as conquistas, e para trocar o nome e a cor. A tabela completa de pontos está em [GUIA.md](GUIA.md#bichinho). Para esconder: **Ajustes → Preferências → Mostrar o bichinho**.

## Instalar no celular

O celular só instala PWA e ativa o modo offline se o site estiver em **HTTPS**. O jeito mais simples (e gratuito):

**GitHub Pages**
1. Envie o conteúdo desta pasta para um repositório no GitHub.
2. No repositório: *Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `(root)` → Save*.
3. Em ~1 minuto o app fica em `https://SEU-USUARIO.github.io/NOME-DO-REPO/`. Abra esse endereço no celular.

> O Pages gratuito exige repositório **público**. Isso é seguro aqui: o código não tem dado pessoal (veja abaixo). Todos os caminhos são relativos, então funciona em subpasta sem ajuste.
>
> Para atualizar: envie os arquivos novos. O app confere a versão no servidor sempre que abre com internet.

Alternativas sem comando de build: Netlify Drop (<https://app.netlify.com/drop>, arrastar a pasta) ou Cloudflare Pages.

Depois de abrir no celular:
- **Android (Chrome):** menu ⋮ → *Instalar app*.
- **iPhone (Safari):** Compartilhar → *Adicionar à Tela de Início*.

## Usar no computador

Abra o mesmo endereço no Chrome ou no Edge. Em tela larga, o menu vira uma **barra lateral** com o botão **Registrar**, e a tela **Agora** fica em duas colunas: o plano à esquerda; o bichinho, o registro e o peso à direita. Diário, Guia e Ajustes também usam a largura, e as janelas abrem no centro da tela.

- **Atalhos:** `N` abre o registro (fora de campos de texto), `Esc` fecha a janela aberta e, no Coach, `Enter` envia (`Shift+Enter` pula linha).
- **Instalar como programa:** no Chrome ou no Edge, use o ícone de instalar na barra de endereço (ou o menu → *Instalar*). Ele abre em janela própria e funciona sem internet.
- **Celular e computador não se sincronizam:** cada aparelho guarda os próprios dados. Para levar os dados de um para o outro, use **Ajustes → Dados → Exportar backup** em um e **Importar backup** no outro. A importação substitui os dados do aparelho que recebe, e o bichinho vai junto. A chave do Gemini não vai no backup: num aparelho novo, cole-a em **Ajustes**.

## Privacidade

O código **não** contém peso, altura, idade, nome nem a chave do Gemini. Na primeira abertura o app pede esses dados e os guarda **só no aparelho** (`localStorage`). Quem abrir o mesmo endereço vê um app vazio, pedindo os próprios dados.

Ao usar a IA, vão para o Google: perfil (idade, altura, sexo, pesos recentes, metas), horários da sua janela, restrições, o que você registrou hoje e um resumo dos últimos 7 dias, o texto de *Sobre você*, o estágio, a energia e o humor do bichinho (para o coach comentar) e, conforme o registro, **o áudio** ou **a foto** (não ficam salvos no app). O seu nome e o nome do bichinho **não** são enviados.

## Ativar a IA (Gemini)

1. Crie uma chave grátis em <https://aistudio.google.com/apikey>.
2. No app: **Ajustes → IA (Gemini) → cole a chave → Testar conexão**.

- **Modelo:** deixe em *Automático*. O app pergunta ao Google quais modelos a sua chave enxerga, usa o melhor disponível e, se um falhar, passa para o próximo. **Ajustes → Diagnóstico** mostra o motivo exato de qualquer falha.
- A chave fica só no aparelho e vai no cabeçalho `x-goog-api-key`, nunca na URL. **Nunca coloque a chave no código nem no repositório.** Ela não entra no backup exportado.
- Se restringir a chave no Google Cloud por “referenciador HTTP”, libere o endereço do seu Pages (`https://SEU-USUARIO.github.io/*`), senão toda chamada dá 403.
- Sem chave, o app continua funcionando com o registro **No olho**: você escolhe o tamanho (beliscada, normal, cheia, exagerei) e o plano sai do mesmo jeito.

## Registrar o que comeu

Toque no **➕** (ou em *Registrar*) e escolha:

- **Falar:** grave do jeito que fala (“no almoço comi arroz, feijão, um bife e salada”).
- **Foto:** do prato, da embalagem ou do cardápio. Dá para acrescentar um detalhe (“comi só metade”).
- **Escrever:** o mesmo, digitado.
- **No olho:** sem IA; escolha o tamanho e ajuste as calorias se quiser.

Antes de gravar, a tela **Confere aí** mostra os itens e as calorias (dá para editar), o dia e a hora, e uma prévia do que muda no plano. Se a IA ficou em dúvida, ela pergunta (“a batata era porção pequena ou média?”). Depois de registrar há **Desfazer**. Toque em qualquer registro do dia para editar ou excluir.

Também dá para registrar o peso falando (“me pesei: 98,4”) ou em **Diário → Peso → Pesar**.

## Avisos

- No plano há **Lembrete no calendário**: baixa um `.ics` com alarme para a hora em que o jejum acaba. É o jeito garantido de ser avisado com o app fechado.
- **Avisar aqui** usa as notificações do navegador (funcionam com o app aberto ou em segundo plano; com o app fechado, o celular pode não entregar).

## Quem usava a versão antiga

Ao abrir a versão nova, os dados são convertidos sozinhos: as refeições marcadas e as comidas contadas viram registros, e os pesos continuam. Pontos e sequência saem. Uma cópia intacta da versão antiga fica guardada em **Ajustes → Dados**. Na primeira abertura, a tela **O app mudou** pede para conferir os horários e as restrições.

## Seus dados

- Ficam no `localStorage` do aparelho. Limpar os dados do navegador **apaga tudo**: use **Ajustes → Exportar backup** de vez em quando. O backup não leva a chave nem a conversa com o coach.
- No iPhone, o app instalado e o Safari têm armazenamento separado: use direto pelo app instalado.

## Testar no computador

```bash
python tools/servidor.py
```

Abra <http://localhost:8765>. (`localhost` conta como seguro, então o service worker funciona.) O servidor manda o navegador sempre buscar a versão nova dos arquivos, útil enquanto você edita.

Testes automáticos (Node 18+, sem instalar nada):

```bash
node --test tests/engine.test.js tests/pet.test.js tests/store.test.js tests/gemini.test.js
```

## Estrutura

| Arquivo | Função |
|---|---|
| `index.html`, `css/style.css` | Casca e visual (tema claro, escuro ou automático; celular e computador) |
| `js/engine.js` | **Motor**: tamanho da refeição, quanto esperar, cozinha fechada, ações de agora, chá, “tô com fome” |
| `js/pet.js` | Regras do bichinho: acontecimentos, energia, crescimento, estágios, humor e conquistas (sem tela) |
| `js/petui.js` | Tela do bichinho: desenho em SVG, cartão, ficha, adoção e avisos |
| `js/data.js` | Conteúdo: Guia e fontes, restrições, chás, etiquetas, textos fixos |
| `js/store.js` | Dados no aparelho, migração da versão antiga, restrições da semana, peso, backup |
| `js/app.js` | Telas: Agora, Diário, Guia, Coach, Ajustes, boas-vindas |
| `js/logui.js` | Registro: voz, foto, texto e no olho; conferir, editar e desfazer |
| `js/gemini.js` | Cliente do Gemini (descoberta de modelos, tentativas, diagnóstico), registro com IA e coach |
| `js/voice.js` | Gravação do microfone (WAV 16 kHz) e leitura em voz alta |
| `js/charts.js` | Gráficos em SVG, sem bibliotecas (anel do jejum, calorias da semana, peso) |
| `js/ics.js` | Lembrete `.ics` para o calendário |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA (offline e instalação) |
| `tests/` | Testes do motor, do bichinho, dos dados e do registro com IA (Gemini simulado) |
| `tools/gerar-guia.js` | Gera o `GUIA.md` a partir de `js/data.js` |
| `tools/gerar-icones.py` | Gera os ícones (precisa de Pillow) |
| `tools/servidor.py` | Servidor local para testar |

Para mudar o texto do Guia, edite `js/data.js` e rode `node tools/gerar-guia.js` para atualizar o `GUIA.md`.

---

Estimativas aproximadas. O app não substitui médico ou nutricionista. Se você usa insulina ou remédio para diabetes, está grávida ou amamentando, ou já teve transtorno alimentar, fale com o médico antes de fazer jejum.

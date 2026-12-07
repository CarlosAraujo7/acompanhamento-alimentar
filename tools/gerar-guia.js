/*
 * Gera o GUIA.md (o mesmo conteúdo da aba Guia do app, com as fontes) a partir de js/data.js.
 * Uso:  node tools/gerar-guia.js
 * Edite o texto em js/data.js e rode de novo; não edite o GUIA.md à mão.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
require(path.join(root, 'js/util.js'));
require(path.join(root, 'js/data.js'));
const D = globalThis.AppData;

// tabelas em Markdown: "|" dentro do texto quebraria a coluna
const cell = (s) => String(s).replace(/\|/g, '\\|');

function bloco([tipo, v]) {
  if (tipo === 'p') return `${v}\n`;
  if (tipo === 'nota') return `> ${v}\n`;
  if (tipo === 'ul') return `${v.map((x) => `- ${x}`).join('\n')}\n`;
  if (tipo === 'ol') return `${v.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n`;
  if (tipo === 'tabela') {
    const [h, ...rows] = v;
    const linha = (r) => `| ${r.map(cell).join(' | ')} |`;
    return [linha(h), `|${h.map(() => '---').join('|')}|`, ...rows.map(linha)].join('\n') + '\n';
  }
  throw new Error(`bloco desconhecido: ${tipo}`);
}

function main() {
  const out = [];
  out.push('# Guia do "E agora?"');
  out.push('');
  out.push('> Gerado a partir de `js/data.js` com `node tools/gerar-guia.js`. É o mesmo texto da aba **Guia** do app.');
  out.push('> Informação geral, baseada em estudos e no Guia Alimentar para a População Brasileira: não substitui consulta com médico ou nutricionista.');
  out.push('');
  out.push(`## As ${D.REGRAS.length} regras`);
  out.push('');
  D.REGRAS.forEach(([t, d], i) => out.push(`${i + 1}. **${t}** ${d}`));
  out.push('');
  out.push('## Sumário');
  out.push('');
  for (const s of D.GUIA) out.push(`- [${s.titulo}](#${s.id})`);
  out.push('');

  const usadas = new Set();
  for (const s of D.GUIA) {
    out.push(`<a id="${s.id}"></a>`);
    out.push('');
    out.push(`## ${s.icone} ${s.titulo}`);
    out.push('');
    for (const b of s.blocos) out.push(bloco(b));
    const fontes = (s.fontes || []).filter((id) => {
      if (!D.FONTES[id]) throw new Error(`fonte desconhecida em "${s.id}": ${id}`);
      return true;
    });
    if (fontes.length) {
      out.push('**Fontes:**');
      out.push('');
      for (const id of fontes) {
        usadas.add(id);
        out.push(`- [${D.FONTES[id].nome}](${D.FONTES[id].url})`);
      }
      out.push('');
    }
  }

  const resto = Object.keys(D.FONTES).filter((id) => !usadas.has(id));
  if (resto.length) {
    out.push('## Outras fontes usadas no app');
    out.push('');
    for (const id of resto) out.push(`- [${D.FONTES[id].nome}](${D.FONTES[id].url})`);
    out.push('');
  }

  const file = path.join(root, 'GUIA.md');
  fs.writeFileSync(file, out.join('\n').replace(/\n{3,}/g, '\n\n'), 'utf8');
  console.log(`GUIA.md gerado: ${D.GUIA.length} seções, ${Object.keys(D.FONTES).length} fontes.`);
}

main();

/*
 * Lembrete em arquivo .ics (calendário). Importado no Google Agenda / Calendário do celular, o alarme toca
 * mesmo com o app fechado — notificação de PWA sem servidor não é confiável com o app fechado.
 */
(function (g) {
  'use strict';
  const U = g.U;

  const stamp = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

  // RFC 5545: escapar \ ; , e quebras de linha em campos TEXT
  const txt = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  // RFC 5545: linhas com no máx. 75 bytes; continuação começa com um espaço (sem cortar caractere UTF-8)
  function fold(line) {
    const enc = new TextEncoder();
    if (enc.encode(line).length <= 75) return line;
    const out = [];
    let cur = '';
    let bytes = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (bytes + b > 75) {
        out.push(cur);
        cur = ' ';
        bytes = 1;
      }
      cur += ch;
      bytes += b;
    }
    out.push(cur);
    return out.join('\r\n');
  }

  /** Um evento único (horário em UTC) com alarme na hora. */
  function build({ title, start, desc = '', minutes = 10 }) {
    const ev = [
      'BEGIN:VEVENT',
      `UID:${start}-${U.uid()}@e-agora`,
      `DTSTAMP:${stamp(Date.now())}`,
      `DTSTART:${stamp(start)}`,
      `DURATION:PT${minutes}M`,
      `SUMMARY:${txt(title)}`,
      `DESCRIPTION:${txt(desc)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${txt(title)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    ].map(fold);
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//E agora//PT-BR//', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
  }

  function download(opts) {
    U.download(`lembrete-${U.hhmm(opts.start).replace(':', 'h')}.ics`, 'text/calendar', build(opts));
  }

  g.ICS = { build, download };
})(typeof window !== 'undefined' ? window : globalThis);

// Builds the Word file. d = the docx library; needs tally, countOf, phoneProblem from parse.js.
function buildWord(d, { title, orders, names, opts }, P) {
  const { Document, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType, BorderStyle, VerticalAlign, HeadingLevel, LevelFormat, Tab, TabStopType } = d;
  const FONT = 'Arial', FULL = 9638;
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' }, borders = { top: line, bottom: line, left: line, right: line };
  const spare = orders.find(o => o.spare), left = spare ? P.countOf(spare) : 0, people = orders.filter(o => o !== spare);
  orders = left ? [spare, ...people] : people;
  const total = orders.reduce((a, o) => a + P.countOf(o), 0);
  const keep = s => s.replace(/ /g, '\u00A0');

  // cells: arrays of lines; a line is a string or a list of runs
  const table = (widths, centre, pad, head, body, foot) => {
    const cell = (lines, i, o) => new TableCell({
      width: { size: widths[i], type: WidthType.DXA }, borders, verticalAlign: VerticalAlign.CENTER,
      margins: { top: pad, bottom: pad, left: 120, right: 120 },
      shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
      children: lines.map(t => new Paragraph({
        alignment: centre.includes(i) ? AlignmentType.CENTER : AlignmentType.LEFT,
        tabStops: [{ type: TabStopType.LEFT, position: 2210 }],
        children: Array.isArray(t) ? t : [new TextRun({ text: t, bold: !!o.bold })],
      })),
    });
    const row = (cells, o) => new TableRow({ cantSplit: true, tableHeader: !!o.header, children: cells.map((c, i) => cell(c, i, o)) });
    return new Table({ width: { size: FULL, type: WidthType.DXA }, columnWidths: widths, rows: [
      row(head.map(h => [h]), { header: true, bold: true, fill: 'E7E6E6' }),
      ...body.map(r => row(r, {})),
      row(foot.map(h => [h]), { bold: true, fill: 'F2F2F2' }),
    ] });
  };
  const bold = t => [new TextRun({ text: t, bold: true })];
  const h1 = (text, pageBreakBefore) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore, children: [new TextRun(text)] });

  const out = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(`Tổng hợp bánh ${title}`)] }),
    new Paragraph({ spacing: { after: 200 }, children: [new TextRun(`Tổng cộng ${total} bánh, ${people.length} khách${left ? `, gồm ${left} bánh dư` : ''}`)] }),
  ];

  if (opts.byCake) {
    const rows = P.tally(orders, names).map(r => [[r.name], [bold(String(r.q))], [r.who.map(w => keep(w.q > 1 ? `${w.name} (x${w.q})` : w.name)).join(', ')]]);
    out.push(table([2600, 1300, 5738], [1], 60, ['Loại bánh', 'Số lượng', 'Khách đặt'], rows, ['Tổng cộng', String(total), '']));
  }

  const wrong = opts.phoneCheck ? orders.filter(o => P.phoneProblem(o.phone)) : [];
  if (wrong.length) {
    out.push(h1('Cần hỏi lại khách'));
    wrong.forEach(o => out.push(new Paragraph({ numbering: { reference: 'n', level: 0 }, spacing: { after: 60 }, children: [
      new TextRun({ text: `${o.name}: `, bold: true }), new TextRun(`số điện thoại ${o.phone} ${P.phoneProblem(o.phone)}.`)] })));
  }

  if (opts.byCustomer) {
    out.push(h1('Danh sách theo khách', opts.byCake || wrong.length > 0));
    const pack = a => {
      if (opts.phone || a.length <= 2) return a;
      const o = [];
      for (let i = 0; i < a.length; i += 2) o.push([new TextRun({ children: a[i + 1] ? [a[i], new Tab(), a[i + 1]] : [a[i]] })]);
      return o;
    };
    const rows = orders.map(o => {
      const extra = opts.notes ? [o.note, o.via].filter(Boolean).join(', ') : '';
      const who = [new TextRun({ text: o.name || 'Chưa có tên', bold: true })];
      if (extra) who.push(new TextRun(` (${extra})`));
      return [[o === spare ? 'Dư' : String(people.indexOf(o) + 1)], [who], ...(opts.phone ? [[o.phone || '']] : []), pack(o.items.map(x => `${x.q} ${x.c}`)), [bold(String(P.countOf(o)))]];
    });
    out.push(opts.phone
      ? table([720, 2700, 1650, 3268, 1300], [0, 4], 40, ['STT', 'Khách', 'Điện thoại', 'Bánh đặt', 'Số lượng'], rows, ['', 'Tổng cộng', '', '', String(total)])
      : table([720, 2930, 4688, 1300], [0, 3], 40, ['STT', 'Khách', 'Bánh đặt', 'Số lượng'], rows, ['', 'Tổng cộng', '', String(total)]));
  }

  return new Document({
    title: `Tổng hợp bánh ${title}`,
    styles: { default: {
      document: { run: { font: FONT, size: 22, language: { value: 'vi-VN' } } },
      title: { run: { font: FONT, size: 36, bold: true }, paragraph: { spacing: { before: 0, after: 60 }, keepNext: true } },
      heading1: { run: { font: FONT, size: 26, bold: true }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true } },
    } },
    numbering: { config: [{ reference: 'n', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 260 } } } }] }] },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children: out }],
  });
}
if (typeof module !== 'undefined') module.exports = { buildWord };

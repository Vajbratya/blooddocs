/** Word files. `toDocx(editor.getJSON())` gives the bytes of a .docx, and `fromDocx(bytes)` gives
 *  JSON for `editor.setContent()`. No dependencies. */

// ── zip ───────────────────────────────────────────────────────────────────────────────────

const enc = new TextEncoder();
const dec = new TextDecoder();
let crcs;
const crc = (b) => {
  crcs ??= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcs[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
/** Unpacks, and stops when it gets longer than `room`: a small file can claim to hold very little. */
const inflate = async (b, room) => {
  const from = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  for (;;) {
    const { done, value } = await from.read();
    if (done) return new Uint8Array(await new Blob(parts).arrayBuffer());
    if ((room.left -= value.length) < 0) {
      from.cancel().catch(() => {});
      throw new Error('This Word file is too large');
    }
    parts.push(value);
  }
};
const pipe = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
export const zip = async (files) => {
  const parts = [];
  const dir = [];
  let at = 0;
  for (const [name, data] of files) {
    const raw = typeof data === 'string' ? enc.encode(data) : data;
    const n = enc.encode(name);
    const small =
      'CompressionStream' in globalThis && raw.length > 200
        ? await pipe(raw, new CompressionStream('deflate-raw'))
        : raw;
    const how = small !== raw && small.length < raw.length ? 8 : 0;
    const body = how ? small : raw;
    const head = (sig, extra) => {
      const v = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46));
      let o = 0;
      const u2 = (x) => {
        v.setUint16(o, x, true);
        o += 2;
      };
      const u4 = (x) => {
        v.setUint32(o, x, true);
        o += 4;
      };
      u4(sig);
      if (extra) u2(20);
      u2(20);
      u2(0x800);
      u2(how);
      u2(0);
      u2(0x21);
      u4(crc(raw));
      u4(body.length);
      u4(raw.length);
      u2(n.length);
      u2(0);
      if (extra) {
        u2(0);
        u2(0);
        u2(0);
        u4(0);
        u4(at);
      }
      return new Uint8Array(v.buffer);
    };
    dir.push(head(0x02014b50, true), n);
    parts.push(head(0x04034b50), n, body);
    at += 30 + n.length + body.length;
  }
  const size = dir.reduce((a, x) => a + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  const all = [...parts, ...dir, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, x) => a + x.length, 0));
  let o = 0;
  for (const x of all) {
    out.set(x, o);
    o += x.length;
  }
  return out;
};
export const unzip = async (b) => {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This is not a Word file');
  const out = new Map();
  let p = v.getUint32(e + 16, true);
  const room = { left: 3e8 };
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('This Word file is damaged');
    const how = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
    const at = v.getUint32(p + 42, true);
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!/^word\//.test(name)) continue;
    const body = b.subarray(from, from + size);
    out.set(name, async () => (how === 8 ? inflate(body, room) : body));
  }
  return out;
};

// ── out ───────────────────────────────────────────────────────────────────────────────────

const esc = (s) =>
  String(s)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const hex = (c) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c ?? '') ?? /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c ?? '');
  if (m) return (m[2] ? m[1] + m[1] + m[2] + m[2] + m[3] + m[3] : m[1]).toUpperCase();
  const r = /rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(c ?? '');
  return r
    ? r
        .slice(1, 4)
        .map((x) => (+x).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    : '';
};
/** Paper sizes in points. */
export const PAPER = { A3: [842, 1191], A4: [595, 842], A5: [420, 595], Letter: [612, 792], Legal: [612, 1008] };
/** A page setup with everything filled in. Margins are in millimetres: top, right, bottom, left. */
export const setup = (p) => ({ size: 'A4', wide: false, margins: [25, 25, 25, 25], header: '', footer: '', ...p });
/** The text an object in a line reads as. `vars` are the values of the document's variables. */
export const says = (n, vars) => {
  const { kind, value = '' } = n.attrs ?? {};
  if (n.type === 'mention') return '@' + (n.attrs?.label ?? n.attrs?.id);
  if (n.type === 'inlineMath') return n.attrs?.latex ?? '';
  if (kind === 'var') return String(vars?.[value.split('|')[0]] ?? '') || `[${value.split('|')[0]}]`;
  if (kind === 'ruby') return value.split('|')[0] + ' (' + (value.split('|')[1] ?? '') + ')';
  return kind === 'note' ? '' : value;
};

/** `picture(src)` turns an image address into `{bytes, type, width, height}`, or null. `page` is the page
 *  setup, and `vars` has the values of variables. Changes that wait for a review stay changes in Word when
 *  the JSON has them, as from `getJSON({ changes: true })`. */
export async function toDocx(json, { picture = dataPicture, page, vars, now = new Date() } = {}) {
  const paper = setup(page);
  const notes = [];
  let changes = 0;
  const when = now.toISOString().slice(0, 19) + 'Z';
  const rels = [];
  const media = [];
  const nums = [];
  const rel = (type, target, outside) => {
    const id = 'rId' + (rels.length + 10);
    rels.push(
      `<Relationship Id="${id}" Type="${REL}${type}" Target="${esc(target)}"${outside ? ' TargetMode="External"' : ''}/>`,
    );
    return id;
  };
  const run = (n) => {
    const m = Object.fromEntries((n.marks ?? []).map((x) => [x.type, x.attrs ?? {}]));
    if (n.type === 'hardBreak') return '<w:r><w:br/></w:r>';
    if (n.type === 'atom' && n.attrs?.kind === 'note') {
      notes.push(n.attrs.value ?? '');
      return `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${notes.length + 1}"/></w:r>`;
    }
    const text = n.text ?? says(n, vars);
    const st = m.textStyle ?? {};
    const em = parseFloat(st.fontSize);
    const p = [
      m.code ? '<w:rStyle w:val="CodeChar"/>' : m.link ? '<w:rStyle w:val="Hyperlink"/>' : '',
      st.fontFamily ? `<w:rFonts w:ascii="${face(st.fontFamily)}" w:hAnsi="${face(st.fontFamily)}"/>` : '',
      m.bold ? '<w:b/>' : '',
      m.italic || n.type === 'inlineMath' ? '<w:i/>' : '',
      m.strike ? '<w:strike/>' : '',
      hex(st.color) ? `<w:color w:val="${hex(st.color)}"/>` : '',
      em ? `<w:sz w:val="${Math.round(/em$/.test(st.fontSize) ? em * 22 : em * 1.5)}"/>` : '',
      m.highlight ? '<w:highlight w:val="yellow"/>' : '',
      m.underline ? '<w:u w:val="single"/>' : '',
      m.superscript ? '<w:vertAlign w:val="superscript"/>' : m.subscript ? '<w:vertAlign w:val="subscript"/>' : '',
    ].join('');
    const r = `<w:r>${p ? `<w:rPr>${p}</w:rPr>` : ''}${text
      .split(/([\n\t])/)
      .map((t) =>
        t === '\n'
          ? '<w:br/>'
          : t === '\t'
            ? '<w:tab/>'
            : t
              ? `<w:${m.deletion ? 'delText' : 't'} xml:space="preserve">${esc(t)}</w:${m.deletion ? 'delText' : 't'}>`
              : '',
      )
      .join('')}</w:r>`;
    const by = m.insertion ?? m.deletion;
    // A variable is a content control in Word.
    const field = (x) =>
      n.type === 'atom' && n.attrs?.kind === 'var'
        ? `<w:sdt><w:sdtPr><w:alias w:val="${esc(n.attrs.value ?? '')}"/><w:tag w:val="variable"/></w:sdtPr><w:sdtContent>${x}</w:sdtContent></w:sdt>`
        : x;
    if (by) {
      const tag = m.deletion ? 'w:del' : 'w:ins';
      return field(
        `<${tag} w:id="${++changes}" w:author="${esc(by.author || 'Unknown')}" w:date="${when}">${r}</${tag}>`,
      );
    }
    return m.link ? `<w:hyperlink r:id="${rel('hyperlink', m.link.href ?? '', true)}">${r}</w:hyperlink>` : field(r);
  };
  const inline = (n) => (n.content ?? []).map(run).join('');
  const para = (body, { style = '', num, level = 0, ind = 0, align, extra = '' } = {}) => {
    const p = [
      style ? `<w:pStyle w:val="${style}"/>` : '',
      num ? `<w:numPr><w:ilvl w:val="${Math.min(level, 8)}"/><w:numId w:val="${num}"/></w:numPr>` : '',
      extra,
      ind && !num ? `<w:ind w:left="${ind * 360}"/>` : '',
      align && align !== 'left' ? `<w:jc w:val="${align === 'justify' ? 'both' : align}"/>` : '',
    ].join('');
    return `<w:p>${p ? `<w:pPr>${p}</w:pPr>` : ''}${body}</w:p>`;
  };
  let pics = 0;
  const image = async (src) => {
    const x = await picture(src).catch(() => null);
    if (!x) return para(run({ text: '[Image]' }));
    const k = ++pics;
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif' }[x.type];
    if (!ext) return para(run({ text: '[Image]' }));
    media.push([`word/media/image${k}.${ext}`, x.bytes]);
    const s = Math.min(1, 600 / x.width);
    const cx = Math.round(x.width * s * 9525);
    const cy = Math.round(x.height * s * 9525);
    return para(
      `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${k}" name="Image ${k}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${k}" name="Image ${k}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rel('image', `media/image${k}.${ext}`)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
    );
  };
  const blocks = async (list, o = {}) => {
    let out = '';
    for (const n of list ?? []) out += await block(n, o);
    return out;
  };
  const block = async (n, o) => {
    const align = n.attrs?.textAlign;
    switch (n.type) {
      case 'paragraph':
        return para(inline(n), { ...o, align });
      case 'heading':
        return para(inline(n), { ...o, style: 'Heading' + (n.attrs?.level ?? 1), align });
      case 'blockquote':
        return blocks(n.content, { ...o, style: 'Quote' });
      case 'codeBlock':
        return (n.content ?? [])
          .map((x) => x.text)
          .join('')
          .split('\n')
          .map((l) => para(run({ text: l }), { ...o, style: 'Code' }))
          .join('');
      case 'horizontalRule':
        return para('', { extra: '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="AAAAAA"/></w:pBdr>' });
      case 'image':
        return image(n.attrs?.src ?? '');
      case 'blockMath':
        return para(run({ type: 'inlineMath', attrs: n.attrs }), { ...o, align: 'center' });
      case 'embed':
        return n.attrs?.kind === 'math'
          ? para(run({ type: 'inlineMath', attrs: { latex: n.attrs.tex } }), { align: 'center' })
          : '';
      case 'details': {
        const [a, b] = n.content ?? [];
        return (
          para(run({ text: '▾ ' }) + inline(a ?? {}), { ...o }) +
          (await blocks(b?.content, { ...o, ind: (o.ind ?? 0) + 1 }))
        );
      }
      case 'bulletList':
      case 'orderedList':
      case 'taskList': {
        const level = o.num ? (o.level ?? 0) + 1 : 0;
        let num = 1;
        if (n.type === 'orderedList') {
          nums.push(FORMS[n.attrs?.type] ?? 'decimal');
          num = nums.length + 1;
        }
        let out = '';
        for (const li of n.content ?? []) {
          const [first, ...rest] = li.content ?? [];
          const box = n.type === 'taskList' ? run({ text: li.attrs?.checked ? '☑ ' : '☐ ' }) : '';
          out += para(
            box + inline(first ?? {}),
            box
              ? { ind: level + 1 + (o.ind ?? 0), align: first?.attrs?.textAlign }
              : { num, level, align: first?.attrs?.textAlign },
          );
          out += await blocks(rest, { ...o, num, level, style: '' });
        }
        return out;
      }
      case 'table': {
        const rows = n.content ?? [];
        const cols = Math.max(
          1,
          ...rows.map((r) => (r.content ?? []).reduce((a, c) => a + (c.attrs?.colspan ?? 1), 0)),
        );
        const w = rows[0]?.content?.flatMap((c) => c.attrs?.colwidth ?? Array(c.attrs?.colspan ?? 1).fill(0)) ?? [];
        const sum = w.length === cols && w.every(Boolean) ? w.reduce((a, b) => a + b) : 0;
        const width = (i, k = 1) =>
          Math.round(sum ? (w.slice(i, i + k).reduce((a, b) => a + b, 0) / sum) * 9360 : (9360 / cols) * k);
        const down = [];
        let out = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="9360" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${Array.from({ length: cols }, (_, i) => `<w:gridCol w:w="${width(i)}"/>`).join('')}</w:tblGrid>`;
        for (const r of rows) {
          out += '<w:tr>';
          const cells = [...(r.content ?? [])];
          for (let c = 0; c < cols;) {
            if (down[c]?.left > 0) {
              const d = down[c];
              d.left--;
              out += `<w:tc><w:tcPr><w:tcW w:w="${width(c, d.w)}" w:type="dxa"/>${d.w > 1 ? `<w:gridSpan w:val="${d.w}"/>` : ''}<w:vMerge/></w:tcPr><w:p/></w:tc>`;
              c += d.w;
              continue;
            }
            const x = cells.shift();
            const k = x?.attrs?.colspan ?? 1;
            const h = x?.attrs?.rowspan ?? 1;
            if (h > 1) down[c] = { left: h - 1, w: k };
            const body = x ? await blocks(x.type === 'tableHeader' ? bold(x.content) : x.content) : '';
            out += `<w:tc><w:tcPr><w:tcW w:w="${width(c, k)}" w:type="dxa"/>${k > 1 ? `<w:gridSpan w:val="${k}"/>` : ''}${h > 1 ? '<w:vMerge w:val="restart"/>' : ''}</w:tcPr>${body || '<w:p/>'}</w:tc>`;
            c += k;
          }
          out += '</w:tr>';
        }
        return out + '</w:tbl>' + (o.style ? '' : '<w:p/>');
      }
    }
    return n.content ? blocks(n.content, o) : '';
  };
  const body = await blocks(json.content);
  const [pw, ph] = paper.wide ? [...PAPER[paper.size]].reverse() : PAPER[paper.size];
  // The header and the footer are files of their own. `{page}` and `{pages}` are fields.
  const ends = ['header', 'footer'].filter((k) => paper[k]).map((k) => [k, rel(k, k + '1.xml')]);
  const end = (k) =>
    HEAD +
    `<w:${k === 'header' ? 'hdr' : 'ftr'} ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${paper[k]
      .split(/(\{pages?\})/)
      .map((t) =>
        /^\{pages?\}$/.test(t)
          ? `<w:fldSimple w:instr="${t === '{page}' ? 'PAGE' : 'NUMPAGES'}"><w:r><w:t>1</w:t></w:r></w:fldSimple>`
          : t
            ? `<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`
            : '',
      )
      .join('')}</w:p></w:${k === 'header' ? 'hdr' : 'ftr'}>`;
  if (notes.length) rel('footnotes', 'footnotes.xml');
  const lvl = (fmt, text) =>
    Array.from(
      { length: 9 },
      (_, i) =>
        `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text.replace('N', i + 1)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(i + 1) * 360}" w:hanging="360"/></w:pPr></w:lvl>`,
    ).join('');
  const forms = [...new Set(['decimal', ...nums])];
  const style = (id, name, p, r, based = 'Normal') =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based}"/><w:qFormat/><w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
  return zip([
    [
      '[Content_Types].xml',
      HEAD +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>${ends.map(([k]) => `<Override PartName="/word/${k}1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${k}+xml"/>`).join('')}${notes.length ? '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>' : ''}</Types>`,
    ],
    [
      '_rels/.rels',
      HEAD +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/></Relationships>`,
    ],
    [
      'word/document.xml',
      HEAD +
        `<w:document ${NS}><w:body>${body}<w:sectPr>${ends.map(([k, id]) => `<w:${k}Reference w:type="default" r:id="${id}"/>`).join('')}<w:pgSz w:w="${pw * 20}" w:h="${ph * 20}"${paper.wide ? ' w:orient="landscape"' : ''}/><w:pgMar ${['top', 'right', 'bottom', 'left'].map((k, i) => `w:${k}="${Math.round(paper.margins[i] * 56.7)}"`).join(' ')} w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    ],
    [
      'word/_rels/document.xml.rels',
      HEAD +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}numbering" Target="numbering.xml"/>${rels.join('')}</Relationships>`,
    ],
    [
      'word/styles.xml',
      HEAD +
        `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[1, 2, 3].map((i) => style('Heading' + i, 'heading ' + i, `<w:keepNext/><w:spacing w:before="${[360, 280, 220][i - 1]}" w:after="80"/><w:outlineLvl w:val="${i - 1}"/>`, `<w:b/><w:sz w:val="${[40, 30, 25][i - 1]}"/>`)).join('')}${style('Quote', 'Quote', '<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="AAAAAA"/></w:pBdr><w:ind w:left="300"/>', '')}${style('Code', 'Code', '<w:shd w:val="clear" w:color="auto" w:fill="F3F3F3"/><w:spacing w:after="0"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/>')}<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Code Char"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/></w:rPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>${style('FootnoteText', 'footnote text', '<w:spacing w:after="0"/>', '<w:sz w:val="18"/>')}<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="AAAAAA"/>`).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`,
    ],
    [
      'word/numbering.xml',
      HEAD +
        `<w:numbering ${NS}><w:abstractNum w:abstractNumId="0">${lvl('bullet', '•')}</w:abstractNum>${forms.map((f, i) => `<w:abstractNum w:abstractNumId="${i + 1}">${lvl(f, '%N.')}</w:abstractNum>`).join('')}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${nums.map((f, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="${forms.indexOf(f) + 1}"/>${Array.from({ length: 9 }, (_, l) => `<w:lvlOverride w:ilvl="${l}"><w:startOverride w:val="1"/></w:lvlOverride>`).join('')}</w:num>`).join('')}</w:numbering>`,
    ],
    ...ends.map(([k]) => [`word/${k}1.xml`, end(k)]),
    ...(notes.length
      ? [
          [
            'word/footnotes.xml',
            HEAD +
              `<w:footnotes ${NS}><w:footnote w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="1"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${notes.map((t, i) => `<w:footnote w:id="${i + 2}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> ${esc(t)}</w:t></w:r></w:p></w:footnote>`).join('')}</w:footnotes>`,
          ],
        ]
      : []),
    ...media,
  ]);
}
const FORMS = {
  '01': 'decimalZero',
  a: 'lowerLetter',
  A: 'upperLetter',
  i: 'lowerRoman',
  I: 'upperRoman',
  word: 'cardinalText',
  symbol: 'chicago',
};
const face = (css) => {
  const f = css.split(',')[0].replace(/['"]/g, '').trim();
  return esc(/^(ui-|system)/.test(f) ? 'Arial' : f);
};
const bold = (list) =>
  (list ?? []).map((n) =>
    n.type === 'text'
      ? { ...n, marks: [...(n.marks ?? []).filter((m) => m.type !== 'bold'), { type: 'bold' }] }
      : n.content
        ? { ...n, content: bold(n.content) }
        : n,
  );
/** The size of a PNG, GIF or JPEG, from its first bytes. */
const sizeOf = (b) => {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && v.getUint32(0) === 0x89504e47) return { width: v.getUint32(16), height: v.getUint32(20) };
  if (b.length > 10 && v.getUint32(0) === 0x47494638)
    return { width: v.getUint16(6, true), height: v.getUint16(8, true) };
  for (let i = 2; i + 9 < b.length && b[0] === 0xff && b[1] === 0xd8 && b[i] === 0xff;) {
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1]))
      return { width: v.getUint16(i + 7), height: v.getUint16(i + 5) };
    i += 2 + v.getUint16(i + 2);
  }
  return null;
};
/** Reads `data:` pictures and anything `fetch` can reach. */
export async function dataPicture(src) {
  const r = await fetch(src);
  const b = await r.blob();
  const bytes = new Uint8Array(await b.arrayBuffer());
  const size = ['image/png', 'image/jpeg', 'image/gif'].includes(b.type) && sizeOf(bytes);
  if (size) return { bytes, type: b.type, ...size };
  const m = await createImageBitmap(b);
  const c = document.createElement('canvas');
  c.width = m.width;
  c.height = m.height;
  c.getContext('2d').drawImage(m, 0, 0);
  const p = await new Promise((f) => c.toBlob(f, 'image/png'));
  return { bytes: new Uint8Array(await p.arrayBuffer()), type: 'image/png', width: m.width, height: m.height };
}

// ── in ────────────────────────────────────────────────────────────────────────────────────

/** Reads the text, headings, lists, tables, links, pictures, footnotes and marks of a .docx. Tracked changes
 *  come in as `insertion` and `deletion` marks, which `load` of `compare.js` turns into suggestions. */
export async function fromDocx(bytes) {
  if (typeof DOMParser === 'undefined') throw new Error('Reading a Word file needs a browser');
  const files = await unzip(bytes);
  const xml = async (n) => {
    const f = files.get(n);
    if (!f) return null;
    const x = new DOMParser().parseFromString(dec.decode(await f()), 'application/xml');
    if (x.getElementsByTagName('parsererror').length) throw new Error('This Word file is damaged');
    return x;
  };
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const kids = (e, n) => [...(e?.children ?? [])].filter((x) => !n || x.localName === n);
  const one = (e, ...path) => path.reduce((x, n) => kids(x, n)[0], e);
  const val = (e, k = 'val') => e?.getAttributeNS(W, k) ?? e?.getAttribute('w:' + k) ?? null;
  const doc = await xml('word/document.xml');
  if (!doc) throw new Error('This is not a Word file');
  const styles = new Map(
    kids((await xml('word/styles.xml'))?.documentElement, 'style').map((s) => [
      val(s, 'styleId'),
      {
        name: (val(one(s, 'name')) ?? '').toLowerCase(),
        based: val(one(s, 'basedOn')),
        p: one(s, 'pPr'),
        r: one(s, 'rPr'),
      },
    ]),
  );
  const rels = new Map(
    [...((await xml('word/_rels/document.xml.rels'))?.documentElement.children ?? [])].map((r) => [
      r.getAttribute('Id'),
      r.getAttribute('Target'),
    ]),
  );
  const numx = (await xml('word/numbering.xml'))?.documentElement;
  const abs = new Map(
    kids(numx, 'abstractNum').map((a) => [val(a, 'abstractNumId'), kids(a, 'lvl').map((l) => val(one(l, 'numFmt')))]),
  );
  const nums = new Map(kids(numx, 'num').map((n) => [val(n, 'numId'), abs.get(val(one(n, 'abstractNumId'))) ?? []]));
  const yes = (e) => !!e && !['0', 'false', 'none'].includes(val(e));
  const chain = function* (id) {
    for (let s = styles.get(id), i = 0; s && i < 12; s = styles.get(s.based), i++) yield s;
  };
  const pictures = new Map();
  const picture = async (id) => {
    const t = rels.get(id);
    const f = t && files.get('word/' + t.replace(/^\/?(word\/)?/, ''));
    if (!f) return null;
    if (!pictures.has(id)) {
      const b = await f();
      const type = {
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        gif: 'image/gif',
        webp: 'image/webp',
        bmp: 'image/bmp',
        svg: 'image/svg+xml',
      }[t.split('.').pop().toLowerCase()];
      let s = '';
      for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
      pictures.set(id, type ? `data:${type};base64,${btoa(s)}` : null);
    }
    return pictures.get(id);
  };
  const footnotes = new Map(
    kids((await xml('word/footnotes.xml'))?.documentElement, 'footnote').map((f) => [
      val(f, 'id'),
      [...f.getElementsByTagNameNS(W, 't')]
        .map((t) => t.textContent)
        .join('')
        .trim(),
    ]),
  );
  const runs = async (p, link, out, change) => {
    for (const x of kids(p)) {
      const n = x.localName;
      if (n === 'ins' || n === 'del') {
        const type = n === 'ins' ? 'insertion' : 'deletion';
        await runs(x, link, out, { type, attrs: { author: val(x, 'author') ?? '' } });
        continue;
      }
      if (n === 'hyperlink') {
        const id = x.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        await runs(x, rels.get(id) ?? link, out, change);
      } else if (n === 'sdt' && val(one(one(x, 'sdtPr'), 'tag')) === 'variable') {
        // It is a variable again, unless somebody typed over its name in Word.
        const value = val(one(one(x, 'sdtPr'), 'alias')) ?? '';
        const inside = [];
        await runs(one(x, 'sdtContent'), link, inside, change);
        const marks = inside[0]?.marks;
        if (inside.map((t) => t.text ?? '').join('') === `[${value.split('|')[0]}]`)
          out.push({ type: 'atom', attrs: { kind: 'var', value }, ...(marks ? { marks } : {}) });
        else out.push(...inside);
      } else if (n === 'smartTag' || n === 'sdt' || n === 'sdtContent' || n === 'fldSimple')
        await runs(x, link, out, change);
      else if (n === 'oMath' || n === 'oMathPara') {
        const t = x.textContent;
        if (t) out.push({ type: 'text', text: t });
      } else if (n === 'r') {
        const pr = one(x, 'rPr');
        const get = (k) => {
          const e = one(pr, k);
          if (e) return e;
          for (const s of chain(val(one(pr, 'rStyle')))) {
            const y = one(s.r, k);
            if (y) return y;
          }
        };
        const marks = [];
        if (change) marks.push(change);
        if (link) marks.push({ type: 'link', attrs: { href: link } });
        const color = val(get('color'));
        const st = {};
        if (color && /^[0-9a-f]{6}$/i.test(color) && color !== '000000' && !link) st.color = '#' + color.toLowerCase();
        const sz = +val(one(pr, 'sz'));
        if (sz && (sz >= 26 || sz <= 18)) st.fontSize = +(sz / 22).toFixed(2) + 'em';
        const ff = one(pr, 'rFonts');
        if (ff && val(ff, 'ascii')) st.fontFamily = val(ff, 'ascii');
        if (Object.keys(st).length) marks.push({ type: 'textStyle', attrs: st });
        if (yes(get('b'))) marks.push({ type: 'bold' });
        if (yes(get('i'))) marks.push({ type: 'italic' });
        if (yes(get('u')) && !link) marks.push({ type: 'underline' });
        if (yes(get('strike'))) marks.push({ type: 'strike' });
        if (/code/.test(styles.get(val(one(pr, 'rStyle')))?.name ?? '')) marks.push({ type: 'code' });
        if (yes(get('highlight'))) marks.push({ type: 'highlight' });
        const va = val(get('vertAlign'));
        if (va === 'superscript' || va === 'subscript') marks.push({ type: va });
        const say = (t) => {
          const l = out[out.length - 1];
          if (l?.type === 'text' && JSON.stringify(l.marks ?? []) === JSON.stringify(marks)) l.text += t;
          else out.push({ type: 'text', text: t, ...(marks.length ? { marks } : {}) });
        };
        for (const c of kids(x)) {
          const k = c.localName;
          if (k === 'footnoteReference') {
            const t = footnotes.get(val(c, 'id'));
            if (t) out.push({ type: 'atom', attrs: { kind: 'note', value: t } });
          } else if (k === 't' || k === 'delText') {
            if (c.textContent) say(c.textContent);
          } else if (k === 'tab') say('\t');
          else if ((k === 'br' && val(c, 'type') !== 'page') || k === 'cr') out.push({ type: 'hardBreak' });
          else if (k === 'noBreakHyphen') say('\u2011');
          else if (k === 'drawing' || k === 'pict') {
            const b = c.getElementsByTagNameNS('*', 'blip')[0] ?? c.getElementsByTagNameNS('*', 'imagedata')[0];
            const id =
              b &&
              [...b.attributes].find((a) => a.localName === 'embed' || (a.localName === 'id' && a.prefix === 'r'))
                ?.value;
            const src = id && (await picture(id));
            if (src) out.push({ type: 'image', attrs: { src } });
          }
        }
      }
    }
    return out;
  };
  const body = async (root) => {
    const out = [];
    let lists = [];
    const flat = function* (e) {
      for (const x of kids(e)) {
        if (x.localName === 'sdt') yield* flat(one(x, 'sdtContent'));
        else if (x.localName === 'ins') yield* flat(x);
        else yield x;
      }
    };
    for (const x of flat(root)) {
      if (x.localName === 'tbl') {
        lists = [];
        out.push(await tableOf(x));
        continue;
      }
      if (x.localName !== 'p') continue;
      const pr = one(x, 'pPr');
      const sid = val(one(pr, 'pStyle'));
      const names = [...chain(sid)].map((s) => s.name);
      const get = (k) => {
        const e = one(pr, k);
        if (e) return e;
        for (const s of chain(sid)) {
          const y = one(s.p, k);
          if (y) return y;
        }
      };
      const all = await runs(x, '', []);
      const content = all.filter((n) => n.type !== 'image');
      const jc = { center: 'center', right: 'right', end: 'right', both: 'justify' }[val(get('jc'))];
      const attrs = jc ? { textAlign: jc } : {};
      const para = { type: 'paragraph', ...(jc ? { attrs } : {}), ...(content.length ? { content } : {}) };
      const h = names.map((n) => (n === 'title' ? 1 : +(/^heading (\d)/.exec(n)?.[1] ?? 0))).find(Boolean);
      const np = get('numPr');
      const id = val(one(np, 'numId'));
      const level = Math.min(8, Math.max(0, parseInt(val(one(np, 'ilvl')), 10) || 0));
      const box = content[0]?.type === 'text' && /^([☐☑☒])\s?/.exec(content[0].text);
      if (h) {
        lists = [];
        out.push({ type: 'heading', attrs: { ...attrs, level: Math.min(3, h) }, content });
      } else if (box) {
        lists = [];
        content[0].text = content[0].text.slice(box[0].length);
        if (!content[0].text) content.shift();
        const item = { type: 'taskItem', attrs: { checked: box[1] !== '☐' }, content: [para] };
        const l = out[out.length - 1];
        if (l?.type === 'taskList') l.content.push(item);
        else out.push({ type: 'taskList', content: [item] });
      } else if (id && id !== '0' && nums.has(id)) {
        const type = ['bullet', 'none', null, undefined].includes(nums.get(id)[level]) ? 'bulletList' : 'orderedList';
        while (lists.length > level + 1) lists.pop();
        if (lists.length === level + 1 && (lists[level].type !== type || (level === 0 && lists[level].id !== id)))
          lists.pop();
        while (lists.length < level + 1) {
          const l = { type, content: [] };
          const form = type === 'orderedList' && Object.keys(FORMS).find((k) => FORMS[k] === nums.get(id)[level]);
          if (form) l.attrs = { type: form };
          Object.defineProperty(l, 'id', { value: id });
          const up = lists[lists.length - 1];
          if (up) {
            if (!up.content.length) up.content.push({ type: 'listItem', content: [{ type: 'paragraph' }] });
            up.content[up.content.length - 1].content.push(l);
          } else out.push(l);
          lists.push(l);
        }
        lists[level].content.push({ type: 'listItem', content: [para] });
      } else {
        lists = [];
        const quote = names.some((n) => /quote/.test(n));
        const code = names.some((n) => /^(code|html preformatted|source code)/.test(n));
        const l = out[out.length - 1];
        if (code) {
          const t = content.map((n) => n.text ?? '\n').join('');
          if (l?.type === 'codeBlock') l.content = [{ type: 'text', text: (l.content?.[0]?.text ?? '') + '\n' + t }];
          else
            out.push({
              type: 'codeBlock',
              attrs: { language: null },
              ...(t ? { content: [{ type: 'text', text: t }] } : {}),
            });
        } else if (quote) {
          if (l?.type === 'blockquote') l.content.push(para);
          else out.push({ type: 'blockquote', content: [para] });
        } else if (!content.length && one(one(pr, 'pBdr'), 'bottom')) out.push({ type: 'horizontalRule' });
        else if (content.length || !all.length) out.push(para);
      }
      for (const n of all) if (n.type === 'image') out.push(n);
    }
    return out;
  };
  const tableOf = async (t) => {
    let w = kids(one(t, 'tblGrid'), 'gridCol').map((g) => Math.round(+(val(g, 'w') ?? 0) / 15));
    // Equal columns across the whole line are how a table starts here, so they need no widths.
    if (w.every((x) => Math.abs(x - w[0]) < 2) && Math.abs(w.reduce((a, b) => a + b, 0) - 624) < 8) w = [];
    const rows = [];
    const open = [];
    for (const r of kids(t, 'tr')) {
      const row = { type: 'tableRow', content: [] };
      let col = 0;
      for (const c of kids(r, 'tc')) {
        const pr = one(c, 'tcPr');
        const span = +(val(one(pr, 'gridSpan')) ?? 1);
        const vm = one(pr, 'vMerge');
        if (vm && val(vm) !== 'restart' && open[col]) open[col].attrs.rowspan++;
        else {
          const cell = {
            type: rows.length ? 'tableCell' : 'tableHeader',
            attrs: {
              colspan: span,
              rowspan: 1,
              ...(w.length && w.every(Boolean) ? { colwidth: w.slice(col, col + span) } : {}),
            },
            content: await body(c),
          };
          // The first row is a header, which is bold without a mark.
          const words = rows.length ? [] : cell.content.flatMap((b) => b.content ?? []);
          if (words.every((x) => x.marks?.some((m) => m.type === 'bold')))
            for (const x of words) {
              x.marks = x.marks.filter((m) => m.type !== 'bold');
              if (!x.marks.length) delete x.marks;
            }
          open[col] = vm ? cell : null;
          row.content.push(cell);
        }
        col += span;
      }
      rows.push(row);
    }
    return { type: 'table', content: rows };
  };
  const content = await body(one(doc.documentElement, 'body'));
  // An empty paragraph after a table is Word's own.
  for (let i = content.length - 1; i > 0; i--)
    if (content[i].type === 'paragraph' && !content[i].content && content[i - 1].type === 'table') content.splice(i, 1);
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

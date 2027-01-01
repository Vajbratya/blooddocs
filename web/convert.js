/** Documents as OpenDocument and EPUB files. Both are built from Tiptap JSON and need no page, so they
 *  work on a server too. */
import { dataPicture, PAPER, says, setup, zip } from './docx.js';
import { COUNTS } from './blooddocs.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const marksOf = (n) => Object.fromEntries((n.marks ?? []).map((m) => [m.type, m.attrs ?? {}]));
const plain = (n) =>
  n.type === 'text' ? n.text : n.type === 'hardBreak' ? ' ' : (n.content ?? []).map(plain).join('');
/** The first heading, or the first words. */
export const titleOf = (json) => {
  const find = (n) => (n.type === 'heading' && plain(n).trim() ? n : (n.content ?? []).map(find).find(Boolean));
  return (plain(find(json) ?? json).trim() || 'Untitled').slice(0, 120);
};
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

// ── OpenDocument ──────────────────────────────────────────────────────────────────────────

/** An .odt file. The options are those of `toDocx`. */
export async function toOdt(json, { picture = dataPicture, page, vars } = {}) {
  const paper = setup(page);
  const styles = new Map();
  const auto = (family, props) => {
    const key = family + props;
    if (!styles.has(key)) styles.set(key, [`${family[0].toUpperCase()}${styles.size + 1}`, family, props]);
    return styles.get(key)[0];
  };
  const media = [];
  const lists = [];
  let notes = 0;
  const spaces = (t) =>
    esc(t)
      .replace(/ {2,}/g, (s) => ` <text:s text:c="${s.length - 1}"/>`)
      .replace(/\t/g, '<text:tab/>')
      .replace(/\n/g, '<text:line-break/>');
  const run = (n) => {
    if (n.type === 'hardBreak') return '<text:line-break/>';
    if (n.type === 'atom' && n.attrs?.kind === 'note') {
      const k = ++notes;
      return `<text:note text:id="ftn${k}" text:note-class="footnote"><text:note-citation>${k}</text:note-citation><text:note-body><text:p text:style-name="Footnote">${spaces(n.attrs.value ?? '')}</text:p></text:note-body></text:note>`;
    }
    const m = marksOf(n);
    if (m.deletion) return '';
    const st = m.textStyle ?? {};
    const p = [
      m.bold ? 'fo:font-weight="bold"' : '',
      m.italic || n.type === 'inlineMath' ? 'fo:font-style="italic"' : '',
      m.underline ? 'style:text-underline-style="solid" style:text-underline-width="auto"' : '',
      m.strike ? 'style:text-line-through-style="solid"' : '',
      m.code ? 'style:font-name="Courier New" fo:font-family="Courier New"' : '',
      m.highlight ? 'fo:background-color="#ffe066"' : '',
      m.superscript ? 'style:text-position="super 58%"' : m.subscript ? 'style:text-position="sub 58%"' : '',
      /^#[0-9a-f]{6}$/i.test(st.color ?? '') ? `fo:color="${st.color}"` : '',
      parseFloat(st.fontSize) ? `fo:font-size="${Math.round(parseFloat(st.fontSize) * 100)}%"` : '',
      st.fontFamily ? `fo:font-family="${esc(st.fontFamily.split(',')[0].replace(/['"]/g, ''))}"` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const t = spaces(n.type === 'text' ? n.text : says(n, vars));
    const s = p ? `<text:span text:style-name="${auto('text', `<style:text-properties ${p}/>`)}">${t}</text:span>` : t;
    return m.link ? `<text:a xlink:type="simple" xlink:href="${esc(m.link.href)}">${s}</text:a>` : s;
  };
  const inline = (n) => (n?.content ?? []).map(run).join('');
  const lined = (base, align, extra = '') =>
    align || extra
      ? auto(
          'paragraph',
          `<style:paragraph-properties${align ? ` fo:text-align="${align === 'right' ? 'end' : align}"` : ''}${extra}/>|${base}`,
        )
      : base;
  const p = (body, base = 'Text_20_body', align, extra) =>
    `<text:p text:style-name="${lined(base, align, extra)}">${body}</text:p>`;
  const image = async (src) => {
    const x = await picture(src).catch(() => null);
    if (!x || !EXT[x.type]) return p('[Image]');
    const name = `Pictures/${media.length + 1}.${EXT[x.type]}`;
    media.push([name, x.bytes, x.type]);
    const s = Math.min(1, 600 / x.width) / 96;
    return p(
      `<draw:frame draw:name="Image ${media.length}" text:anchor-type="as-char" svg:width="${(x.width * s).toFixed(3)}in" svg:height="${(x.height * s).toFixed(3)}in"><draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`,
    );
  };
  const all = async (l, o = {}) => {
    let out = '';
    for (const n of l ?? []) out += await block(n, o);
    return out;
  };
  const block = async (n, o) => {
    const align = n.attrs?.textAlign;
    switch (n.type) {
      case 'paragraph':
        return p(inline(n), o.base, align, o.extra);
      case 'heading': {
        const l = n.attrs?.level ?? 1;
        return `<text:h text:style-name="${lined('Heading_20_' + l, align)}" text:outline-level="${l}">${inline(n)}</text:h>`;
      }
      case 'blockquote':
        return all(n.content, { ...o, base: 'Quotations' });
      case 'codeBlock':
        return p(spaces((n.content ?? []).map((x) => x.text).join('')), 'Preformatted_20_Text');
      case 'horizontalRule':
        return p('', 'Horizontal_20_Line');
      case 'image':
        return image(n.attrs?.src ?? '');
      case 'blockMath':
        return p(esc(n.attrs?.latex), undefined, 'center');
      case 'embed':
        return n.attrs?.tex ? p(esc(n.attrs.tex), undefined, 'center') : '';
      case 'details': {
        const [a, b] = n.content ?? [];
        return p('▾ ' + inline(a), o.base) + (await all(b?.content, { ...o, extra: ' fo:margin-left="0.25in"' }));
      }
      case 'bulletList':
      case 'orderedList': {
        const kind = n.type === 'bulletList' ? 'bullet' : (n.attrs?.type ?? '1');
        const name = 'L_' + kind;
        if (!lists.includes(kind)) lists.push(kind);
        let out = `<text:list text:style-name="${name}">`;
        for (const li of n.content ?? []) out += `<text:list-item>${await all(li.content, o)}</text:list-item>`;
        return out + '</text:list>';
      }
      case 'taskList': {
        let out = '';
        for (const li of n.content ?? []) {
          const [first, ...rest] = li.content ?? [];
          out += p((li.attrs?.checked ? '☑ ' : '☐ ') + inline(first), o.base, null, ' fo:margin-left="0.2in"');
          out += await all(rest, { ...o, extra: ' fo:margin-left="0.45in"' });
        }
        return out;
      }
      case 'table': {
        const rows = n.content ?? [];
        const cols = Math.max(
          1,
          ...rows.map((r) => (r.content ?? []).reduce((a, c) => a + (c.attrs?.colspan ?? 1), 0)),
        );
        const down = [];
        let out = `<table:table table:name="Table"><table:table-column table:number-columns-repeated="${cols}"/>`;
        for (const r of rows) {
          out += '<table:table-row>';
          const cells = [...(r.content ?? [])];
          for (let c = 0; c < cols;) {
            if (down[c] > 0) {
              down[c++]--;
              out += '<table:covered-table-cell/>';
              continue;
            }
            const x = cells.shift();
            const w = x?.attrs?.colspan ?? 1;
            const h = x?.attrs?.rowspan ?? 1;
            for (let k = 0; k < w; k++) if (h > 1) down[c + k] = h - 1;
            out += `<table:table-cell table:style-name="Cell" office:value-type="string"${w > 1 ? ` table:number-columns-spanned="${w}"` : ''}${h > 1 ? ` table:number-rows-spanned="${h}"` : ''}>${(await all(x?.content, { base: x?.type === 'tableHeader' ? 'Table_20_Heading' : 'Table_20_Contents' })) || '<text:p/>'}</table:table-cell>${'<table:covered-table-cell/>'.repeat(w - 1)}`;
            c += w;
          }
          out += '</table:table-row>';
        }
        return out + '</table:table>' + p('');
      }
    }
    return n.content ? all(n.content, o) : '';
  };
  const body = await all(json.content);
  const NS =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.3"';
  const level = (kind) =>
    Array.from({ length: 9 }, (_, i) => {
      const at = `<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:margin-left="${((i + 1) * 0.25).toFixed(2)}in" fo:text-indent="-0.25in"/></style:list-level-properties>`;
      return kind === 'bullet'
        ? `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char="•">${at}</text:list-level-style-bullet>`
        : `<text:list-level-style-number text:level="${i + 1}" style:num-suffix="." style:num-format="${/^[aAiI1]$/.test(kind) ? kind : '1'}">${at}</text:list-level-style-number>`;
    }).join('');
  const para = (name, parent, pp, tp = '') =>
    `<style:style style:name="${name}" style:display-name="${name.replace(/_20_/g, ' ')}" style:family="paragraph"${parent ? ` style:parent-style-name="${parent}"` : ''}><style:paragraph-properties ${pp}/><style:text-properties ${tp}/></style:style>`;
  const [w, h] = paper.wide ? [...PAPER[paper.size]].reverse() : PAPER[paper.size];
  const end = (t) =>
    p(
      t
        .split(/(\{pages?\})/)
        .map((x) =>
          x === '{page}'
            ? '<text:page-number text:select-page="current">1</text:page-number>'
            : x === '{pages}'
              ? '<text:page-count>1</text:page-count>'
              : esc(x),
        )
        .join(''),
      'Header',
    );
  return zip([
    ['mimetype', 'application/vnd.oasis.opendocument.text', 'store'],
    [
      'content.xml',
      HEAD +
        `<office:document-content ${NS}><office:automatic-styles>${[...styles.values()]
          .map(([name, family, props]) => {
            const [a, parent] = props.split('|');
            return `<style:style style:name="${name}" style:family="${family}"${parent ? ` style:parent-style-name="${parent}"` : ''}>${a}</style:style>`;
          })
          .join(
            '',
          )}<style:style style:name="Cell" style:family="table-cell"><style:table-cell-properties fo:padding="0.06in" fo:border="0.5pt solid #aaaaaa"/></style:style>${lists.map((k) => `<text:list-style style:name="L_${k}">${level(k)}</text:list-style>`).join('')}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`,
    ],
    [
      'styles.xml',
      HEAD +
        `<office:document-styles ${NS}><office:styles><style:default-style style:family="paragraph"><style:text-properties fo:font-size="11pt" fo:font-family="Calibri"/></style:default-style>${para('Standard', '', 'fo:margin-bottom="0in"')}${para('Text_20_body', 'Standard', 'fo:margin-bottom="0.09in" fo:line-height="120%"')}${[1, 2, 3].map((i) => para('Heading_20_' + i, 'Standard', `fo:margin-top="${[0.25, 0.2, 0.15][i - 1]}in" fo:margin-bottom="0.06in" fo:keep-with-next="always"`, `fo:font-weight="bold" fo:font-size="${[20, 15, 12.5][i - 1]}pt"`)).join('')}${para('Quotations', 'Standard', 'fo:margin-left="0.2in" fo:padding-left="0.12in" fo:border-left="2pt solid #aaaaaa" fo:margin-bottom="0.09in"')}${para('Preformatted_20_Text', 'Standard', 'fo:background-color="#f3f3f3" fo:margin-bottom="0.09in"', 'fo:font-family="Courier New" fo:font-size="10pt"')}${para('Horizontal_20_Line', 'Standard', 'fo:border-bottom="0.5pt solid #aaaaaa" fo:margin-bottom="0.1in"')}${para('Table_20_Contents', 'Standard', 'fo:margin-bottom="0in"')}${para('Table_20_Heading', 'Table_20_Contents', 'fo:margin-bottom="0in"', 'fo:font-weight="bold"')}${para('Footnote', 'Standard', 'fo:margin-left="0.2in" fo:text-indent="-0.2in"', 'fo:font-size="9pt"')}${para('Header', 'Standard', 'fo:text-align="center"', 'fo:font-size="9pt"')}</office:styles><office:automatic-styles><style:page-layout style:name="Page"><style:page-layout-properties fo:page-width="${w}pt" fo:page-height="${h}pt" style:print-orientation="${paper.wide ? 'landscape' : 'portrait'}" ${['top', 'right', 'bottom', 'left'].map((k, i) => `fo:margin-${k}="${paper.margins[i]}mm"`).join(' ')}/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="Page">${paper.header ? `<style:header>${end(paper.header)}</style:header>` : ''}${paper.footer ? `<style:footer>${end(paper.footer)}</style:footer>` : ''}</style:master-page></office:master-styles></office:document-styles>`,
    ],
    [
      'META-INF/manifest.xml',
      HEAD +
        `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>${media.map(([n, , t]) => `<manifest:file-entry manifest:full-path="${n}" manifest:media-type="${t}"/>`).join('')}</manifest:manifest>`,
    ],
    ...media.map(([n, b]) => [n, b]),
  ]);
}

// ── EPUB ──────────────────────────────────────────────────────────────────────────────────

/** An EPUB 3 book with a chapter for each title, a table of contents, and footnotes that open in place. */
export async function toEpub(
  json,
  { picture = dataPicture, vars, title = titleOf(json), author = '', language = 'en', now = new Date() } = {},
) {
  const media = [];
  const chapters = [];
  let notes = [];
  let count = 0;
  const run = (n) => {
    if (n.type === 'hardBreak') return '<br/>';
    if (n.type === 'atom' && n.attrs?.kind === 'note') {
      notes.push([++count, n.attrs.value ?? '']);
      return `<a epub:type="noteref" role="doc-noteref" href="#n${count}" id="r${count}"><sup>${count}</sup></a>`;
    }
    if (n.type === 'atom' && n.attrs?.kind === 'ruby') {
      const [a, b] = (n.attrs.value ?? '').split('|');
      return `<ruby>${esc(a)}<rt>${esc(b)}</rt></ruby>`;
    }
    const m = marksOf(n);
    if (m.deletion) return '';
    let s = esc(n.type === 'text' ? n.text : says(n, vars)).replace(/\n/g, '<br/>');
    const st = m.textStyle ?? {};
    const css = [
      st.color ? 'color:' + st.color : '',
      st.fontSize ? 'font-size:' + st.fontSize : '',
      st.fontFamily ? 'font-family:' + st.fontFamily.replace(/"/g, "'") : '',
    ].filter(Boolean);
    if (css.length) s = `<span style="${esc(css.join(';'))}">${s}</span>`;
    if (n.type === 'inlineMath') s = `<i>${s}</i>`;
    for (const [k, t] of [
      ['code', 'code'],
      ['superscript', 'sup'],
      ['subscript', 'sub'],
      ['strike', 's'],
      ['underline', 'u'],
      ['italic', 'em'],
      ['bold', 'strong'],
      ['highlight', 'mark'],
    ])
      if (m[k]) s = `<${t}>${s}</${t}>`;
    return m.link ? `<a href="${esc(m.link.href)}">${s}</a>` : s;
  };
  const inline = (n) => (n?.content ?? []).map(run).join('');
  const all = async (l) => {
    let out = '';
    for (const n of l ?? []) out += await block(n);
    return out;
  };
  const block = async (n) => {
    const at = n.attrs?.textAlign ? ` style="text-align:${n.attrs.textAlign}"` : '';
    switch (n.type) {
      case 'paragraph':
        return `<p${at}>${inline(n) || '&#160;'}</p>`;
      case 'heading':
        return `<h${n.attrs?.level ?? 1}${at}>${inline(n)}</h${n.attrs?.level ?? 1}>`;
      case 'blockquote':
        return `<blockquote>${await all(n.content)}</blockquote>`;
      case 'codeBlock':
        return `<pre><code>${esc((n.content ?? []).map((x) => x.text).join(''))}</code></pre>`;
      case 'horizontalRule':
        return '<hr/>';
      case 'blockMath':
        return `<p style="text-align:center"><i>${esc(n.attrs?.latex)}</i></p>`;
      case 'image': {
        const x = await picture(n.attrs?.src ?? '').catch(() => null);
        if (!x || !EXT[x.type]) return '';
        media.push([`${media.length + 1}.${EXT[x.type]}`, x.bytes, x.type]);
        return `<p style="text-align:center"><img src="${media.at(-1)[0]}" alt=""/></p>`;
      }
      case 'details': {
        const [a, b] = n.content ?? [];
        return `<p><strong>${inline(a)}</strong></p><div style="margin-left:1.5em">${await all(b?.content)}</div>`;
      }
      case 'bulletList':
        return `<ul>${await all(n.content)}</ul>`;
      case 'orderedList': {
        const t = n.attrs?.type;
        if (!t || /^[aAiI1]$/.test(t)) return `<ol${t ? ` type="${t}"` : ''}>${await all(n.content)}</ol>`;
        let out = '<ul style="list-style:none">';
        let i = 0;
        for (const li of n.content ?? [])
          out += `<li><span>${esc((COUNTS[t] ?? COUNTS[1])(++i))}. </span>${await inner(li)}</li>`;
        return out + '</ul>';
      }
      case 'taskList':
        return `<ul style="list-style:none">${await all(n.content)}</ul>`;
      case 'listItem':
        return `<li>${await inner(n)}</li>`;
      case 'taskItem':
        return `<li>${n.attrs?.checked ? '☑' : '☐'} ${await inner(n)}</li>`;
      case 'table': {
        let out = '<table><tbody>';
        for (const r of n.content ?? []) {
          out += '<tr>';
          for (const c of r.content ?? []) {
            const t = c.type === 'tableHeader' ? 'th' : 'td';
            const s = ['colspan', 'rowspan'].map((k) => (c.attrs?.[k] > 1 ? ` ${k}="${c.attrs[k]}"` : '')).join('');
            out += `<${t}${s}>${await inner(c)}</${t}>`;
          }
          out += '</tr>';
        }
        return out + '</tbody></table>';
      }
    }
    return n.content ? all(n.content) : '';
  };
  /** What an item or a cell holds, without a paragraph around a single line. */
  const inner = async (n) =>
    n.content?.[0]?.type === 'paragraph' ? inline(n.content[0]) + (await all(n.content.slice(1))) : all(n.content);
  const page = (name, body, type = '') =>
    HEAD +
    `<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(language)}" xml:lang="${esc(language)}"><head><meta charset="utf-8"/><title>${esc(name)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${type ? `<nav epub:type="${type}" id="toc">${body}</nav>` : body}</body></html>`;
  // Every title starts a chapter. Without titles, every heading does.
  const top =
    (json.content ?? []).filter((n) => n.type === 'heading' && (n.attrs?.level ?? 1) === 1).length > 1 ? 1 : 2;
  let parts = [[title, []]];
  for (const n of json.content ?? []) {
    if (n.type === 'heading' && (n.attrs?.level ?? 1) <= top && parts.at(-1)[1].length) parts.push([plain(n), []]);
    else if (n.type === 'heading' && !parts.at(-1)[1].length) parts.at(-1)[0] = plain(n) || title;
    parts.at(-1)[1].push(n);
  }
  for (const [name, list] of parts) {
    notes = [];
    const html = await all(list);
    const foot = notes.length
      ? `<hr/>${notes.map(([k, t]) => `<aside epub:type="footnote" role="doc-footnote" id="n${k}"><p><a href="#r${k}">${k}</a>. ${esc(t)}</p></aside>`).join('')}`
      : '';
    chapters.push([`c${chapters.length + 1}.xhtml`, name || title, page(name || title, html + foot)]);
  }
  let h = 0;
  for (const c of JSON.stringify(json)) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  return zip([
    ['mimetype', 'application/epub+zip', 'store'],
    [
      'META-INF/container.xml',
      HEAD +
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    ],
    [
      'OEBPS/book.opf',
      HEAD +
        `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:blooddocs:${h.toString(16)}</dc:identifier><dc:title>${esc(title)}</dc:title><dc:language>${esc(language)}</dc:language>${author ? `<dc:creator>${esc(author)}</dc:creator>` : ''}<meta property="dcterms:modified">${now.toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${chapters.map(([n], i) => `<item id="c${i + 1}" href="${n}" media-type="application/xhtml+xml"/>`).join('')}${media.map(([n, , t], i) => `<item id="m${i + 1}" href="${n}" media-type="${t}"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('')}</spine></package>`,
    ],
    [
      'OEBPS/nav.xhtml',
      page(
        title,
        `<h1>${esc(title)}</h1><ol>${chapters.map(([n, t]) => `<li><a href="${n}">${esc(t)}</a></li>`).join('')}</ol>`,
        'toc',
      ),
    ],
    [
      'OEBPS/style.css',
      'body{line-height:1.5}h1,h2,h3{line-height:1.2;page-break-after:avoid}blockquote{margin:1em 0;padding-left:1em;border-left:3px solid #bbb}pre{white-space:pre-wrap;background:#f3f3f3;padding:.6em}table{border-collapse:collapse;width:100%}th,td{border:1px solid #aaa;padding:.3em .5em;text-align:left;vertical-align:top}img{max-width:100%}aside{font-size:.85em}',
    ],
    ...chapters.map(([n, , x]) => ['OEBPS/' + n, x]),
    ...media.map(([n, b]) => ['OEBPS/' + n, b]),
  ]);
}

import PDFDocument from 'pdfkit';
import { Response } from 'express';
import { marked, type Token, type Tokens } from 'marked';

const BRAND = '#0f5c4c';
const INK = '#1a1a1a';
const MUTED = '#5c6675';
const LINE = '#d0d5dd';

marked.setOptions({ gfm: true, breaks: true });

type RichSpan = { text: string; bold?: boolean; italic?: boolean; code?: boolean };

function normalizeMarkdown(raw: string): string {
  let s = (raw || '').replace(/^\uFEFF/, '').trim();
  const fenced = /^```(?:markdown|md|text)?\s*\n([\s\S]*?)\n```$/i.exec(s);
  if (fenced) s = fenced[1].trim();
  return s;
}

function flattenInlines(tokens: Token[] | undefined): RichSpan[] {
  if (!tokens?.length) return [];
  const out: RichSpan[] = [];

  const push = (text: string, style: Omit<RichSpan, 'text'> = {}) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (
      last &&
      !!last.bold === !!style.bold &&
      !!last.italic === !!style.italic &&
      !!last.code === !!style.code
    ) {
      last.text += text;
    } else {
      out.push({ text, ...style });
    }
  };

  const walk = (list: Token[], style: Omit<RichSpan, 'text'> = {}) => {
    for (const t of list) {
      switch (t.type) {
        case 'text': {
          const tx = t as Tokens.Text;
          if (tx.tokens?.length) walk(tx.tokens, style);
          else push(tx.text || '', style);
          break;
        }
        case 'escape':
          push((t as Tokens.Escape).text || '', style);
          break;
        case 'strong':
          walk((t as Tokens.Strong).tokens || [], { ...style, bold: true });
          break;
        case 'em':
          walk((t as Tokens.Em).tokens || [], { ...style, italic: true });
          break;
        case 'codespan':
          push((t as Tokens.Codespan).text || '', { ...style, code: true });
          break;
        case 'link': {
          const link = t as Tokens.Link;
          if (link.tokens?.length) walk(link.tokens, style);
          else push(link.text || link.href || '', style);
          break;
        }
        case 'image':
          push((t as Tokens.Image).text || '', style);
          break;
        case 'br':
          push('\n', style);
          break;
        case 'del':
          walk((t as Tokens.Del).tokens || [], style);
          break;
        case 'html':
          break;
        default:
          if ('text' in t && typeof (t as { text?: string }).text === 'string') {
            push((t as { text: string }).text, style);
          }
          break;
      }
    }
  };

  walk(tokens);
  return out;
}

function spansToPlain(spans: RichSpan[]): string {
  return spans.map((s) => s.text).join('');
}

function applyFont(doc: PDFKit.PDFDocument, span: RichSpan) {
  if (span.code) {
    doc.font('Courier').fontSize(9.5);
  } else if (span.bold && span.italic) {
    doc.font('Helvetica-BoldOblique');
  } else if (span.bold) {
    doc.font('Helvetica-Bold');
  } else if (span.italic) {
    doc.font('Helvetica-Oblique');
  } else {
    doc.font('Helvetica');
  }
}

function writeRichParagraph(
  doc: PDFKit.PDFDocument,
  spans: RichSpan[],
  opts: {
    width: number;
    x?: number;
    fontSize?: number;
    color?: string;
    align?: 'left' | 'center' | 'justify';
    lineGap?: number;
  }
) {
  const fontSize = opts.fontSize ?? 10.5;
  const color = opts.color ?? INK;
  const x = opts.x ?? doc.page.margins.left;
  const usable = spans.length ? spans : [{ text: '' }];

  doc.fillColor(color).fontSize(fontSize);
  if (opts.x != null) doc.x = x;

  usable.forEach((span, i) => {
    applyFont(doc, span);
    doc.fontSize(span.code ? Math.max(9, fontSize - 1) : fontSize);
    doc.fillColor(color);
    const continued = i < usable.length - 1;
    doc.text(span.text, {
      width: opts.width,
      align: opts.align || 'left',
      lineGap: opts.lineGap ?? 2,
      continued,
      ...(i === 0 && opts.x != null ? { x: opts.x } : {}),
    });
  });
}

function ensureSpace(doc: PDFKit.PDFDocument, need = 56) {
  if (doc.y > doc.page.height - doc.page.margins.bottom - need) {
    doc.addPage();
  }
}

function renderList(
  doc: PDFKit.PDFDocument,
  items: Tokens.ListItem[],
  ordered: boolean,
  pageWidth: number,
  depth = 0
) {
  const indent = 10 + depth * 16;
  items.forEach((item, idx) => {
    ensureSpace(doc, 40);
    const marker = ordered ? `${idx + 1}.` : '•';
    const startX = doc.page.margins.left + indent;
    const markerWidth = ordered ? 18 : 12;
    const y = doc.y;

    doc
      .fillColor(INK)
      .font('Helvetica')
      .fontSize(10.5)
      .text(marker, startX, y, { width: markerWidth, lineBreak: false });

    const contentWidth = pageWidth - indent - markerWidth - 4;
    const textX = startX + markerWidth + 4;
    doc.x = textX;
    doc.y = y;

    const inlineTokens = item.tokens?.filter((t) => t.type === 'paragraph' || t.type === 'text') || [];
    if (inlineTokens.length) {
      for (const t of inlineTokens) {
        if (t.type === 'paragraph') {
          writeRichParagraph(doc, flattenInlines((t as Tokens.Paragraph).tokens), {
            width: contentWidth,
            x: textX,
            fontSize: 10.5,
          });
          doc.moveDown(0.15);
        } else if (t.type === 'text') {
          writeRichParagraph(doc, flattenInlines([t]), {
            width: contentWidth,
            x: textX,
            fontSize: 10.5,
          });
        }
      }
    } else {
      writeRichParagraph(doc, [{ text: item.text || '' }], {
        width: contentWidth,
        x: textX,
        fontSize: 10.5,
      });
    }

    const nested = item.tokens?.filter((t) => t.type === 'list') || [];
    for (const nest of nested) {
      const nestList = nest as Tokens.List;
      renderList(doc, nestList.items || [], Boolean(nestList.ordered), pageWidth, depth + 1);
    }

    doc.x = doc.page.margins.left;
    doc.moveDown(0.2);
  });
}

function renderTable(doc: PDFKit.PDFDocument, table: Tokens.Table, pageWidth: number) {
  ensureSpace(doc, 60);
  const rows: Tokens.TableCell[][] = [];
  if (table.header?.length) rows.push(table.header);
  for (const row of table.rows || []) rows.push(row);
  if (!rows.length) return;

  const cols = Math.max(...rows.map((r) => r.length), 1);
  const colW = pageWidth / cols;

  rows.forEach((row, rIdx) => {
    ensureSpace(doc, 28);
    const y = doc.y;
    let maxH = 16;
    const cellTexts = row.map((cell) => spansToPlain(flattenInlines(cell.tokens)).trim() || cell.text || '');

    cellTexts.forEach((text, cIdx) => {
      const isHeader = rIdx === 0 && Boolean(table.header?.length);
      doc.font(isHeader ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
      const h = doc.heightOfString(text, { width: colW - 8 });
      maxH = Math.max(maxH, h + 8);
      void cIdx;
    });

    doc
      .rect(doc.page.margins.left, y, pageWidth, maxH)
      .fillAndStroke(rIdx === 0 ? '#e8f3ef' : '#ffffff', LINE);

    cellTexts.forEach((text, cIdx) => {
      const isHeader = rIdx === 0 && Boolean(table.header?.length);
      doc
        .fillColor(INK)
        .font(isHeader ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(9)
        .text(text, doc.page.margins.left + cIdx * colW + 4, y + 4, {
          width: colW - 8,
          height: maxH - 6,
          ellipsis: true,
        });
    });

    doc.y = y + maxH;
  });
  doc.moveDown(0.45);
}

function renderTokens(doc: PDFKit.PDFDocument, tokens: Token[], pageWidth: number) {
  for (const token of tokens) {
    ensureSpace(doc, 48);

    switch (token.type) {
      case 'space':
        doc.moveDown(0.25);
        break;

      case 'hr':
        doc.moveDown(0.25);
        doc
          .strokeColor(LINE)
          .lineWidth(0.8)
          .moveTo(doc.page.margins.left, doc.y)
          .lineTo(doc.page.margins.left + pageWidth, doc.y)
          .stroke();
        doc.moveDown(0.55);
        break;

      case 'heading': {
        const h = token as Tokens.Heading;
        const spans = flattenInlines(h.tokens);
        const size = h.depth <= 1 ? 14 : h.depth === 2 ? 12.5 : 11.5;
        const color = h.depth === 2 ? BRAND : INK;
        doc.moveDown(h.depth <= 2 ? 0.35 : 0.2);
        // Force bold for headings even if markdown didn't use **
        const headingSpans = (spans.length ? spans : [{ text: h.text || '' }]).map((s) => ({
          ...s,
          bold: true,
        }));
        writeRichParagraph(doc, headingSpans, {
          width: pageWidth,
          fontSize: size,
          color,
          lineGap: 1,
        });
        doc.moveDown(0.25);
        break;
      }

      case 'paragraph': {
        const p = token as Tokens.Paragraph;
        const spans = flattenInlines(p.tokens);
        // Treat a short all-bold paragraph as a section title
        const plain = spansToPlain(spans).trim();
        const allBold = spans.length > 0 && spans.every((s) => s.bold || !s.text.trim());
        if (allBold && plain.length > 0 && plain.length < 80 && !plain.includes('\n')) {
          doc.moveDown(0.3);
          writeRichParagraph(doc, spans, {
            width: pageWidth,
            fontSize: 12,
            color: BRAND,
            lineGap: 1,
          });
          doc.moveDown(0.2);
        } else {
          writeRichParagraph(doc, spans, { width: pageWidth, fontSize: 10.5 });
          doc.moveDown(0.35);
        }
        break;
      }

      case 'blockquote': {
        const bq = token as Tokens.Blockquote;
        const startY = doc.y;
        const innerX = doc.page.margins.left + 12;
        const innerW = pageWidth - 12;
        doc.x = innerX;
        for (const inner of bq.tokens || []) {
          if (inner.type === 'paragraph') {
            writeRichParagraph(doc, flattenInlines((inner as Tokens.Paragraph).tokens), {
              width: innerW,
              x: innerX,
              fontSize: 10.5,
              color: MUTED,
            });
            doc.moveDown(0.2);
          } else if (inner.type === 'heading') {
            writeRichParagraph(doc, flattenInlines((inner as Tokens.Heading).tokens), {
              width: innerW,
              x: innerX,
              fontSize: 11,
              color: MUTED,
            });
            doc.moveDown(0.2);
          }
        }
        const endY = doc.y;
        doc
          .save()
          .rect(doc.page.margins.left, startY - 2, 3, Math.max(12, endY - startY + 4))
          .fill(BRAND)
          .restore();
        doc.x = doc.page.margins.left;
        doc.moveDown(0.35);
        break;
      }

      case 'list': {
        const list = token as Tokens.List;
        renderList(doc, list.items || [], Boolean(list.ordered), pageWidth, 0);
        doc.moveDown(0.2);
        break;
      }

      case 'code': {
        const code = token as Tokens.Code;
        ensureSpace(doc, 50);
        const text = code.text || '';
        const h = doc.heightOfString(text, { width: pageWidth - 16 }) + 12;
        doc.rect(doc.page.margins.left, doc.y, pageWidth, h).fill('#f2f4f7');
        doc
          .fillColor(INK)
          .font('Courier')
          .fontSize(9)
          .text(text, doc.page.margins.left + 8, doc.y + 6, { width: pageWidth - 16 });
        doc.moveDown(0.5);
        break;
      }

      case 'table':
        renderTable(doc, token as Tokens.Table, pageWidth);
        break;

      case 'html':
        break;

      default:
        if ('text' in token && typeof (token as { text?: string }).text === 'string') {
          writeRichParagraph(doc, [{ text: (token as { text: string }).text }], {
            width: pageWidth,
            fontSize: 10.5,
          });
          doc.moveDown(0.3);
        }
        break;
    }
  }
}

export function streamAiResultPdf(
  res: Response,
  opts: { title: string; content: string; filename?: string }
) {
  const title = (opts.title || 'AI Result').trim() || 'AI Result';
  const filename = (opts.filename || 'ai-result.pdf').replace(/[^\w.\-]+/g, '_');
  const md = normalizeMarkdown(opts.content || '');
  const tokens = marked.lexer(md);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const doc = new PDFDocument({
    size: 'A4',
    bufferPages: true,
    margins: { top: 56, bottom: 56, left: 54, right: 54 },
    info: { Title: title, Author: 'AnyIT Institute CMS', Creator: 'AI Assistant' },
  });
  doc.pipe(res);

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  doc
    .fillColor(BRAND)
    .font('Helvetica-Bold')
    .fontSize(9)
    .text('ANYIT INSTITUTE  ·  AI ASSISTANT', { width: pageWidth });

  doc.moveDown(0.35);
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(16).text(title, { width: pageWidth });

  const when = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  doc.moveDown(0.25);
  doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(`Generated ${when}`, { width: pageWidth });

  doc.moveDown(0.45);
  doc
    .strokeColor(BRAND)
    .lineWidth(1.5)
    .moveTo(doc.page.margins.left, doc.y)
    .lineTo(doc.page.margins.left + pageWidth, doc.y)
    .stroke();
  doc.moveDown(0.85);

  renderTokens(doc, tokens, pageWidth);

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc
      .fontSize(8)
      .fillColor(MUTED)
      .text('Exported from AnyIT Institute CMS', doc.page.margins.left, doc.page.height - 36, {
        width: pageWidth,
        align: 'center',
        lineBreak: false,
      });
  }

  doc.end();
}

import { marked } from 'marked';
import DOMPurify from 'dompurify';
import api from '@/lib/api';

marked.setOptions({ gfm: true, breaks: true });

/** Strip ``` fences / leading "markdown" labels the model sometimes wraps around. */
export function normalizeAiMarkdown(raw: string): string {
  let s = (raw || '').replace(/^\uFEFF/, '').trim();
  const fenced = /^```(?:markdown|md|text)?\s*\n([\s\S]*?)\n```$/i.exec(s);
  if (fenced) s = fenced[1].trim();
  return s;
}

function markdownToSafeHtml(markdown: string): string {
  const raw = marked.parse(normalizeAiMarkdown(markdown), { async: false }) as string;
  return DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } });
}

/** Convert markdown → readable plain text (no # ** ` markers). */
export function markdownToPlainText(markdown: string): string {
  const html = markdownToSafeHtml(markdown);
  const div = document.createElement('div');
  div.innerHTML = html;

  div.querySelectorAll('br').forEach((el) => {
    el.replaceWith(document.createTextNode('\n'));
  });
  div.querySelectorAll('li').forEach((el) => {
    const marker = el.parentElement?.tagName === 'OL' ? '1. ' : '• ';
    el.insertBefore(document.createTextNode(marker), el.firstChild);
    el.appendChild(document.createTextNode('\n'));
  });
  div.querySelectorAll('h1,h2,h3,h4,h5,h6,p,div,tr,blockquote,pre').forEach((el) => {
    el.appendChild(document.createTextNode('\n'));
  });
  div.querySelectorAll('th,td').forEach((el) => {
    el.appendChild(document.createTextNode('\t'));
  });

  return (div.innerText || div.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Copy clean text (and HTML for Word/email) — never raw markdown markers. */
export async function copyAiText(markdown: string): Promise<void> {
  const plain = markdownToPlainText(markdown);
  const html = `<meta charset="utf-8"><div>${markdownToSafeHtml(markdown)}</div>`;

  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([plain], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ]);
      return;
    } catch {
      /* fall through to plain */
    }
  }
  await navigator.clipboard.writeText(plain);
}

export async function downloadAiPdf(opts: {
  title: string;
  markdown: string;
  filename?: string;
}): Promise<void> {
  const filename = opts.filename?.endsWith('.pdf')
    ? opts.filename
    : `${(opts.filename || 'ai-result').replace(/\.pdf$/i, '')}.pdf`;

  const res = await api.post(
    '/ai/export.pdf',
    {
      title: opts.title || 'AI Result',
      content: normalizeAiMarkdown(opts.markdown || ''),
      filename,
    },
    { responseType: 'blob' }
  );

  const blob = res.data as Blob;
  if (blob.type && blob.type.includes('application/json')) {
    const parsed = JSON.parse(await blob.text()) as { error?: { message?: string } };
    throw new Error(parsed.error?.message || 'Could not download PDF');
  }

  const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function quizToMarkdown(
  questions: {
    question: string;
    options: string[];
    answer?: string;
    correct?: string;
    explanation?: string;
  }[]
): string {
  return questions
    .map((q, i) => {
      const opts = (q.options || [])
        .map((o, j) => `- ${String.fromCharCode(65 + j)}. ${o}`)
        .join('\n');
      const ans = q.correct || q.answer || '';
      const expl = q.explanation ? `\n\n_Explanation:_ ${q.explanation}` : '';
      return `### Q${i + 1}. ${q.question}\n\n${opts}\n\n**Answer:** ${ans}${expl}`;
    })
    .join('\n\n---\n\n');
}

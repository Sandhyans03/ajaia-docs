import sanitizeHtml from 'sanitize-html';
import mammoth from 'mammoth';
import { marked } from 'marked';

export const MAX_CONTENT_CHARS = 500_000;
export const SUPPORTED_EXTENSIONS = ['.txt', '.md', '.docx'];

/** Allowlist matching what the editor can represent. Everything else is stripped. */
export function sanitize(html) {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'h1', 'h2', 'h3', 'strong', 'em', 'u', 's', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'br', 'hr', 'a'],
    allowedAttributes: { a: ['href'], ol: ['start'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: { h4: 'h3', h5: 'h3', h6: 'h3', b: 'strong', i: 'em' },
  });
}

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export class ImportError extends Error {}

/** Converts an uploaded file into editor-safe HTML. */
export async function fileToHtml(extension, buffer) {
  let html;
  if (extension === '.docx') {
    try {
      ({ value: html } = await mammoth.convertToHtml({ buffer }, { styleMap: ['u => u'] }));
    } catch {
      throw new ImportError('That .docx file could not be read. It may be damaged.');
    }
  } else {
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw new ImportError('Text files must be UTF-8 encoded.');
    }
    if (text.includes('\0')) throw new ImportError('That file does not look like a text file.');
    html =
      extension === '.md'
        ? marked.parse(text)
        : text
            .split(/\r?\n\s*\r?\n/)
            .filter((block) => block.trim())
            .map((block) => `<p>${escapeHtml(block).replace(/\r?\n/g, '<br>')}</p>`)
            .join('');
  }
  const clean = sanitize(html).trim();
  if (!clean) throw new ImportError('The file has no text to import.');
  if (clean.length > MAX_CONTENT_CHARS) throw new ImportError('The file is too long to import.');
  return clean;
}

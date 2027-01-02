import { boundedStringify, evaluateExpression, ExpressionError, MAX_EXPRESSION_STRING_LENGTH, templatePlaceholders } from '@titoforce/shared';
import sanitize from 'sanitize-html';
import { badRequest } from '../util.ts';
import { htmlToText, type OutgoingFile } from './mime.ts';

/** Characters of an email's HTML, including the images in it (base64). */
export const MAX_HTML = 2_000_000;

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]{1,40}\)|[a-z]{3,20})$/i;
const LENGTH = /^\d{1,4}(\.\d{1,2})?(px|pt|em|rem|%)$/i;
const INLINE_IMAGE = /^data:(image\/(?:png|jpeg|gif|webp));base64,([a-z0-9+/=\s]+)$/i;

type Attributes = Record<string, string>;

/** What may be in an email: formatting, links, lists, tables and images. No scripts, forms, style sheets or embedded content. */
function clean(html: string, link: (attribs: Attributes) => Attributes = (a) => a, image: (attribs: Attributes) => Attributes = (a) => a): string {
  return sanitize(html, {
    allowedTags: [
      ...['p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'sub', 'sup', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr'],
      ...['a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    ],
    allowedAttributes: {
      '*': ['style'],
      a: ['href', 'title'],
      img: ['src', 'alt', 'width', 'height'],
      td: ['colspan', 'rowspan', 'align', 'valign'],
      th: ['colspan', 'rowspan', 'align', 'valign'],
      table: ['width', 'cellpadding', 'cellspacing', 'border'],
    },
    allowedStyles: {
      '*': {
        color: [COLOR],
        'background-color': [COLOR],
        'text-align': [/^(left|right|center|justify)$/],
        'font-size': [LENGTH],
        'font-weight': [/^(normal|bold|[1-9]00)$/],
        'font-style': [/^(normal|italic)$/],
        'text-decoration': [/^(none|underline|line-through)$/],
        width: [LENGTH],
        'max-width': [LENGTH],
        padding: [LENGTH],
        margin: [LENGTH],
      },
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['http', 'https', 'data'] },
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: link(attribs) }),
      img: (tagName, attribs) => ({ tagName, attribs: image(attribs) }),
    },
    exclusiveFilter: (frame) => frame.tag === 'img' && (!frame.attribs.src || (/^\s*data:/i.test(frame.attribs.src) && !INLINE_IMAGE.test(frame.attribs.src))),
  });
}

/** Email HTML without anything unsafe, or null when nothing is left to see. */
export function cleanEmailHtml(html: string | null | undefined): string | null {
  if (!html?.trim()) return null;
  if (html.length > MAX_HTML) throw badRequest('The formatted message is too large: use fewer or smaller images');
  const out = clean(html).trim();
  return out.includes('<img') || htmlText(out) ? out : null;
}

/** The plain-text version of cleaned HTML; links show where they lead. */
export function htmlText(html: string): string {
  return htmlToText(
    clean(html, (a) => (a.href ? { href: a.href, ...a } : a)).replace(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (whole, href: string, content: string) => {
      const label = htmlToText(content).trim();
      return !href || label === href || href === `mailto:${label}` ? whole : `${whole} (${href})`;
    }),
  );
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

/** The expression of a placeholder written in HTML, e.g. `{{ record.amount &gt; 5 }}`. */
export const placeholderExpression = (raw: string): string => htmlToText(raw);

/** Fills in the placeholders of an HTML template; values are text, never markup. The result is cleaned again, as values can end up in links. */
export function renderHtml(html: string, ctx: Record<string, unknown>): string {
  let out = '';
  let pos = 0;
  let inTag = false;
  for (const p of templatePlaceholders(html)) {
    const before = html.slice(pos, p.start);
    const bracket = Math.max(before.lastIndexOf('<'), before.lastIndexOf('>'));
    if (bracket >= 0) inTag = before[bracket] === '<';
    out += before;
    const value = escapeHtml(boundedStringify(evaluateExpression(placeholderExpression(p.expression), ctx), MAX_EXPRESSION_STRING_LENGTH));
    out += inTag ? value : value.replace(/\r?\n/g, '<br>');
    if (out.length > MAX_HTML) throw new ExpressionError(`String exceeds the maximum length of ${MAX_HTML} characters`);
    pos = p.end;
  }
  return clean(out + html.slice(pos)).trim();
}

/** Cleaned HTML with the web addresses of its links replaced. */
export const mapLinks = (html: string, replace: (href: string) => string): string => clean(html, (a) => (a.href ? { ...a, href: replace(a.href) } : a));

/** Email programs don't show images embedded in the HTML itself: they become attachments the HTML refers to. */
export function inlineImages(html: string, messageId: string): { html: string; files: OutgoingFile[] } {
  const files: OutgoingFile[] = [];
  const domain = messageId.replace(/[<>]/g, '').split('@')[1] || 'titoforce.local';
  const id = messageId.replace(/[<>]/g, '').split('@')[0]!;
  const out = html.replace(/(<img [^>]*?src=")(data:[^"]*)"/g, (whole, before: string, src: string) => {
    const m = INLINE_IMAGE.exec(src);
    if (!m) return whole;
    const contentType = m[1]!.toLowerCase();
    const cid = `image${files.length + 1}.${id}@${domain}`;
    files.push({ fileName: `image${files.length + 1}.${contentType.slice(6)}`, contentType, data: Buffer.from(m[2]!, 'base64'), cid });
    return `${before}cid:${cid}"`;
  });
  return { html: out, files };
}

/** A complete HTML document around an email's content. */
export const emailDocument = (content: string, after = ''): string =>
  '<!DOCTYPE html>\n<html><head><meta charset="utf-8"></head><body>\n' +
  `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.4">${content}</div>\n${after}</body></html>\n`;

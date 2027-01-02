import { Bold, Heading, Image, Italic, Link as LinkIcon, List, ListOrdered, type LucideIcon, Underline, Unlink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/index.ts';
import { formatBytes, readAsDataUrl } from '../lib/integrations.ts';
import { useToast } from './feedback.tsx';
import { Button, cx, Toggle } from './ui.tsx';

/** Images are part of the message, so they count towards its size. */
const MAX_IMAGE_BYTES = 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const textToHtml = (text: string) => escapeHtml(text).replace(/\r?\n/g, '<br>');
/** Adds https:// to addresses without a scheme; placeholders of templates are kept. */
const linkAddress = (raw: string) => (/^(https?:|mailto:|tel:|\{\{)/i.test(raw) ? raw : raw.includes('@') && !raw.includes('/') ? `mailto:${raw}` : `https://${raw}`);

export interface MessageValue {
  /** The message as plain text; the server makes the final plain-text version of formatted messages itself. */
  body: string;
  /** The message with formatting, or null while it is written as plain text. */
  html: string | null;
}

/** The message of an email or template: plain text, or with formatting, links and images when that is switched on. */
export function MessageField({
  id,
  label,
  placeholder,
  body,
  html,
  onChange,
  className,
  required,
  busy,
}: MessageValue & {
  id?: string;
  label: string;
  placeholder?: string;
  onChange: (value: MessageValue) => void;
  className?: string;
  required?: boolean;
  busy?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      {html === null ? (
        <textarea
          id={id}
          className={cx('input', className)}
          aria-label={label}
          placeholder={placeholder}
          required={required}
          aria-busy={busy}
          value={body}
          onChange={(e) => onChange({ body: e.target.value, html: null })}
        />
      ) : (
        <RichTextEditor label={label} placeholder={placeholder} html={html} onChange={onChange} className={className} busy={busy} />
      )}
      <Toggle checked={html !== null} onChange={(on) => onChange({ body, html: on ? textToHtml(body) : null })} label={t('composers.format.toggle')} />
    </div>
  );
}

function RichTextEditor({ label, placeholder, html, onChange, className, busy }: { label: string; placeholder?: string; html: string; onChange: (value: MessageValue) => void; className?: string; busy?: boolean }) {
  const toast = useToast();
  const editor = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const shown = useRef<string | null>(null);
  /** Where the cursor was before the focus went to the link field or the file picker. */
  const selection = useRef<Range | null>(null);
  const [link, setLink] = useState<string | null>(null);

  // The browser owns the content while someone types; it is only replaced by a value from outside, such as a template.
  useEffect(() => {
    if (editor.current && shown.current !== html) {
      editor.current.innerHTML = html;
      shown.current = html;
      selection.current = null;
    }
  }, [html]);

  const emit = () => {
    const el = editor.current;
    if (!el) return;
    shown.current = el.innerHTML;
    onChange({ html: el.innerHTML, body: el.innerText.replace(/\n$/, '') });
  };
  const remember = () => {
    const s = document.getSelection();
    if (s?.rangeCount && editor.current?.contains(s.anchorNode)) selection.current = s.getRangeAt(0).cloneRange();
  };
  /** execCommand is deprecated but the only built-in editing API, and keeps the browser's undo history. */
  const run = (command: string, value?: string) => {
    editor.current?.focus();
    if (selection.current) {
      const s = document.getSelection();
      s?.removeAllRanges();
      s?.addRange(selection.current);
    }
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(command, false, value);
    remember();
    emit();
  };
  const addLink = () => {
    const raw = link?.trim();
    setLink(null);
    if (!raw) return;
    const href = linkAddress(raw);
    if (selection.current && !selection.current.collapsed) run('createLink', href);
    else run('insertHTML', `<a href="${escapeHtml(href)}">${escapeHtml(raw)}</a>`);
  };
  const addImage = async (file: File | undefined) => {
    if (picker.current) picker.current.value = '';
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      toast.error(t('composers.format.imageInvalid', { limit: formatBytes(MAX_IMAGE_BYTES) }));
      return;
    }
    const alt = file.name.replace(/\.[^.]*$/, '');
    run('insertHTML', `<img src="${escapeHtml(await readAsDataUrl(file))}" alt="${escapeHtml(alt)}">`);
  };
  const heading = () => run('formatBlock', document.queryCommandValue('formatBlock').toLowerCase() === 'h2' ? '<p>' : '<h2>');

  const tool = (icon: LucideIcon, name: string, onClick: () => void) => {
    const Icon = icon;
    return (
      <button
        type="button"
        title={name}
        aria-label={name}
        className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
        // Keeps the selection in the message.
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
      >
        <Icon className="size-4" aria-hidden />
      </button>
    );
  };

  return (
    <div className="rounded-lg border border-slate-300 bg-white focus-within:border-indigo-500">
      <div role="toolbar" aria-label={t('composers.format.toolbar')} className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-slate-200 bg-slate-50 px-1 py-0.5">
        {tool(Bold, t('composers.format.bold'), () => run('bold'))}
        {tool(Italic, t('composers.format.italic'), () => run('italic'))}
        {tool(Underline, t('composers.format.underline'), () => run('underline'))}
        {tool(Heading, t('composers.format.heading'), heading)}
        {tool(List, t('composers.format.bullets'), () => run('insertUnorderedList'))}
        {tool(ListOrdered, t('composers.format.numbers'), () => run('insertOrderedList'))}
        {tool(LinkIcon, t('composers.format.link'), () => setLink(link === null ? '' : null))}
        {tool(Unlink, t('composers.format.removeLink'), () => run('unlink'))}
        {tool(Image, t('composers.format.image'), () => picker.current?.click())}
        <input ref={picker} type="file" accept={IMAGE_TYPES.join(',')} className="hidden" tabIndex={-1} aria-hidden onChange={(e) => void addImage(e.target.files?.[0])} />
      </div>
      {link !== null && (
        <div className="flex items-center gap-1 border-b border-slate-200 p-1">
          <input
            className="input h-8"
            autoFocus
            aria-label={t('composers.format.linkAddress')}
            placeholder="https://"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addLink();
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                setLink(null);
              }
            }}
          />
          <Button size="sm" onClick={addLink}>
            {t('composers.format.addLink')}
          </Button>
        </div>
      )}
      <div
        ref={editor}
        role="textbox"
        aria-multiline
        aria-label={label}
        aria-busy={busy}
        data-placeholder={placeholder}
        contentEditable
        suppressContentEditableWarning
        tabIndex={0}
        className={cx('rich-text max-h-96 overflow-y-auto px-3 py-2 text-sm text-slate-900 outline-none', className)}
        onInput={emit}
        onSelect={remember}
        onKeyUp={remember}
        onMouseUp={remember}
        onBlur={remember}
      />
    </div>
  );
}

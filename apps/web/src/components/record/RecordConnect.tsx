import type { ConnectorRef, CreateDocumentResult, CrmRecord, ObjectDef, SendToKindleRequest, ShareRecordRequest } from '@titoforce/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Contact, ExternalLink, FilePlus, MessageCircle, MessageSquareShare, Phone, Video } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { api, errorMessage } from '../../api.ts';
import { t } from '../../i18n/index.ts';
import { connectorKindLabel, contactPoints, saveBlob, useAvailableConnectors } from '../../lib/integrations.ts';
import { useToast } from '../feedback.tsx';
import { Button, ErrorBanner, FormField, MenuItem, Modal } from '../ui.tsx';

export type ConnectDialog = 'share' | 'docs' | 'kindle';

const KINDLE_KEY = 'tf.kindleAddress';

function initialKindleAddress(): string {
  try {
    localStorage.removeItem(KINDLE_KEY);
  } catch {
    // Storage can be unavailable; the address is still not retained by this component.
  }
  return '';
}

const recordPath = (def: ObjectDef, record: CrmRecord) => `/api/records/${encodeURIComponent(def.apiName)}/${encodeURIComponent(record.id)}`;

const messaging = (c: ConnectorRef) => c.kind === 'slack' || c.kind === 'teams';

/** Phone numbers dial as typed, but `sms:`/`facetime:` links need them without spaces or punctuation. */
const dialable = (phone: string) => phone.replace(/[^\d+]/g, '');

/** Menu items of a record's "more actions" menu for the other apps it works with. */
export function ConnectMenuItems({ def, record, close, onOpen }: { def: ObjectDef; record: CrmRecord; close: () => void; onOpen: (d: ConnectDialog) => void }) {
  const toast = useToast();
  const connectors = useAvailableConnectors();
  const list = connectors.data ?? [];
  const phone = contactPoints(def, record, 'phone').map((p) => ({ ...p, value: dialable(p.value) })).find((p) => p.value.length >= 3);
  const email = contactPoints(def, record, 'email')[0];
  const open = (d: ConnectDialog) => () => {
    close();
    onOpen(d);
  };
  const go = (href: string) => () => {
    close();
    location.assign(href);
  };
  const downloadVCard = () => {
    close();
    void api
      .download(`${recordPath(def, record)}/vcard`)
      .then(({ blob, fileName }) => saveBlob(blob, fileName ?? `${record.name || record.id}.vcf`))
      .catch((error: unknown) => toast.error(errorMessage(error)));
  };
  const facetime = phone?.value ?? email?.value;
  return (
    <>
      {list.some(messaging) && (
        <MenuItem icon={MessageSquareShare} onClick={open('share')}>
          {t('connectors.share.action')}
        </MenuItem>
      )}
      {list.some((c) => c.kind === 'tito_docs') && (
        <MenuItem icon={FilePlus} onClick={open('docs')}>
          {t('connectors.docs.action')}
        </MenuItem>
      )}
      <MenuItem icon={BookOpen} onClick={open('kindle')}>
        {t('connectors.kindle.action')}
      </MenuItem>
      {(phone || email) && (
        <MenuItem icon={Contact} onClick={downloadVCard}>
          {t('connectors.apple.vcard')}
        </MenuItem>
      )}
      {phone && (
        <MenuItem icon={MessageCircle} onClick={go(`sms:${phone.value}`)}>
          {t('connectors.apple.messages', { phone: phone.value })}
        </MenuItem>
      )}
      {facetime && (
        <>
          <MenuItem icon={Video} onClick={go(`facetime:${facetime}`)}>
            {t('connectors.apple.facetime', { phone: facetime })}
          </MenuItem>
          <MenuItem icon={Phone} onClick={go(`facetime-audio:${facetime}`)}>
            {t('connectors.apple.facetimeAudio', { phone: facetime })}
          </MenuItem>
        </>
      )}
    </>
  );
}

function ConnectorSelect({ id, connectors, value, onChange }: { id: string; connectors: ConnectorRef[]; value: string; onChange: (id: string) => void }) {
  return (
    <select id={id} className="input" required value={value} onChange={(e) => onChange(e.target.value)}>
      {connectors.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name} · {connectorKindLabel(c.kind)}
        </option>
      ))}
    </select>
  );
}

function ShareModal({ def, record, onClose }: { def: ObjectDef; record: CrmRecord; onClose: () => void }) {
  const toast = useToast();
  const id = useId();
  const connectors = (useAvailableConnectors().data ?? []).filter(messaging);
  const [connectorId, setConnectorId] = useState('');
  const [note, setNote] = useState('');
  const chosen = connectors.find((c) => c.id === connectorId) ?? connectors[0];
  const share = useMutation({
    mutationFn: () => api.post<{ ok: true }>(`${recordPath(def, record)}/share`, { connectorId: chosen?.id ?? '', note: note.trim() || null } satisfies ShareRecordRequest),
    onSuccess: () => {
      toast.success(t('connectors.share.shared', { connector: chosen?.name ?? '' }));
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    share.mutate();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('connectors.share.title', { name: record.name || record.id })}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={`${id}-form`} variant="primary" loading={share.isPending} disabled={!chosen}>
            {t('connectors.share.send')}
          </Button>
        </>
      }
    >
      <form id={`${id}-form`} onSubmit={submit} className="space-y-3" aria-label={t('connectors.share.title', { name: record.name || record.id })}>
        <ErrorBanner error={share.error} />
        <FormField label={t('connectors.share.connector')} htmlFor={`${id}-connector`} required>
          <ConnectorSelect id={`${id}-connector`} connectors={connectors} value={chosen?.id ?? ''} onChange={setConnectorId} />
        </FormField>
        <FormField label={t('connectors.share.note')} htmlFor={`${id}-note`}>
          <textarea id={`${id}-note`} className="input" rows={3} maxLength={1000} placeholder={t('connectors.share.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        <p className="text-xs text-slate-500">{t('connectors.share.help')}</p>
      </form>
    </Modal>
  );
}

function DocsModal({ def, record, onClose }: { def: ObjectDef; record: CrmRecord; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const id = useId();
  const connectors = (useAvailableConnectors().data ?? []).filter((c) => c.kind === 'tito_docs');
  const [connectorId, setConnectorId] = useState('');
  const chosen = connectors.find((c) => c.id === connectorId) ?? connectors[0];
  const create = useMutation({
    mutationFn: () => api.post<CreateDocumentResult>(`${recordPath(def, record)}/documents`, { connectorId: chosen?.id ?? '' }),
    onSuccess: async () => {
      toast.success(t('connectors.docs.created'));
      await qc.invalidateQueries({ queryKey: ['timeline'] });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('connectors.docs.title')}
      footer={
        create.data ? (
          <Button onClick={onClose}>{t('common.close')}</Button>
        ) : (
          <>
            <Button onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" form={`${id}-form`} variant="primary" loading={create.isPending} disabled={!chosen}>
              {t('connectors.docs.create')}
            </Button>
          </>
        )
      }
    >
      <form id={`${id}-form`} onSubmit={submit} className="space-y-3" aria-label={t('connectors.docs.title')}>
        <ErrorBanner error={create.error} />
        {create.data ? (
          <a href={create.data.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:underline">
            <ExternalLink className="size-4" aria-hidden />
            {t('connectors.docs.open')}
          </a>
        ) : (
          <>
            {connectors.length > 1 && (
              <FormField label={t('connectors.docs.connector')} htmlFor={`${id}-connector`} required>
                <ConnectorSelect id={`${id}-connector`} connectors={connectors} value={chosen?.id ?? ''} onChange={setConnectorId} />
              </FormField>
            )}
            <p className="text-sm text-slate-600">{t('connectors.docs.help')}</p>
          </>
        )}
      </form>
    </Modal>
  );
}

function KindleModal({ def, record, onClose }: { def: ObjectDef; record: CrmRecord; onClose: () => void }) {
  const toast = useToast();
  const id = useId();
  const [to, setTo] = useState(initialKindleAddress);
  const send = useMutation({
    mutationFn: (address: string) => api.post<{ ok: true }>(`${recordPath(def, record)}/kindle`, { to: address } satisfies SendToKindleRequest),
    onSuccess: (_r, address) => {
      toast.success(t('connectors.kindle.sent', { address }));
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send.mutate(to.trim());
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('connectors.kindle.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={`${id}-form`} variant="primary" loading={send.isPending}>
            {t('connectors.kindle.send')}
          </Button>
        </>
      }
    >
      <form id={`${id}-form`} onSubmit={submit} className="space-y-3" aria-label={t('connectors.kindle.title')}>
        <ErrorBanner error={send.error} />
        <FormField label={t('connectors.kindle.address')} htmlFor={`${id}-to`} required help={t('connectors.kindle.addressHelp')}>
          <input id={`${id}-to`} className="input" type="email" required maxLength={254} placeholder="name@kindle.com" value={to} onChange={(e) => setTo(e.target.value)} />
        </FormField>
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">{t('connectors.kindle.approvedSender')}</p>
      </form>
    </Modal>
  );
}

export function ConnectDialogs({ dialog, def, record, onClose }: { dialog: ConnectDialog | null; def: ObjectDef; record: CrmRecord; onClose: () => void }) {
  if (dialog === 'share') return <ShareModal def={def} record={record} onClose={onClose} />;
  if (dialog === 'docs') return <DocsModal def={def} record={record} onClose={onClose} />;
  if (dialog === 'kindle') return <KindleModal def={def} record={record} onClose={onClose} />;
  return null;
}

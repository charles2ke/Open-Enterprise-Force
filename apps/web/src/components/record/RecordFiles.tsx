import type { AttachmentDTO, ConnectedAccountDTO, CrmRecord, ObjectDef, SaveToCloudRequest, SaveToCloudResult } from '@titoforce/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CloudUpload, File, FileArchive, FileImage, FileSpreadsheet, FileText, type LucideIcon, Paperclip, Trash2, Upload } from 'lucide-react';
import { type DragEvent, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, errorMessage } from '../../api.ts';
import { t, tx } from '../../i18n/index.ts';
import { formatDateTime, relativeTime } from '../../lib/format.ts';
import { usePermissions } from '../../lib/hooks.ts';
import { formatBytes, readAsDataUrl, useConnectedAccounts, useIntegrationStatus } from '../../lib/integrations.ts';
import { useConfirm, useToast } from '../feedback.tsx';
import { Button, Card, cx, ErrorBanner, IconButton, Loading } from '../ui.tsx';

export function fileIcon(contentType: string): LucideIcon {
  if (contentType.startsWith('image/')) return FileImage;
  if (/spreadsheet|excel|csv/.test(contentType)) return FileSpreadsheet;
  if (/zip|compressed|tar|gzip/.test(contentType)) return FileArchive;
  if (contentType.startsWith('text/') || /pdf|word|document|rtf/.test(contentType)) return FileText;
  return File;
}

export const downloadUrl = (id: string) => `/api/attachments/${encodeURIComponent(id)}`;

export function useRecordFiles(def: ObjectDef, record: CrmRecord) {
  return useQuery({
    queryKey: ['attachments', record.id],
    queryFn: () => api.get<AttachmentDTO[]>(`/api/records/${def.apiName}/${record.id}/attachments`),
  });
}

/** Files of a record: uploaded to it, or attached to its emails. */
export function FilesCard({ def, record }: { def: ObjectDef; record: CrmRecord }) {
  const perms = usePermissions();
  const status = useIntegrationStatus();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const files = useRecordFiles(def, record);
  const accounts = useConnectedAccounts();
  // Google and Microsoft accounts the user allowed to store files (Google Drive, OneDrive).
  const drives = (accounts.data ?? []).filter((a) => a.capabilities.files && (a.provider === 'google' || a.provider === 'microsoft'));
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const canEdit = perms.canEdit(record);
  const maxBytes = status.data?.attachmentMaxBytes ?? null;

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['attachments'] }), qc.invalidateQueries({ queryKey: ['timeline'] })]);
  const upload = useMutation({
    mutationFn: async (list: globalThis.File[]) => {
      const big = maxBytes ? list.find((f) => f.size > maxBytes) : undefined;
      if (big && maxBytes) throw new Error(t('recordFiles.tooLarge', { name: big.name, limit: formatBytes(maxBytes) }));
      const done: AttachmentDTO[] = [];
      for (const f of list) {
        done.push(await api.post<AttachmentDTO>(`/api/records/${def.apiName}/${record.id}/attachments`, { fileName: f.name, contentType: f.type || null, data: await readAsDataUrl(f) }));
      }
      return done;
    },
    onSuccess: (done) => toast.success(done.length === 1 ? t('recordFiles.uploaded', { name: done[0]!.fileName }) : t('recordFiles.uploadedCount', { count: done.length })),
    onError: (err) => toast.error(errorMessage(err)),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (f: AttachmentDTO) => api.del(downloadUrl(f.id)),
    onSuccess: (_r, f) => toast.success(t('recordFiles.deleted', { name: f.fileName })),
    onError: (err) => toast.error(errorMessage(err)),
    onSettled: refresh,
  });

  const driveName = (a: ConnectedAccountDTO) => t(a.provider === 'google' ? 'connectors.files.googleDrive' : 'connectors.files.oneDrive');
  const saveToCloud = useMutation({
    mutationFn: ({ file, account }: { file: AttachmentDTO; account: ConnectedAccountDTO }) =>
      api.post<SaveToCloudResult>(`/api/attachments/${encodeURIComponent(file.id)}/save-to-cloud`, { accountId: account.id } satisfies SaveToCloudRequest),
    onSuccess: (r, { account }) => toast.success(t('connectors.files.saved', { name: r.name, provider: driveName(account) })),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const pick = (list: FileList | null) => {
    if (list?.length) upload.mutate([...list]);
    if (input.current) input.current.value = '';
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (canEdit) pick(e.dataTransfer.files);
  };
  const onDelete = async (f: AttachmentDTO) => {
    if (await confirm({ title: t('recordFiles.deleteTitle'), message: t('recordFiles.deleteMessage', { name: f.fileName }), confirmLabel: t('common.delete'), danger: true })) remove.mutate(f);
  };
  const list = files.data ?? [];

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Paperclip className="size-4 text-slate-400" aria-hidden />
          {t('recordFiles.title')}
          {list.length > 0 && <span className="font-normal text-slate-400">({list.length})</span>}
        </span>
      }
      actions={
        canEdit && (
          <Button size="sm" icon={Upload} loading={upload.isPending} onClick={() => input.current?.click()}>
            {t('recordFiles.upload')}
          </Button>
        )
      }
      bodyClassName="p-0"
    >
      <input ref={input} type="file" multiple className="hidden" aria-label={t('recordFiles.uploadFiles')} onChange={(e) => pick(e.target.files)} />
      <div
        onDragOver={(e) => {
          if (!canEdit) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cx('min-h-14', dragging && 'bg-indigo-50/70 ring-2 ring-indigo-300 ring-inset')}
      >
        {files.isLoading ? (
          <Loading />
        ) : files.error ? (
          <ErrorBanner error={files.error} className="m-3" />
        ) : list.length === 0 ? (
          <p className="px-4 py-4 text-center text-sm text-slate-400">{t(canEdit ? 'recordFiles.emptyEditable' : 'recordFiles.empty')}</p>
        ) : (
          <ul className="divide-y divide-slate-100" aria-label={t('recordFiles.title')}>
            {list.map((f) => {
              const IconCmp = fileIcon(f.contentType);
              return (
                <li key={f.id} className="flex items-center gap-3 px-4 py-2.5">
                  <IconCmp className="size-5 shrink-0 text-slate-400" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <a href={downloadUrl(f.id)} download={f.fileName} className="block truncate text-sm font-medium text-slate-900 hover:text-indigo-600 hover:underline">
                      {f.fileName}
                    </a>
                    <p className="truncate text-xs text-slate-500">
                      {formatBytes(f.size)} ·{' '}
                      {f.activity
                        ? tx('recordFiles.fromActivity', {
                            activity: (
                              <Link to={`/r/${f.activity.id}`} className="hover:text-indigo-600 hover:underline">
                                {f.activity.name}
                              </Link>
                            ),
                          })
                        : (f.createdByName ?? t('record.activity.someone'))}{' '}
                      · <span title={formatDateTime(f.createdAt)}>{relativeTime(f.createdAt)}</span>
                    </p>
                  </div>
                  {drives.map((a) => (
                    <IconButton
                      key={a.id}
                      icon={CloudUpload}
                      label={`${t('connectors.files.saveTo', { name: f.fileName, provider: driveName(a) })}${drives.length > 1 ? ` (${a.address ?? a.label})` : ''}`}
                      disabled={saveToCloud.isPending}
                      onClick={() => saveToCloud.mutate({ file: f, account: a })}
                    />
                  ))}
                  {canEdit && !f.activity && <IconButton icon={Trash2} label={t('recordFiles.delete', { name: f.fileName })} disabled={remove.isPending} onClick={() => void onDelete(f)} />}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {canEdit && maxBytes !== null && <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-400">{t('recordFiles.maxSize', { size: formatBytes(maxBytes) })}</p>}
    </Card>
  );
}

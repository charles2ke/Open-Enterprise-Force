import type { CreateSharedInboxRequest, InboxAssignment, InboxAssignmentRule, SharedInboxDTO, SharedInboxInput, UserDTO } from '@titoforce/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, CircleAlert, Inbox, Pencil, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { Link } from 'react-router';
import { api, errorMessage } from '../../api.ts';
import { useConfirm, useToast } from '../../components/feedback.tsx';
import { Badge, Button, Card, EmptyState, ErrorBanner, FormField, IconButton, Loading, Modal, PageHeader } from '../../components/ui.tsx';
import { t, tx } from '../../i18n/index.ts';
import { formatDateTime, relativeTime } from '../../lib/format.ts';
import { useAuth, useUsers } from '../../lib/hooks.ts';
import { invalidateIntegrations, providerLabel, useConnectedAccounts } from '../../lib/integrations.ts';

const KEY = ['setup-inboxes'];

function useSharedInboxes() {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<SharedInboxDTO[]>('/api/setup/inboxes') });
}

async function refresh(qc: ReturnType<typeof useQueryClient>): Promise<void> {
  await Promise.all([qc.invalidateQueries({ queryKey: KEY }), qc.invalidateQueries({ queryKey: ['inbox'] }), invalidateIntegrations(qc)]);
}

/** Active people (not AI agents): the only users who can own or work in an inbox. */
const people = (users: UserDTO[] | undefined) => (users ?? []).filter((u) => u.active && !u.isAgent).sort((a, b) => a.name.localeCompare(b.name));

const NO_ASSIGNMENT: InboxAssignment = { rules: [], fallback: 'none', includeOwner: true };

/** Who gets new conversations: rules by sender and words, tried in order, and what happens when none matches. */
function AssignmentEditor({ value, people, onChange }: { value: InboxAssignment; people: { id: string; name: string }[]; onChange: (next: InboxAssignment) => void }) {
  const fieldId = useId();
  const { rules } = value;
  const setRules = (next: InboxAssignmentRule[]) => onChange({ ...value, rules: next });
  const patch = (i: number, p: Partial<InboxAssignmentRule>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const inTurn = value.fallback === 'round_robin' || rules.some((r) => !r.assigneeId);
  return (
    <fieldset className="space-y-2">
      <legend className="label">{t('setupInboxes.assignment')}</legend>
      <p className="text-xs text-slate-500">{t('setupInboxes.assignmentHelp')}</p>
      {rules.length > 0 && (
        <ol className="space-y-2">
          {rules.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 sm:flex-nowrap" aria-label={t('setupInboxes.rule', { number: i + 1 })}>
              <input
                className="input min-w-0 flex-1 basis-40"
                aria-label={t('setupInboxes.ruleSender')}
                placeholder={t('setupInboxes.ruleSender')}
                maxLength={254}
                required={!r.keyword.trim()}
                value={r.sender}
                onChange={(e) => patch(i, { sender: e.target.value })}
              />
              <input
                className="input min-w-0 flex-1 basis-40"
                aria-label={t('setupInboxes.ruleKeyword')}
                placeholder={t('setupInboxes.ruleKeyword')}
                maxLength={200}
                value={r.keyword}
                onChange={(e) => patch(i, { keyword: e.target.value })}
              />
              <select className="input min-w-0 flex-1 basis-40" aria-label={t('setupInboxes.ruleAssignee')} value={r.assigneeId ?? ''} onChange={(e) => patch(i, { assigneeId: e.target.value || null })}>
                <option value="">{t('setupInboxes.inTurn')}</option>
                {people.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <IconButton
                icon={ArrowUp}
                label={t('setupInboxes.ruleUp', { number: i + 1 })}
                disabled={i === 0}
                onClick={() => setRules(rules.map((x, j) => (j === i - 1 ? r : j === i ? rules[i - 1]! : x)))}
              />
              <IconButton icon={Trash2} label={t('setupInboxes.ruleRemove', { number: i + 1 })} onClick={() => setRules(rules.filter((_, j) => j !== i))} />
            </li>
          ))}
        </ol>
      )}
      <Button icon={Plus} disabled={rules.length >= 50} onClick={() => setRules([...rules, { sender: '', keyword: '', assigneeId: null }])}>
        {t('setupInboxes.ruleAdd')}
      </Button>
      <FormField label={t(rules.length ? 'setupInboxes.fallbackElse' : 'setupInboxes.fallback')} htmlFor={`${fieldId}-fallback`}>
        <select id={`${fieldId}-fallback`} className="input" value={value.fallback} onChange={(e) => onChange({ ...value, fallback: e.target.value === 'round_robin' ? 'round_robin' : 'none' })}>
          <option value="none">{t('setupInboxes.unassigned')}</option>
          <option value="round_robin">{t('setupInboxes.inTurn')}</option>
        </select>
      </FormField>
      {inTurn && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="size-4 rounded border-slate-300 text-indigo-600" checked={value.includeOwner} onChange={(e) => onChange({ ...value, includeOwner: e.target.checked })} />
          {t('setupInboxes.includeOwner')}
        </label>
      )}
    </fieldset>
  );
}

function InboxEditor({ inbox, onClose }: { inbox: SharedInboxDTO | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const users = useUsers();
  const accounts = useConnectedAccounts();
  const formId = useId();
  const fieldId = useId();
  // Mailboxes of the administrator that can both read and send, and aren't an inbox yet.
  const mailboxes = (accounts.data ?? []).filter((a) => a.capabilities.syncEmail && a.capabilities.sendEmail && !a.inbox);
  const [accountId, setAccountId] = useState('');
  const [name, setName] = useState(inbox?.name ?? '');
  const [ownerId, setOwnerId] = useState(inbox?.owner.id ?? user.id);
  const [unmatched, setUnmatched] = useState<SharedInboxInput['unmatched']>(inbox?.unmatched ?? 'case');
  const [memberIds, setMemberIds] = useState<string[]>(inbox?.members.map((m) => m.id) ?? []);
  const [assignment, setAssignment] = useState<InboxAssignment>(inbox?.assignment ?? NO_ASSIGNMENT);
  const [filter, setFilter] = useState('');
  const chosen = accountId || mailboxes[0]?.id || '';
  const candidates = people(users.data);
  // A deactivated owner stays listed so the form shows who it is until another is chosen.
  const owners = inbox && !inbox.owner.active ? [{ id: inbox.owner.id, name: inbox.owner.name }, ...candidates] : candidates;
  const shown = candidates.filter((u) => u.id !== ownerId && (!filter.trim() || `${u.name} ${u.email}`.toLowerCase().includes(filter.trim().toLowerCase())));
  const team = owners.filter((u) => u.id === ownerId || memberIds.includes(u.id));
  // Rules for people who are no longer in the inbox go to whoever's turn it is.
  const rules = assignment.rules.map((r) => (r.assigneeId && !team.some((u) => u.id === r.assigneeId) ? { ...r, assigneeId: null } : r));
  const save = useMutation({
    mutationFn: () => {
      const input: SharedInboxInput = { name: name.trim(), ownerId, unmatched, memberIds: memberIds.filter((id) => id !== ownerId), assignment: { ...assignment, rules } };
      if (inbox) return api.put<SharedInboxDTO>(`/api/setup/inboxes/${inbox.id}`, input);
      const create: CreateSharedInboxRequest = { ...input, accountId: chosen };
      return api.post<SharedInboxDTO>('/api/setup/inboxes', create);
    },
    onSuccess: async (saved) => {
      await refresh(qc);
      toast.success(t(inbox ? 'setupInboxes.saved' : 'setupInboxes.created', { name: saved.name }));
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const noMailbox = !inbox && !accounts.isLoading && mailboxes.length === 0;
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={inbox ? t('setupInboxes.editTitle', { name: inbox.name }) : t('setupInboxes.newTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" loading={save.isPending} disabled={noMailbox}>
            {t(inbox ? 'common.save' : 'setupInboxes.create')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-3" aria-label={t('setupInboxes.form')}>
        <ErrorBanner error={save.error ?? users.error ?? accounts.error} />
        {inbox ? (
          <p className="text-sm text-slate-600">{t('setupInboxes.mailboxIs', { address: inbox.address ?? providerLabel(inbox.provider) })}</p>
        ) : noMailbox ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {tx('setupInboxes.noMailbox', {
              link: (
                <Link to="/settings" className="font-medium underline">
                  {t('setupInboxes.mySettings')}
                </Link>
              ),
            })}
          </p>
        ) : (
          <FormField label={t('setupInboxes.mailbox')} htmlFor={`${fieldId}-mailbox`} required help={t('setupInboxes.mailboxHelp')}>
            <select id={`${fieldId}-mailbox`} className="input" required value={chosen} onChange={(e) => setAccountId(e.target.value)}>
              {mailboxes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.address ?? a.label} · {providerLabel(a.provider)}
                </option>
              ))}
            </select>
          </FormField>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={t('common.name')} htmlFor={`${fieldId}-name`} required>
            <input id={`${fieldId}-name`} className="input" required maxLength={80} placeholder={t('setupInboxes.namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('setupInboxes.unmatched')} htmlFor={`${fieldId}-unmatched`} help={t('setupInboxes.unmatchedHelp')}>
            <select id={`${fieldId}-unmatched`} className="input" value={unmatched} onChange={(e) => setUnmatched(e.target.value === 'lead' ? 'lead' : 'case')}>
              <option value="case">{t('setupInboxes.unmatchedCase')}</option>
              <option value="lead">{t('setupInboxes.unmatchedLead')}</option>
            </select>
          </FormField>
        </div>
        <FormField label={t('setupInboxes.owner')} htmlFor={`${fieldId}-owner`} required help={t('setupInboxes.ownerHelp')}>
          <select id={`${fieldId}-owner`} className="input" required value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            {owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </FormField>
        <fieldset className="space-y-2">
          <legend className="label">{t('setupInboxes.members')}</legend>
          <p className="text-xs text-slate-500">{t('setupInboxes.membersHelp')}</p>
          {candidates.length > 10 && (
            <input className="input" type="search" aria-label={t('setupInboxes.filterMembers')} placeholder={t('setupInboxes.filterMembers')} value={filter} onChange={(e) => setFilter(e.target.value)} />
          )}
          <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200" aria-label={t('setupInboxes.members')}>
            {shown.map((u) => (
              <li key={u.id}>
                <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-slate-300 text-indigo-600"
                    checked={memberIds.includes(u.id)}
                    onChange={(e) => setMemberIds((prev) => (e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)))}
                  />
                  <span className="min-w-0 flex-1 truncate">{u.name}</span>
                  <span className="truncate text-xs text-slate-400">{u.roleName}</span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">{t('setupInboxes.noPeople')}</li>}
          </ul>
        </fieldset>
        <AssignmentEditor value={{ ...assignment, rules }} people={team} onChange={setAssignment} />
        {!inbox && <p className="text-xs text-slate-500">{t('setupInboxes.createNote')}</p>}
      </form>
    </Modal>
  );
}

function InboxRow({ inbox, onEdit }: { inbox: SharedInboxDTO; onEdit: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const remove = useMutation({
    mutationFn: () => api.del(`/api/setup/inboxes/${inbox.id}`),
    onSuccess: async () => {
      await refresh(qc);
      toast.success(t('setupInboxes.deleted', { name: inbox.name }));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = async () => {
    const ok = await confirm({
      title: t('setupInboxes.deleteTitle', { name: inbox.name }),
      message: t('setupInboxes.deleteMessage', { owner: inbox.owner.name }),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (ok) remove.mutate();
  };
  const members = inbox.members.length + 1;
  return (
    <li className="flex flex-wrap items-start gap-3 py-3" aria-label={inbox.name}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-purple-50 text-purple-600">
        <Inbox className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-sm font-medium text-slate-900">{inbox.name}</span>
          {inbox.status === 'error' ? (
            <Badge color="red">{t('integrationSettings.account.status.needsAttention')}</Badge>
          ) : inbox.lastError ? (
            <Badge color="yellow">{t('integrationSettings.account.status.lastSyncFailed')}</Badge>
          ) : null}
          {inbox.openConversations > 0 && <Badge color="blue">{t('setupInboxes.open', { count: inbox.openConversations })}</Badge>}
        </div>
        <p className="truncate text-xs text-slate-500">
          {inbox.address ?? ''} · {providerLabel(inbox.provider)}
          {inbox.lastSyncAt && (
            <>
              {' '}
              · {tx('integrationSettings.account.synced', { time: <span title={formatDateTime(inbox.lastSyncAt)}>{relativeTime(inbox.lastSyncAt)}</span> })}
            </>
          )}
        </p>
        <p className="text-xs text-slate-500">
          {t('setupInboxes.summary', {
            owner: inbox.owner.name,
            unmatched: t(inbox.unmatched === 'lead' ? 'setupInboxes.summaryLeads' : 'setupInboxes.summaryCases'),
            members: t('setupInboxes.memberCount', { count: members }),
          })}
        </p>
        <p className="truncate text-xs text-slate-400" title={[inbox.owner.name, ...inbox.members.map((m) => m.name)].join(', ')}>
          {[inbox.owner.name, ...inbox.members.map((m) => m.name)].join(', ')}
        </p>
        {!inbox.owner.active && (
          <p className="flex items-start gap-1.5 text-xs text-amber-700">
            <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
            {t('setupInboxes.ownerInactive', { owner: inbox.owner.name })}
          </p>
        )}
        {inbox.lastError && <p className="text-xs break-words text-rose-700">{inbox.lastError}</p>}
      </div>
      <div className="flex items-center gap-1">
        <IconButton icon={Pencil} label={t('setupInboxes.edit', { name: inbox.name })} onClick={onEdit} />
        <IconButton icon={Trash2} label={t('setupInboxes.delete', { name: inbox.name })} disabled={remove.isPending} onClick={() => void del()} />
      </div>
    </li>
  );
}

export default function SetupSharedInboxes() {
  const q = useSharedInboxes();
  const [editing, setEditing] = useState<SharedInboxDTO | 'new' | null>(null);
  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader
        title={t('setupInboxes.title')}
        subtitle={t('setupInboxes.subtitle')}
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>
            {t('setupInboxes.new')}
          </Button>
        }
      />
      <Card>
        <ErrorBanner error={q.error} />
        {q.isLoading ? (
          <Loading />
        ) : !q.data?.length ? (
          <EmptyState icon={Inbox} title={t('setupInboxes.empty')}>
            {t('setupInboxes.emptyHelp')}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100" aria-label={t('setupInboxes.list')}>
            {q.data.map((inbox) => (
              <InboxRow key={inbox.id} inbox={inbox} onEdit={() => setEditing(inbox)} />
            ))}
          </ul>
        )}
        <div className="mt-3 space-y-1 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <p>{t('setupInboxes.howItWorks')}</p>
          <p>{t('setupInboxes.howVisibility')}</p>
        </div>
      </Card>
      {editing && <InboxEditor inbox={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DATE_LITERALS, type FieldDef, type FilterGroup, type ObjectDef, OPERATOR_LABELS, type RoleDef, type SharingRule, type SharingRuleType } from '@titoforce/shared';
import { Pencil, Plus, Share2, Trash } from 'lucide-react';
import { useId, useState } from 'react';
import { api, errorMessage } from '../../api.ts';
import { useConfirm, useToast } from '../../components/feedback.tsx';
import { completeFilter, FilterEditor } from '../../components/FilterEditor.tsx';
import { InlineToggle } from '../../components/pickers.tsx';
import { Badge, Button, Card, cx, EmptyState, ErrorBanner, FormField, IconButton, Loading, Modal, ObjectTile, PageHeader, Toggle } from '../../components/ui.tsx';
import { type MessageKey, t, tryT } from '../../i18n/index.ts';
import { fieldDef } from '../../lib/format.ts';
import { invalidateRecordData, objectPerm, useObjects, useUsers } from '../../lib/hooks.ts';

type Access = SharingRule['access'];
type RuleInput = Pick<SharingRule, 'object' | 'name' | 'description' | 'type' | 'ownerRoles' | 'criteria' | 'shareWith' | 'access' | 'active'>;
type DateLiteral = (typeof DATE_LITERALS)[number];

const ACCESS_LABELS: Record<Access, MessageKey> = { read: 'setupSharing.access.read', edit: 'setupSharing.access.edit' };

const RULE_TYPES: { id: SharingRuleType; title: MessageKey; text: MessageKey }[] = [
  { id: 'owner', title: 'setupSharing.form.types.owner.title', text: 'setupSharing.form.types.owner.text' },
  { id: 'criteria', title: 'setupSharing.form.types.criteria.title', text: 'setupSharing.form.types.criteria.text' },
];

const isDateLiteral = (v: unknown): v is DateLiteral => typeof v === 'string' && (DATE_LITERALS as readonly string[]).includes(v);
// Operators may come from saved rules; ones without a message fall back to their English names.
const operatorLabel = (op: string) => tryT(`filters.operators.${op}`) ?? OPERATOR_LABELS[op] ?? op;

function useSharingRules() {
  return useQuery({ queryKey: ['sharing-rules'], queryFn: () => api.get<SharingRule[]>('/api/sharing-rules') });
}

function useRoles() {
  return useQuery({ queryKey: ['roles'], queryFn: () => api.get<RoleDef[]>('/api/roles') });
}

const inputOf = (r: SharingRule): RuleInput => ({
  object: r.object,
  name: r.name,
  description: r.description,
  type: r.type,
  ownerRoles: r.ownerRoles,
  criteria: r.criteria,
  shareWith: r.shareWith,
  access: r.access,
  active: r.active,
});

// Sharing rules change which records people can see and edit.
const refresh = (qc: QueryClient) => Promise.all([qc.invalidateQueries({ queryKey: ['sharing-rules'] }), invalidateRecordData(qc)]);

function valueText(f: FieldDef | undefined, v: unknown, userName: (id: string) => string): string {
  if (v === 'CURRENT_USER') return t('setupSharing.summary.currentUser');
  if (isDateLiteral(v)) return t(`setupSharing.summary.dates.${v}`);
  if (f?.type === 'user' && typeof v === 'string') return userName(v);
  return String(v ?? '');
}

/** "Records owned by Sales Rep, Sales Manager" or "Records where Industry equals Energy". */
function ruleSummary(rule: SharingRule, def: ObjectDef | undefined, roleName: (id: string) => string, userName: (id: string) => string): string {
  if (rule.type === 'owner') return t('setupSharing.summary.owner', { count: rule.ownerRoles.length, roles: rule.ownerRoles.map(roleName).join(', ') });
  const rules = rule.criteria?.rules ?? [];
  if (!def) return t('setupSharing.summary.conditionCount', { count: rules.length });
  const parts = rules.map((r) => {
    const f = fieldDef(def, r.field);
    const field = f?.label ?? r.field;
    const operator = operatorLabel(r.op);
    if (r.op === 'is_empty' || r.op === 'is_not_empty') return t('filters.describe.ruleNoValue', { field, operator });
    const values = Array.isArray(r.value) ? r.value : [r.value];
    return t('filters.describe.rule', { field, operator, value: values.map((v) => valueText(f, v, userName)).join(', ') });
  });
  const join = rule.criteria?.match === 'any' ? 'setupSharing.summary.or' : 'setupSharing.summary.and';
  return t('setupSharing.summary.criteria', { conditions: parts.length ? parts.reduce((left, right) => t(join, { left, right })) : '' });
}

/** Why sharing with this role changes nothing (or less than asked) on the object; null when the rule works as set. */
function shareHint(role: RoleDef, object: string, access: Access): string | null {
  const p = objectPerm(role.permissions, object);
  if (p.read === 'none') return t('setupSharing.hints.noAccess');
  // Edit rules still matter to roles that read all records but only edit their own.
  if (p.read === 'all' && (access === 'read' || p.edit !== 'own')) return t('setupSharing.hints.seesAll');
  if (access === 'edit' && p.edit === 'none') return t('setupSharing.hints.readOnly');
  return null;
}

function RoleChecklist({
  legend,
  help,
  roles,
  value,
  onChange,
  hint,
}: {
  legend: string;
  help: string;
  roles: RoleDef[];
  value: string[];
  onChange: (v: string[]) => void;
  hint?: (r: RoleDef) => string | null;
}) {
  const base = useId();
  return (
    <fieldset>
      <legend className="label">
        {legend}
        <span className="ml-0.5 text-rose-500" aria-hidden>
          *
        </span>
        <span className="sr-only"> {t('components.requiredSuffix')}</span>
      </legend>
      <p className="mb-2 text-xs text-slate-500">{help}</p>
      <div className="grid gap-x-4 gap-y-1 rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
        {roles.map((r) => {
          const note = hint?.(r) ?? null;
          const noteId = `${base}-${r.id}`;
          return (
            <div key={r.id} className="rounded px-1 py-0.5 hover:bg-slate-50">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="size-4 accent-indigo-600"
                  checked={value.includes(r.id)}
                  aria-describedby={note ? noteId : undefined}
                  onChange={(e) => onChange(e.target.checked ? [...value, r.id] : value.filter((x) => x !== r.id))}
                />
                <span className="truncate">{r.name}</span>
              </label>
              {note && (
                <p id={noteId} className="pl-6 text-xs text-slate-400">
                  {note}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function RuleForm({ rule, objects, roles, onClose }: { rule: SharingRule | null; objects: ObjectDef[]; roles: RoleDef[]; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const isNew = !rule;
  const formId = useId();
  const ids = { name: useId(), object: useId(), desc: useId(), access: useId(), type: useId() };
  const [name, setName] = useState(rule?.name ?? '');
  const [description, setDescription] = useState(rule?.description ?? '');
  const [object, setObject] = useState(rule?.object ?? '');
  const [type, setType] = useState<SharingRuleType>(rule?.type ?? 'owner');
  const [ownerRoles, setOwnerRoles] = useState<string[]>(rule?.ownerRoles ?? []);
  const [criteria, setCriteria] = useState<FilterGroup | null>(rule?.criteria ?? null);
  const [shareWith, setShareWith] = useState<string[]>(rule?.shareWith ?? []);
  const [access, setAccess] = useState<Access>(rule?.access ?? 'read');
  const [active, setActive] = useState(rule?.active ?? true);
  const def = objects.find((o) => o.apiName === object);
  const sorted = [...objects].sort((a, b) => a.label.localeCompare(b.label));
  const conditions = completeFilter(criteria);

  const problem = !name.trim()
    ? t('setupSharing.form.problems.enterName')
    : !def
      ? t('setupSharing.form.problems.chooseObject')
      : type === 'owner' && !ownerRoles.length
        ? t('setupSharing.form.problems.chooseOwnerRoles')
        : type === 'criteria' && !conditions
          ? t('setupSharing.form.problems.addCondition')
          : !shareWith.length
            ? t('setupSharing.form.problems.chooseShareWith')
            : null;

  const save = useMutation({
    mutationFn: () => {
      const body: RuleInput = {
        object,
        name: name.trim(),
        description: description.trim(),
        type,
        ownerRoles: type === 'owner' ? ownerRoles : [],
        criteria: type === 'criteria' ? conditions : null,
        shareWith,
        access,
        active,
      };
      return rule ? api.put<SharingRule>(`/api/sharing-rules/${rule.id}`, body) : api.post<SharingRule>('/api/sharing-rules', body);
    },
    onSuccess: async (saved) => {
      toast.success(t(isNew ? 'setupSharing.toasts.created' : 'setupSharing.toasts.saved', { name: saved.name }));
      onClose();
      await refresh(qc);
    },
  });

  const changeObject = async (next: string) => {
    if (next === object) return;
    if (criteria?.rules.length) {
      const ok = await confirm({ title: t('setupSharing.form.changeObjectTitle'), message: t('setupSharing.form.changeObjectMessage'), confirmLabel: t('setupSharing.form.changeObjectConfirm') });
      if (!ok) return;
    }
    setObject(next);
    setCriteria(null);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t(isNew ? 'setupSharing.form.newTitle' : 'setupSharing.form.editTitle')}
      size="lg"
      footer={
        <>
          {problem && <span className="mr-auto text-xs text-slate-500">{problem}</span>}
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" type="submit" form={formId} disabled={!!problem} loading={save.isPending}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) save.mutate();
        }}
      >
        <ErrorBanner error={save.error} />
        <section className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('common.name')} required htmlFor={ids.name}>
            <input id={ids.name} className="input" value={name} maxLength={120} placeholder={t('setupSharing.form.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('common.object')} required htmlFor={ids.object} help={isNew ? undefined : t('setupSharing.form.objectFixed')}>
            <select id={ids.object} className="input" value={object} disabled={!isNew} onChange={(e) => void changeObject(e.target.value)}>
              {!def && <option value={object}>{object || t('setupSharing.form.chooseObject')}</option>}
              {sorted.map((o) => (
                <option key={o.apiName} value={o.apiName}>
                  {o.label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label={t('common.description')} htmlFor={ids.desc} className="sm:col-span-2">
            <textarea id={ids.desc} className="input" rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
          </FormField>
        </section>

        <section className="space-y-4 rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-slate-800">{t('setupSharing.form.whichRecords')}</h3>
          <fieldset>
            <legend className="label">{t('setupSharing.form.ruleType')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {RULE_TYPES.map((ruleType) => (
                <label
                  key={ruleType.id}
                  className={cx('flex cursor-pointer items-start gap-2.5 rounded-lg border p-3', type === ruleType.id ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500' : 'border-slate-200 hover:bg-slate-50')}
                >
                  <input
                    type="radio"
                    name={ids.type}
                    className="mt-0.5 size-4 accent-indigo-600"
                    checked={type === ruleType.id}
                    aria-labelledby={`${ids.type}-${ruleType.id}`}
                    aria-describedby={`${ids.type}-${ruleType.id}-text`}
                    onChange={() => setType(ruleType.id)}
                  />
                  <span>
                    <span id={`${ids.type}-${ruleType.id}`} className="block text-sm font-medium text-slate-800">
                      {t(ruleType.title)}
                    </span>
                    <span id={`${ids.type}-${ruleType.id}-text`} className="block text-xs text-slate-500">
                      {t(ruleType.text)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {type === 'owner' ? (
            <RoleChecklist legend={t('setupSharing.form.ownerRoles')} help={t('setupSharing.form.ownerRolesHelp')} roles={roles} value={ownerRoles} onChange={setOwnerRoles} />
          ) : def ? (
            <fieldset className="space-y-2">
              <legend className="label">{t('setupSharing.form.conditions')}</legend>
              <p className="text-xs text-slate-500">{t('setupSharing.form.conditionsHelp', { currentUser: t('filters.currentUser') })}</p>
              <FilterEditor key={object} def={def} value={criteria} onChange={setCriteria} />
            </fieldset>
          ) : (
            <p className="text-sm text-slate-500">{t('setupSharing.form.chooseObjectFirst')}</p>
          )}
        </section>

        <section className="space-y-4 rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-slate-800">{t('setupSharing.form.whoGetsAccess')}</h3>
          <RoleChecklist
            legend={t('setupSharing.form.shareWith')}
            help={t('setupSharing.form.shareWithHelp')}
            roles={roles}
            value={shareWith}
            onChange={setShareWith}
            hint={def ? (r) => shareHint(r, def.apiName, access) : undefined}
          />
          <FormField label={t('setupSharing.form.access')} htmlFor={ids.access} help={t('setupSharing.form.accessHelp')} className="sm:w-96">
            <select id={ids.access} className="input" value={access} onChange={(e) => setAccess(e.target.value as Access)}>
              {(Object.keys(ACCESS_LABELS) as Access[]).map((a) => (
                <option key={a} value={a}>
                  {t(ACCESS_LABELS[a])}
                </option>
              ))}
            </select>
          </FormField>
        </section>

        <Toggle checked={active} onChange={setActive} label={t('common.active')} />
      </form>
    </Modal>
  );
}

export default function Sharing() {
  const rules = useSharingRules();
  const roles = useRoles();
  const objects = useObjects();
  const users = useUsers();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<SharingRule | 'new' | null>(null);
  const ready = !!objects.data && !!roles.data;

  const objectOf = (apiName: string) => objects.data?.find((o) => o.apiName === apiName);
  const roleName = (id: string) => roles.data?.find((r) => r.id === id)?.name ?? id;
  const userName = (id: string) => users.data?.find((u) => u.id === id)?.name ?? id;

  const toggle = useMutation({
    mutationFn: ({ rule, active }: { rule: SharingRule; active: boolean }) => api.put<SharingRule>(`/api/sharing-rules/${rule.id}`, { ...inputOf(rule), active }),
    onMutate: ({ rule, active }) => {
      qc.setQueryData<SharingRule[]>(['sharing-rules'], (old) => old?.map((x) => (x.id === rule.id ? { ...x, active } : x)));
    },
    onSuccess: (_r, { rule, active }) => toast.success(t(active ? 'setupSharing.toasts.activated' : 'setupSharing.toasts.deactivated', { name: rule.name })),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => refresh(qc),
  });
  const remove = useMutation({
    mutationFn: (rule: SharingRule) => api.del(`/api/sharing-rules/${rule.id}`),
    onSuccess: async (_r, rule) => {
      toast.success(t('setupSharing.toasts.deleted', { name: rule.name }));
      await refresh(qc);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const all = rules.data ?? [];
  const groups = [...new Set(all.map((r) => r.object))]
    .map((apiName) => ({ apiName, def: objectOf(apiName), rules: all.filter((r) => r.object === apiName).sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => (a.def?.label ?? a.apiName).localeCompare(b.def?.label ?? b.apiName));

  const newButton = (label: string) => (
    <Button variant="primary" icon={Plus} disabled={!ready} onClick={() => setEditing('new')}>
      {label}
    </Button>
  );

  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader
        title={t('setupSharing.title')}
        subtitle={<p className="max-w-3xl">{t('setupSharing.subtitle')}</p>}
        actions={newButton(t('setupSharing.newRule'))}
      />
      <ErrorBanner error={roles.error ?? objects.error} className="mb-4" />
      {rules.isLoading ? (
        <div className="card">
          <Loading />
        </div>
      ) : rules.error ? (
        <ErrorBanner error={rules.error} />
      ) : groups.length === 0 ? (
        <div className="card">
          <EmptyState icon={Share2} title={t('setupSharing.empty.title')} action={newButton(t('setupSharing.empty.create'))}>
            {t('setupSharing.empty.text')}
          </EmptyState>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <Card
              key={g.apiName}
              title={
                <span className="flex items-center gap-2">
                  {g.def && <ObjectTile icon={g.def.icon} color={g.def.color} size="sm" />}
                  {g.def?.label ?? g.apiName}
                </span>
              }
              actions={<span className="text-xs text-slate-500">{t('setupSharing.ruleCount', { count: g.rules.length })}</span>}
              bodyClassName=""
            >
              <ul className="divide-y divide-slate-100">
                {g.rules.map((rule) => (
                  <li key={rule.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className={cx('text-sm font-medium', rule.active ? 'text-slate-900' : 'text-slate-500')}>{rule.name}</h3>
                        <Badge color={rule.access === 'edit' ? 'purple' : 'blue'}>{t(ACCESS_LABELS[rule.access])}</Badge>
                        {!rule.active && <Badge color="gray">{t('common.inactive')}</Badge>}
                      </div>
                      {rule.description && <p className="mt-0.5 text-sm text-slate-500">{rule.description}</p>}
                      <p className="mt-1.5 text-sm text-slate-700">{ruleSummary(rule, g.def, roleName, userName)}</p>
                      <p className="mt-0.5 text-sm text-slate-500">{t('setupSharing.sharedWith', { roles: rule.shareWith.map(roleName).join(', ') })}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <InlineToggle checked={rule.active} label={t('setupSharing.activeLabel', { name: rule.name })} disabled={toggle.isPending} onChange={(active) => toggle.mutate({ rule, active })} />
                      <IconButton icon={Pencil} label={t('setupSharing.edit', { name: rule.name })} disabled={!ready} onClick={() => setEditing(rule)} />
                      <IconButton
                        icon={Trash}
                        label={t('setupSharing.delete', { name: rule.name })}
                        className="hover:text-rose-600"
                        disabled={remove.isPending}
                        onClick={async () => {
                          const ok = await confirm({
                            title: t('setupSharing.deleteTitle', { name: rule.name }),
                            message: t('setupSharing.deleteMessage'),
                            confirmLabel: t('setupSharing.deleteConfirm'),
                            danger: true,
                          });
                          if (ok) remove.mutate(rule);
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
      {editing && objects.data && roles.data && (
        <RuleForm key={editing === 'new' ? '__new' : editing.id} rule={editing === 'new' ? null : editing} objects={objects.data} roles={roles.data} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

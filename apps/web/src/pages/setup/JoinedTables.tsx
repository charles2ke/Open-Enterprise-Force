import type { FieldDef, JoinedTableColumn, JoinedTableDef, JoinedTableInput, JoinedTableResult, JoinedTableSource, ObjectDef } from '@titoforce/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_NAME_RE, toApiName } from '@titoforce/shared';
import { ArrowLeft, Braces, Filter, Pencil, Plus, Table2, Trash2, X } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, errorMessage } from '../../api.ts';
import { useConfirm, useToast } from '../../components/feedback.tsx';
import { FieldValue } from '../../components/FieldValue.tsx';
import { completeFilter, FilterEditor } from '../../components/FilterEditor.tsx';
import { Badge, Button, Card, EmptyState, ErrorBanner, FormField, IconButton, Loading, PageHeader, Pagination, Spinner } from '../../components/ui.tsx';
import { t } from '../../i18n/index.ts';
import { recordCurrency } from '../../lib/format.ts';
import { useDebounced, useObjects } from '../../lib/hooks.ts';

const KEY = ['joined-tables'];
const PREVIEW_PAGE_SIZE = 10;
const MAX_SOURCES = 6;

function useJoinedTables() {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<JoinedTableDef[]>('/api/joined-tables') });
}

/** The GraphQL query that reads a joined table, for the editor and the explorer. */
export function tableQuery(apiName: string, keys: string[]): string {
  const selections = keys.length ? keys : ['ids { source id }'];
  return `{\n  table_${apiName}(pageSize: 10) {\n    total\n    rows {\n${selections.map((k) => `      ${k}`).join('\n')}\n    }\n  }\n}`;
}

const explorerLink = (query: string) => `/setup/graphql?query=${encodeURIComponent(query)}`;

const columnKey = (c: Pick<JoinedTableColumn, 'source' | 'field'>) => `${c.source}_${c.field}`;

/** Lookups and user fields become `{ id name }` objects in GraphQL, so the snippet selects their name. */
function graphqlSelection(def: ObjectDef | undefined, c: JoinedTableColumn): string[] {
  const field = def ? columnFields(def).find((f) => f.apiName === c.field) ?? def.fields.find((f) => f.apiName === c.field) : undefined;
  if (!field) return [];
  return [field.type === 'lookup' || field.type === 'user' ? `${columnKey(c)} { name }` : columnKey(c)];
}

/** Fields a column can show: the record name, the object's fields, then the system fields. */
function columnFields(def: ObjectDef): FieldDef[] {
  const nameLabel = def.nameTemplate ? t('common.name') : def.fields.find((f) => f.apiName === def.nameField)?.label ?? t('common.name');
  return [
    { apiName: 'name', label: nameLabel, type: 'text' },
    ...def.fields.filter((f) => f.apiName !== 'name' && (def.nameTemplate || f.apiName !== def.nameField)),
    { apiName: 'owner_id', label: t('common.owner'), type: 'user' },
    { apiName: 'created_by', label: t('common.createdBy'), type: 'user' },
    { apiName: 'created_at', label: t('common.created'), type: 'datetime' },
    { apiName: 'updated_by', label: t('common.lastModifiedBy'), type: 'user' },
    { apiName: 'updated_at', label: t('common.lastModified'), type: 'datetime' },
  ];
}

/** A short alias for an object (letters and digits), unique in the table. */
function aliasFor(object: string, taken: Set<string>): string {
  let base = object.replace(/[^a-z0-9]/g, '').slice(0, 16);
  if (!/^[a-z]/.test(base)) base = `t${base}`.slice(0, 16);
  let alias = base;
  for (let i = 2; taken.has(alias); i++) alias = `${base}${i}`;
  return alias;
}

interface RelatedLink {
  from: string;
  field: FieldDef;
  direction: 'parent' | 'child';
  object: ObjectDef;
}

/** Objects that can join the table: what the lookups of each source point at, and the objects that point at it. */
function relatedLinks(sources: JoinedTableSource[], objects: ObjectDef[]): RelatedLink[] {
  const byApi = new Map(objects.map((o) => [o.apiName, o]));
  return sources.flatMap((s) => {
    const def = byApi.get(s.object);
    if (!def) return [];
    const parents = def.fields.flatMap((f): RelatedLink[] => {
      const target = f.type === 'lookup' && f.referenceTo ? byApi.get(f.referenceTo) : undefined;
      return target ? [{ from: s.alias, field: f, direction: 'parent', object: target }] : [];
    });
    const children = objects.flatMap((o) =>
      o.fields.flatMap((f): RelatedLink[] => (f.type === 'lookup' && (f.referenceTo === def.apiName || f.referenceTo === '*') ? [{ from: s.alias, field: f, direction: 'child', object: o }] : [])),
    );
    return [...parents, ...children];
  });
}

const linkValue = (l: Pick<RelatedLink, 'from' | 'direction'> & { field: string; object: string }) => `${l.from}|${l.direction}|${l.field}|${l.object}`;

/** Aliases of a source and of every source joined to it, directly or through others. */
function dependents(sources: JoinedTableSource[], alias: string): Set<string> {
  const out = new Set([alias]);
  for (const s of sources) if (s.join && out.has(s.join.from)) out.add(s.alias);
  return out;
}

const emptyDraft = (): JoinedTableInput => ({ apiName: '', name: '', description: '', sources: [], columns: [], sort: null });

/** The definition sent to the server: half-typed filter conditions are left out. */
const cleaned = (d: JoinedTableInput): JoinedTableInput => ({ ...d, name: d.name.trim(), sources: d.sources.map((s) => ({ ...s, filters: completeFilter(s.filters) })) });

export function ResultTable({ result, onPage }: { result: JoinedTableResult; onPage: (page: number) => void }) {
  if (result.rows.length === 0) return <p className="px-4 py-6 text-center text-sm text-slate-500">{t('setupJoinedTables.previewEmpty')}</p>;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" aria-label={t('setupJoinedTables.previewTable')}>
          <thead className="bg-slate-50/70 text-left text-xs font-semibold text-slate-500 uppercase">
            <tr>
              {result.columns.map((c) => (
                <th key={c.key} className="px-4 py-2.5 whitespace-nowrap">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {result.rows.map((r, i) => (
              <tr key={`${Object.values(r.ids).join('|')}-${i}`} className="hover:bg-slate-50/70">
                {result.columns.map((c) => (
                  <td key={c.key} className="max-w-xs truncate px-4 py-2">
                    <FieldValue field={c.field} value={r.values[c.key]} refs={result.refs} currency={recordCurrency(c.object)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={result.page} pageSize={result.pageSize} total={result.total} onPage={onPage} />
    </>
  );
}

function SourceCard({
  source,
  def,
  from,
  onChange,
  onRemove,
}: {
  source: JoinedTableSource;
  def: ObjectDef;
  from: ObjectDef | undefined;
  onChange: (s: JoinedTableSource) => void;
  onRemove: (() => void) | null;
}) {
  const [filtering, setFiltering] = useState(!!source.filters?.rules.length);
  const join = source.join;
  const holder = join?.direction === 'parent' ? from : def;
  const fieldLabel = holder?.fields.find((f) => f.apiName === join?.field)?.label ?? join?.field ?? '';
  return (
    <li className="space-y-2 rounded-lg border border-slate-200 p-3" aria-label={def.label}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-900">{def.label}</span>
        <Badge color="gray">{source.alias}</Badge>
        {join && from && (
          <span className="text-xs text-slate-500">
            {join.direction === 'parent' ? t('setupJoinedTables.joinedParent', { field: fieldLabel, object: from.label }) : t('setupJoinedTables.joinedChild', { object: from.label, field: fieldLabel })}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" icon={Filter} onClick={() => setFiltering((v) => !v)} aria-expanded={filtering}>
            {t('setupJoinedTables.filter')}
            {source.filters?.rules.length ? ` (${source.filters.rules.length})` : ''}
          </Button>
          {onRemove && <IconButton icon={X} label={t('setupJoinedTables.removeSource', { object: def.label })} onClick={onRemove} />}
        </span>
      </div>
      {join && (
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-0.5 size-4 rounded border-slate-300 text-indigo-600"
            checked={!!join.required}
            onChange={(e) => onChange({ ...source, join: { ...join, required: e.target.checked } })}
          />
          <span>
            {t('setupJoinedTables.required')}
            <span className="block text-xs text-slate-500">{t('setupJoinedTables.requiredHelp')}</span>
          </span>
        </label>
      )}
      {filtering && <FilterEditor def={def} value={source.filters ?? null} onChange={(filters) => onChange({ ...source, filters })} />}
    </li>
  );
}

function Editor({ table }: { table: JoinedTableDef | null }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const objects = useObjects();
  const ids = { name: useId(), api: useId(), desc: useId(), base: useId(), related: useId(), sort: useId() };
  const [draft, setDraft] = useState<JoinedTableInput>(() =>
    table ? { apiName: table.apiName, name: table.name, description: table.description, sources: table.sources, columns: table.columns, sort: table.sort } : emptyDraft(),
  );
  const [apiTouched, setApiTouched] = useState(!!table);
  const [page, setPage] = useState(1);
  const all = objects.data ?? [];
  const defOf = (api: string) => all.find((o) => o.apiName === api);
  const apiName = apiTouched ? draft.apiName : draft.name.trim() ? toApiName(draft.name) : '';
  const apiError = apiName && !API_NAME_RE.test(apiName) ? t('setupObjects.apiNameInvalid') : null;
  const input = cleaned({ ...draft, apiName });

  const update = (patch: Partial<JoinedTableInput>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setPage(1);
  };

  const debounced = useDebounced(input, 400);
  const canPreview = debounced.sources.length > 0 && debounced.columns.length > 0;
  const preview = useQuery({
    queryKey: ['joined-table-preview', debounced, page],
    queryFn: () =>
      api.post<JoinedTableResult>('/api/joined-tables/preview', {
        table: { ...debounced, name: debounced.name || 'Preview', apiName: API_NAME_RE.test(debounced.apiName) ? debounced.apiName : 'preview' },
        page,
        pageSize: PREVIEW_PAGE_SIZE,
      }),
    enabled: canPreview,
    placeholderData: keepPreviousData,
    retry: false,
  });

  const save = useMutation({
    mutationFn: () => (table ? api.patch<JoinedTableDef>(`/api/joined-tables/${table.id}`, input) : api.post<JoinedTableDef>('/api/joined-tables', input)),
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: KEY });
      toast.success(t(table ? 'setupJoinedTables.saved' : 'setupJoinedTables.created', { name: saved.name }));
      if (!table) navigate(`/setup/joined-tables/${saved.id}`, { replace: true });
    },
  });

  const setBase = (object: string) => {
    const alias = aliasFor(object, new Set());
    update({ sources: object ? [{ alias, object, join: null, filters: null }] : [], columns: object ? [{ source: alias, field: 'name' }] : [], sort: null });
  };

  const addRelated = (value: string) => {
    const [from, direction, field, object] = value.split('|') as [string, 'parent' | 'child', string, string];
    const alias = aliasFor(object, new Set(draft.sources.map((s) => s.alias)));
    update({ sources: [...draft.sources, { alias, object, join: { from, field, direction, required: false }, filters: null }], columns: [...draft.columns, { source: alias, field: 'name' }] });
  };

  const removeSource = (alias: string) => {
    const gone = dependents(draft.sources, alias);
    const columns = draft.columns.filter((c) => !gone.has(c.source));
    update({ sources: draft.sources.filter((s) => !gone.has(s.alias)), columns, sort: draft.sort && columns.some((c) => columnKey(c) === draft.sort!.column) ? draft.sort : null });
  };

  const toggleColumn = (source: string, field: string, on: boolean) => {
    const columns = on ? [...draft.columns, { source, field }] : draft.columns.filter((c) => !(c.source === source && c.field === field));
    update({ columns, sort: draft.sort && columns.some((c) => columnKey(c) === draft.sort!.column) ? draft.sort : null });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  if (objects.isLoading) return <Loading />;
  const base = draft.sources[0];
  const used = new Set(draft.sources.filter((s) => s.join).map((s) => linkValue({ ...s.join!, object: s.object })));
  const links = relatedLinks(draft.sources, all).filter((l) => !used.has(linkValue({ ...l, field: l.field.apiName, object: l.object.apiName })));
  const columnLabel = (c: JoinedTableColumn) => {
    const def = defOf(draft.sources.find((s) => s.alias === c.source)?.object ?? '');
    const field = def ? columnFields(def).find((f) => f.apiName === c.field) : undefined;
    const objectLabel = def?.label ?? c.source;
    const fieldLabel = field?.label ?? c.field;
    return c.label ?? (fieldLabel.toLowerCase().startsWith(objectLabel.toLowerCase()) ? fieldLabel : `${objectLabel} ${fieldLabel}`);
  };
  const query = tableQuery(apiName || 'my_table', draft.columns.flatMap((c) => graphqlSelection(defOf(draft.sources.find((s) => s.alias === c.source)?.object ?? ''), c)));
  const canSave = !!draft.name.trim() && !!apiName && !apiError && draft.sources.length > 0 && draft.columns.length > 0;

  return (
    <div className="mx-auto max-w-6xl p-6">
      <Link to="/setup/joined-tables" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" aria-hidden />
        {t('setupJoinedTables.back')}
      </Link>
      <PageHeader
        title={table ? table.name : t('setupJoinedTables.newTitle')}
        subtitle={t('setupJoinedTables.subtitle')}
        actions={
          <Button type="submit" form="joined-table-form" variant="primary" loading={save.isPending} disabled={!canSave}>
            {t(table ? 'setupJoinedTables.save' : 'setupJoinedTables.create')}
          </Button>
        }
      />
      <ErrorBanner error={save.error ?? objects.error} className="mb-4" />
      <form id="joined-table-form" onSubmit={submit} className="space-y-4" aria-label={t('setupJoinedTables.details')}>
        <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <Card title={t('setupJoinedTables.details')} bodyClassName="space-y-3 p-4">
            <FormField label={t('common.name')} htmlFor={ids.name} required>
              <input id={ids.name} className="input" required maxLength={120} placeholder={t('setupJoinedTables.namePlaceholder')} value={draft.name} onChange={(e) => update({ name: e.target.value })} />
            </FormField>
            <FormField label={t('common.apiName')} htmlFor={ids.api} required help={t('setupJoinedTables.apiNameHelp', { apiName: apiName || '…' })} error={apiError}>
              <input
                id={ids.api}
                className="input font-mono"
                required
                maxLength={40}
                value={apiName}
                onChange={(e) => {
                  setApiTouched(true);
                  update({ apiName: e.target.value });
                }}
              />
            </FormField>
            <FormField label={t('common.description')} htmlFor={ids.desc}>
              <textarea id={ids.desc} className="input" rows={2} maxLength={1000} value={draft.description} onChange={(e) => update({ description: e.target.value })} />
            </FormField>
          </Card>
          <Card title={t('setupJoinedTables.objects')} bodyClassName="space-y-3 p-4">
            <p className="text-xs text-slate-500">{t('setupJoinedTables.objectsHelp')}</p>
            <FormField label={t('setupJoinedTables.base')} htmlFor={ids.base} required>
              <select id={ids.base} className="input" value={base?.object ?? ''} onChange={(e) => setBase(e.target.value)}>
                <option value="">{t('setupJoinedTables.chooseObject')}</option>
                {[...all]
                  .sort((a, b) => a.label.localeCompare(b.label))
                  .map((o) => (
                    <option key={o.apiName} value={o.apiName}>
                      {o.label}
                    </option>
                  ))}
              </select>
            </FormField>
            {draft.sources.length > 0 && (
              <ul className="space-y-2">
                {draft.sources.map((s, i) => {
                  const def = defOf(s.object);
                  if (!def) return null;
                  return (
                    <SourceCard
                      key={s.alias}
                      source={s}
                      def={def}
                      from={s.join ? defOf(draft.sources.find((x) => x.alias === s.join!.from)?.object ?? '') : undefined}
                      onChange={(next) => update({ sources: draft.sources.map((x) => (x.alias === s.alias ? next : x)) })}
                      onRemove={i === 0 ? null : () => removeSource(s.alias)}
                    />
                  );
                })}
              </ul>
            )}
            {base && draft.sources.length < MAX_SOURCES && links.length > 0 && (
              <FormField label={t('setupJoinedTables.addRelated')} htmlFor={ids.related}>
                <select id={ids.related} className="input" value="" onChange={(e) => e.target.value && addRelated(e.target.value)}>
                  <option value="">{t('setupJoinedTables.chooseRelated')}</option>
                  {draft.sources.map((s) => {
                    const own = links.filter((l) => l.from === s.alias);
                    if (!own.length) return null;
                    return (
                      <optgroup key={s.alias} label={`${defOf(s.object)?.label ?? s.object} (${s.alias})`}>
                        {own.map((l) => (
                          <option key={linkValue({ ...l, field: l.field.apiName, object: l.object.apiName })} value={linkValue({ ...l, field: l.field.apiName, object: l.object.apiName })}>
                            {l.direction === 'parent' ? t('setupJoinedTables.parentLink', { field: l.field.label, object: l.object.label }) : t('setupJoinedTables.childLink', { objects: l.object.pluralLabel, field: l.field.label })}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </FormField>
            )}
          </Card>
          {draft.sources.length > 0 && (
            <Card title={t('setupJoinedTables.pickColumns')} bodyClassName="space-y-3 p-4">
              <p className="text-xs text-slate-500">{t('setupJoinedTables.pickColumnsHelp')}</p>
              {draft.sources.map((s) => {
                const def = defOf(s.object);
                if (!def) return null;
                const label = `${def.label} (${s.alias})`;
                return (
                  <fieldset key={s.alias}>
                    <legend className="label">{label}</legend>
                    <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200" aria-label={t('setupJoinedTables.columnsOf', { object: label })}>
                      {columnFields(def).map((f) => (
                        <li key={f.apiName}>
                          <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                            <input
                              type="checkbox"
                              className="size-4 rounded border-slate-300 text-indigo-600"
                              checked={draft.columns.some((c) => c.source === s.alias && c.field === f.apiName)}
                              onChange={(e) => toggleColumn(s.alias, f.apiName, e.target.checked)}
                            />
                            <span className="min-w-0 flex-1 truncate">{f.label}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                );
              })}
              {draft.columns.length === 0 ? (
                <p className="text-sm text-amber-700">{t('setupJoinedTables.noColumns')}</p>
              ) : (
                <div className="flex gap-2">
                  <FormField label={t('setupJoinedTables.sortBy')} htmlFor={ids.sort} className="min-w-0 flex-1">
                    <select id={ids.sort} className="input" value={draft.sort?.column ?? ''} onChange={(e) => update({ sort: e.target.value ? { column: e.target.value, dir: draft.sort?.dir ?? 'asc' } : null })}>
                      <option value="">{t('setupJoinedTables.noSort')}</option>
                      {draft.columns.map((c) => (
                        <option key={columnKey(c)} value={columnKey(c)}>
                          {columnLabel(c)}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  {draft.sort && (
                    <select
                      aria-label={t('setupJoinedTables.sortBy')}
                      className="input mt-6 w-auto"
                      value={draft.sort.dir}
                      onChange={(e) => update({ sort: { column: draft.sort!.column, dir: e.target.value === 'desc' ? 'desc' : 'asc' } })}
                    >
                      <option value="asc">{t('setupJoinedTables.ascending')}</option>
                      <option value="desc">{t('setupJoinedTables.descending')}</option>
                    </select>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          <Card
            title={
              <span className="flex items-center gap-2">
                {t('setupJoinedTables.preview')}
                {preview.isFetching && <Spinner className="size-3.5" />}
              </span>
            }
            actions={preview.data && canPreview ? <span className="text-xs text-slate-500">{t('setupJoinedTables.rows', { count: preview.data.total })}</span> : undefined}
            bodyClassName="p-0"
          >
            {!canPreview ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">{t('setupJoinedTables.previewHelp')}</p>
            ) : preview.error ? (
              <div className="p-4">
                <ErrorBanner error={preview.error} />
              </div>
            ) : preview.data ? (
              <ResultTable result={preview.data} onPage={setPage} />
            ) : (
              <Loading />
            )}
          </Card>
          <Card
            title={t('setupJoinedTables.graphql')}
            actions={
              draft.columns.length > 0 && (
                <Link to={explorerLink(query)} className="text-sm font-medium text-indigo-600 hover:underline">
                  {t('setupJoinedTables.queryInGraphql')}
                </Link>
              )
            }
            bodyClassName="space-y-2 p-4"
          >
            <p className="text-xs text-slate-500">{t('setupJoinedTables.graphqlHelp')}</p>
            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100" aria-label={t('setupJoinedTables.graphql')}>
              {query}
            </pre>
          </Card>
        </div>
      </form>
    </div>
  );
}

/** Setup › Joined tables › one table (or `new`). */
export function JoinedTableEditor() {
  const { id } = useParams();
  const isNew = id === 'new';
  const table = useQuery({ queryKey: [...KEY, id], queryFn: () => api.get<JoinedTableDef>(`/api/joined-tables/${id}`), enabled: !isNew && !!id });
  if (isNew) return <Editor table={null} />;
  if (table.isLoading) return <Loading />;
  if (table.error || !table.data) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <ErrorBanner error={table.error} />
        <EmptyState icon={Table2} title={t('setupJoinedTables.notFound')} action={<Link to="/setup/joined-tables">{t('setupJoinedTables.back')}</Link>} />
      </div>
    );
  }
  return <Editor key={table.data.id} table={table.data} />;
}

function TableRow({ table, objects }: { table: JoinedTableDef; objects: ObjectDef[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: () => api.del(`/api/joined-tables/${table.id}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: KEY });
      toast.success(t('setupJoinedTables.deleted', { name: table.name }));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = async () => {
    const ok = await confirm({ title: t('setupJoinedTables.deleteTitle', { name: table.name }), message: t('setupJoinedTables.deleteMessage', { apiName: table.apiName }), confirmLabel: t('common.delete'), danger: true });
    if (ok) remove.mutate();
  };
  const defOf = (alias: string) => objects.find((o) => o.apiName === table.sources.find((s) => s.alias === alias)?.object);
  const query = tableQuery(
    table.apiName,
    table.columns.flatMap((c) => graphqlSelection(defOf(c.source), c)),
  );
  return (
    <tr className="hover:bg-slate-50/70">
      <td className="px-4 py-2.5">
        <Link to={`/setup/joined-tables/${table.id}`} className="font-medium text-slate-900 hover:text-indigo-700">
          {table.name}
        </Link>
        {table.description && <p className="max-w-md truncate text-xs text-slate-500">{table.description}</p>}
      </td>
      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{table.apiName}</td>
      <td className="px-4 py-2.5">
        <span className="flex flex-wrap gap-1">
          {table.sources.map((s) => (
            <Badge key={s.alias} color="gray">
              {objects.find((o) => o.apiName === s.object)?.label ?? s.object}
            </Badge>
          ))}
        </span>
      </td>
      <td className="px-4 py-2.5 text-slate-600">{t('setupJoinedTables.columnCount', { count: table.columns.length })}</td>
      <td className="px-4 py-2.5">
        <span className="flex justify-end gap-1">
          <IconButton icon={Braces} label={t('setupJoinedTables.queryInGraphql')} onClick={() => navigate(explorerLink(query))} />
          <IconButton icon={Pencil} label={t('common.edit')} onClick={() => navigate(`/setup/joined-tables/${table.id}`)} />
          <IconButton icon={Trash2} label={t('common.delete')} onClick={del} />
        </span>
      </td>
    </tr>
  );
}

/** Setup › Joined tables. */
export default function JoinedTables() {
  const tables = useJoinedTables();
  const objects = useObjects();
  const list = [...(tables.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-6xl p-6">
      <PageHeader
        title={t('setupJoinedTables.title')}
        subtitle={t('setupJoinedTables.subtitle')}
        actions={
          <Link to="/setup/joined-tables/new" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-sm font-medium text-white hover:bg-indigo-700">
            <Plus className="size-4" aria-hidden />
            {t('setupJoinedTables.new')}
          </Link>
        }
      />
      <div className="card overflow-hidden">
        {tables.isLoading ? (
          <Loading />
        ) : tables.error ? (
          <div className="p-4">
            <ErrorBanner error={tables.error} />
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon={Table2} title={t('setupJoinedTables.empty')}>
            {t('setupJoinedTables.emptyHelp')}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" aria-label={t('setupJoinedTables.list')}>
              <thead className="bg-slate-50/70 text-left text-xs font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">{t('setupJoinedTables.columns.name')}</th>
                  <th className="px-4 py-2.5">{t('common.apiName')}</th>
                  <th className="px-4 py-2.5">{t('setupJoinedTables.columns.objects')}</th>
                  <th className="px-4 py-2.5">{t('setupJoinedTables.columns.columns')}</th>
                  <th className="px-4 py-2.5">
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((table) => (
                  <TableRow key={table.id} table={table} objects={objects.data ?? []} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

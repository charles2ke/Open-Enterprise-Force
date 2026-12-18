import type { JoinedTableDef } from '@titoforce/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Play, Search } from 'lucide-react';
import { type KeyboardEvent, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, ApiError, serverUrl } from '../../api.ts';
import { Button, Card, FormField, Loading, PageHeader } from '../../components/ui.tsx';
import { t } from '../../i18n/index.ts';

interface RootField {
  name: string;
  description: string | null;
}

const DEALS = `query Deals($stage: String) {
  opportunity_list(
    filter: { rules: [{ field: "stage", op: eq, value: $stage }] }
    sort: { field: "amount", dir: desc }
    pageSize: 5
  ) {
    total
    records {
      name
      amount
      owner { name }
      account { name industry }
    }
  }
}`;

const ACCOUNTS = `{
  account_list(pageSize: 3, sort: { field: "name", dir: asc }) {
    records {
      name
      contact_by_account(pageSize: 5) {
        total
        records { name email }
      }
    }
  }
}`;

const SCHEMA = `{
  __schema {
    queryType {
      fields { name description }
    }
  }
}`;

/** Runs a query; invalid queries come back as an ApiError whose details are the GraphQL response. */
async function run(query: string, variables: Record<string, unknown> | null): Promise<unknown> {
  try {
    return await api.post<unknown>('/api/graphql', { query, variables });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'graphql') return e.details;
    throw e;
  }
}

function parseVariables(text: string): Record<string, unknown> | null | undefined {
  if (!text.trim()) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Setup › GraphQL API: write and run queries against the read-only GraphQL API. */
export default function GraphqlExplorer() {
  const [params] = useSearchParams();
  const ids = { query: useId(), variables: useId(), example: useId() };
  const [query, setQuery] = useState(() => params.get('query') ?? DEALS);
  const [variables, setVariables] = useState(() => (params.get('query') ? '' : JSON.stringify({ stage: 'Closed Won' }, null, 2)));
  const [filter, setFilter] = useState('');
  const tables = useQuery({ queryKey: ['joined-tables'], queryFn: () => api.get<JoinedTableDef[]>('/api/joined-tables') });
  const fields = useQuery({
    queryKey: ['graphql-root-fields'],
    queryFn: async () => {
      const res = (await run(SCHEMA, null)) as { data?: { __schema: { queryType: { fields: RootField[] } } } };
      return res.data?.__schema.queryType.fields ?? [];
    },
  });
  const parsed = parseVariables(variables);
  const exec = useMutation({ mutationFn: () => run(query, parsed ?? null) });
  const examples: { id: string; label: string; query: string; variables: string }[] = [
    { id: 'deals', label: t('setupGraphql.example.deals'), query: DEALS, variables: JSON.stringify({ stage: 'Closed Won' }, null, 2) },
    { id: 'accounts', label: t('setupGraphql.example.accounts'), query: ACCOUNTS, variables: '' },
    ...(tables.data ?? []).map((table) => ({
      id: `table:${table.id}`,
      label: t('setupGraphql.example.table', { name: table.name }),
      query: `{\n  table_${table.apiName}(pageSize: 10) {\n    total\n    columns { key label }\n    rows { ids { source id } }\n  }\n}`,
      variables: '',
    })),
    { id: 'schema', label: t('setupGraphql.example.schema'), query: SCHEMA, variables: '' },
  ];
  const canRun = !!query.trim() && parsed !== undefined;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canRun) {
      e.preventDefault();
      exec.mutate();
    }
  };
  const term = filter.trim().toLowerCase();
  const shown = (fields.data ?? []).filter((f) => !term || f.name.toLowerCase().includes(term) || (f.description ?? '').toLowerCase().includes(term));
  const result = exec.error ? { error: exec.error instanceof Error ? exec.error.message : String(exec.error) } : exec.data;

  return (
    <div className="mx-auto max-w-6xl p-6">
      <PageHeader title={t('setupGraphql.title')} subtitle={t('setupGraphql.subtitle')} />
      <div className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <p className="font-mono">{t('setupGraphql.endpoint', { endpoint: `POST ${serverUrl() || location.origin}/api/graphql` })}</p>
        <p className="mt-1">{t('setupGraphql.endpointHelp')}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_14rem]">
        <Card title={t('setupGraphql.query')} bodyClassName="space-y-3 p-4">
          <FormField label={t('setupGraphql.examples')} htmlFor={ids.example}>
            <select
              id={ids.example}
              className="input"
              value=""
              onChange={(e) => {
                const ex = examples.find((x) => x.id === e.target.value);
                if (!ex) return;
                setQuery(ex.query);
                setVariables(ex.variables);
              }}
            >
              <option value="">{t('setupGraphql.chooseExample')}</option>
              {examples.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label={t('setupGraphql.query')} htmlFor={ids.query}>
            <textarea id={ids.query} className="input min-h-72 font-mono text-xs" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} />
          </FormField>
          <FormField label={t('setupGraphql.variables')} htmlFor={ids.variables} error={parsed === undefined ? t('setupGraphql.variablesInvalid') : null}>
            <textarea id={ids.variables} className="input min-h-20 font-mono text-xs" spellCheck={false} value={variables} onChange={(e) => setVariables(e.target.value)} onKeyDown={onKeyDown} />
          </FormField>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={Play} loading={exec.isPending} disabled={!canRun} onClick={() => exec.mutate()}>
              {t('setupGraphql.run')}
            </Button>
            <span className="text-xs text-slate-500">{t('setupGraphql.runHint')}</span>
          </div>
        </Card>
        <Card title={t('setupGraphql.result')} bodyClassName="p-0">
          {result === undefined ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">{t('setupGraphql.resultEmpty')}</p>
          ) : (
            <pre className="max-h-[36rem] overflow-auto bg-slate-900 p-3 font-mono text-xs text-slate-100" aria-label={t('setupGraphql.result')}>
              {JSON.stringify(result, null, 2)}
            </pre>
          )}
        </Card>
        <Card title={t('setupGraphql.fields')} bodyClassName="space-y-2 p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-slate-400" aria-hidden />
            <input type="search" className="input pl-8" aria-label={t('setupGraphql.fieldsFilter')} placeholder={t('setupGraphql.fieldsFilter')} value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          {fields.isLoading ? (
            <Loading />
          ) : (
            <ul className="max-h-[32rem] space-y-1 overflow-y-auto text-xs" aria-label={t('setupGraphql.fields')}>
              {shown.map((f) => (
                <li key={f.name} title={f.description ?? undefined}>
                  <span className="font-mono text-slate-800">{f.name}</span>
                  {f.description && <span className="block truncate text-slate-500">{f.description}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

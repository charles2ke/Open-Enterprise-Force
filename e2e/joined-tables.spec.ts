import { expect, test } from '@playwright/test';
import type { RoleDef } from '@titoforce/shared';
import { signIn, signInRequest, snap } from './helpers.ts';

test('an administrator joins objects into a table and reads it with GraphQL', async ({ page }) => {
  const apiName = `deals_accounts_${Date.now() % 100_000}`;
  await signIn(page, 'admin');
  await page.goto('/setup/joined-tables');
  await page.getByRole('link', { name: 'New joined table' }).click();
  await page.getByRole('textbox', { name: 'Name (required)', exact: true }).fill('Deals with accounts');
  await page.getByRole('textbox', { name: 'API name (required)' }).fill(apiName);
  await page.getByRole('combobox', { name: 'Start from (required)' }).selectOption({ label: 'Opportunity' });
  await page.getByLabel('Add a related object').selectOption({ label: 'Account (Account)' });
  await expect(page.getByRole('listitem', { name: 'Account' })).toContainText('Account of Opportunity');

  const opportunityColumns = page.getByRole('list', { name: 'Columns of Opportunity (opportunity)' });
  await opportunityColumns.getByRole('checkbox', { name: 'Amount' }).check();
  await opportunityColumns.getByRole('checkbox', { name: 'Stage' }).check();
  await page.getByRole('list', { name: 'Columns of Account (account)' }).getByRole('checkbox', { name: 'Industry' }).check();
  await page.getByLabel('Sort by').first().selectOption({ label: 'Opportunity Amount' });

  // The preview runs the unsaved definition: one row per opportunity, with its account's columns.
  const preview = page.getByRole('table', { name: 'Preview of the joined table' });
  await expect(preview.getByRole('columnheader', { name: 'Account Industry' })).toBeVisible();
  await expect(preview.getByRole('row')).toHaveCount(11);
  await page.getByRole('heading', { name: 'New joined table' }).scrollIntoViewIfNeeded();
  await snap(page, 'joined-table-editor');
  await page.getByRole('heading', { name: 'Preview' }).scrollIntoViewIfNeeded();
  await expect(preview.getByRole('row').nth(1)).toContainText('Acme');
  await snap(page, 'joined-table-preview');

  await page.getByRole('button', { name: 'Create table' }).click();
  await expect(page.getByText('Created Deals with accounts')).toBeVisible();
  await expect(page).toHaveURL(/\/setup\/joined-tables\/jtb_/);
  const tableId = page.url().split('/').pop()!;
  try {
    await page.getByRole('link', { name: 'Query with GraphQL' }).click();
    await expect(page).toHaveURL(/\/setup\/graphql\?query=/);
    await expect(page.getByLabel('Query', { exact: true })).toHaveValue(new RegExp(`table_${apiName}`));
    await page.getByRole('button', { name: 'Run query' }).click();
    const result = page.getByLabel('Result');
    await expect(result).toContainText(`"table_${apiName}"`);
    await expect(result).toContainText('"account_industry"');
    await expect(result).not.toContainText('"errors"');
    await snap(page, 'graphql-explorer-table');

    // Records and their related records are edges of the graph too.
    await page.getByLabel('Examples').selectOption({ label: 'Accounts with their contacts' });
    await page.getByRole('button', { name: 'Run query' }).click();
    await expect(result).toContainText('"contact_by_account"');
    await expect(page.getByRole('list', { name: 'Root fields' })).toContainText(`table_${apiName}`);

    // Invalid queries show GraphQL's errors.
    await page.getByLabel('Query', { exact: true }).fill('{ opportunity_list { nope } }');
    await page.getByRole('button', { name: 'Run query' }).click();
    await expect(result).toContainText('Cannot query field \\"nope\\"');

    await page.goto('/setup/joined-tables');
    await expect(page.getByRole('table', { name: 'Joined tables' })).toContainText('Deals with accounts');
    await snap(page, 'joined-tables-list');
  } finally {
    expect((await page.request.delete(`/api/joined-tables/${tableId}`)).ok()).toBe(true);
  }
});

test('a user without access to an object cannot read joined tables over it', async ({ page }) => {
  await signIn(page, 'admin');
  const created = await page.request.post('/api/joined-tables', {
    data: {
      apiName: `pipeline_${Date.now() % 100_000}`,
      name: 'Pipeline',
      sources: [{ alias: 'o', object: 'opportunity' }],
      columns: [{ source: 'o', field: 'name' }],
    },
  });
  expect(created.ok()).toBe(true);
  const table = (await created.json()) as { id: string; apiName: string };
  try {
    await page.context().clearCookies();
    await signIn(page, 'noah');
    expect(((await (await page.request.get('/api/joined-tables')).json()) as { id: string }[]).map((t) => t.id)).not.toContain(table.id);
    const res = await page.request.post('/api/graphql', { data: { query: `{ table_${table.apiName} { total } }` } });
    expect(res.status()).toBe(400);
  } finally {
    await page.context().clearCookies();
    await signIn(page, 'admin');
    expect((await page.request.delete(`/api/joined-tables/${table.id}`)).ok()).toBe(true);
  }
});

test('templated names retain the selectable and sortable surname field', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/setup/joined-tables/new');
  await page.getByRole('combobox', { name: 'Start from (required)' }).selectOption({ label: 'Contact' });
  const columns = page.getByRole('list', { name: 'Columns of Contact (contact)' });
  await columns.getByRole('checkbox', { name: 'Last Name', exact: true }).check();
  await expect(page.getByLabel('Sort by').first().getByRole('option', { name: 'Contact Last Name' })).toHaveCount(1);
  await snap(page, 'joined-table-contact-surname');
});

test('generated table queries omit hidden fields in the editor and list', async ({ page, request }) => {
  await signInRequest(request, 'admin');
  const roles = (await (await request.get('/api/roles')).json()) as RoleDef[];
  const role = roles.find((r) => r.id === 'sales_rep')!;
  const tables: string[] = [];
  try {
    for (const [apiName, columns] of [
      ['visible_and_hidden', [{ source: 'o', field: 'name' }, { source: 'o', field: 'next_step' }]],
      ['only_hidden', [{ source: 'o', field: 'next_step' }]],
    ] as const) {
      const created = await request.post('/api/joined-tables', { data: { apiName, name: apiName, sources: [{ alias: 'o', object: 'opportunity' }], columns } });
      expect(created.ok()).toBe(true);
      tables.push((await created.json()).id as string);
    }
    const updated = await request.put(`/api/roles/${role.id}`, {
      data: { name: role.name, description: role.description, permissions: { ...role.permissions, manageAutomations: true, fields: { ...role.permissions.fields, opportunity: { ...role.permissions.fields?.opportunity, next_step: 'none' } } } },
    });
    expect(updated.ok()).toBe(true);
    await signIn(page, 'james');
    for (const [i, expected] of [[0, 'o_name'], [1, 'ids { source id }']] as const) {
      await page.goto(`/setup/joined-tables/${tables[i]}`);
      const snippet = page.getByLabel('GraphQL', { exact: true });
      await expect(snippet).toContainText(expected);
      await expect(snippet).not.toContainText('o_next_step');
      await page.getByRole('link', { name: 'Query with GraphQL' }).click();
      await page.getByRole('button', { name: 'Run query' }).click();
      await expect(page.getByLabel('Result')).toContainText(i === 0 ? 'table_visible_and_hidden' : 'table_only_hidden');
      await expect(page.getByLabel('Result')).not.toContainText('"errors"');
      await page.goto('/setup/joined-tables');
      const row = page.getByRole('row', { name: i === 0 ? /visible_and_hidden/ : /only_hidden/ });
      await row.getByRole('button', { name: 'Query with GraphQL' }).click();
      await expect(page.getByLabel('Query', { exact: true })).toHaveValue(new RegExp(expected.replace(/[{}]/g, '\\$&')));
      await page.getByRole('button', { name: 'Run query' }).click();
      await expect(page.getByLabel('Result')).toContainText(i === 0 ? 'table_visible_and_hidden' : 'table_only_hidden');
      await expect(page.getByLabel('Result')).not.toContainText('"errors"');
    }
  } finally {
    expect((await request.put(`/api/roles/${role.id}`, { data: { name: role.name, description: role.description, permissions: role.permissions } })).ok()).toBe(true);
    for (const id of tables) expect((await request.delete(`/api/joined-tables/${id}`)).ok()).toBe(true);
  }
});

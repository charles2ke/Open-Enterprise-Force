import { expect, test } from '@playwright/test';
import { signIn, snap } from './helpers.ts';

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

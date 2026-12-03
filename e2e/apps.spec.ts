import { expect, type Page, test } from '@playwright/test';
import { findRecords, pickView, signIn, snap } from './helpers.ts';

// A tour of the demo company: a deal's record page, the Service, Marketing, Work and People apps, and the Setup pages
// that configure them. Specs share one database and run in file order, so this one runs early and its screenshots show
// the demo company as seeded.

/** Opens an app's home page and checks its greeting and dashboard. */
async function home(page: Page, app: string, firstName: string, widgets: string[]): Promise<void> {
  await page.goto(`/app/${app}`);
  await expect(page.getByRole('heading', { name: new RegExp(`, ${firstName}$`) })).toBeVisible();
  for (const widget of widgets) await expect(page.getByText(widget, { exact: true })).toBeVisible();
}

async function expectLanes(page: Page, lanes: string[]): Promise<void> {
  for (const lane of lanes) await expect(page.getByRole('listitem', { name: lane })).toBeVisible();
}

/** A timeline row has the record's name and a bar from its start to its end date. */
async function expectBar(page: Page, name: string): Promise<void> {
  const row = page.getByRole('listitem').filter({ hasText: name });
  const literal = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await expect(row.getByRole('link', { name }).last()).toHaveAttribute('title', new RegExp(`^${literal}: .+ – .+$`));
}

const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test('shows a deal on its record page and drafts an email to its contact', async ({ page }) => {
  await signIn(page, 'maria');
  const [deal] = await findRecords(page.request, 'opportunity', 'name', 'Globex Financial — Service Rollout');
  await page.goto(`/r/${deal!.id}`);
  await expect(page.getByRole('heading', { name: 'Globex Financial — Service Rollout' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Stage' }).getByRole('button', { name: 'Proposal', exact: true })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('link', { name: 'Elena Petrova' })).toBeVisible();
  await snap(page, '62-opportunity-record');

  // Only drafted: the integrations spec covers sending, and a sent email would show on the contact's timeline.
  const [elena] = await findRecords(page.request, 'contact', 'email', 'elena.petrova@globexfinancial.example');
  await page.goto(`/r/${elena!.id}`);
  await expect(page.getByRole('heading', { name: 'Elena Petrova' })).toBeVisible();
  await page.getByRole('radio', { name: 'Email' }).click();
  const form = page.getByRole('form', { name: 'Email', exact: true });
  await expect(form.getByText(/on your behalf; replies go to you\.$/)).toBeVisible();
  await expect(form.getByLabel('To', { exact: true })).toHaveValue('elena.petrova@globexfinancial.example');
  await form.getByLabel('Subject', { exact: true }).fill('Service Rollout proposal');
  await form.getByLabel('Message', { exact: true }).fill('Hi Elena,\n\nShall we review the proposal together next week?');
  await expect(form.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
  await snap(page, '63-email-composer');
});

test('works cases on a board and answers them from the knowledge base', async ({ page }) => {
  await signIn(page, 'sofia');
  await home(page, 'service', 'Sofia', ['Open cases', 'Escalated cases', 'Open cases by priority', 'New cases (last 30 days)']);
  await snap(page, '46-service-home');

  await page.goto('/o/case');
  await pickView(page, 'Case Board');
  await expectLanes(page, ['New', 'Working', 'Escalated', 'Closed']);
  await expect(page.getByRole('listitem', { name: 'Working' }).getByRole('link', { name: 'API rate limit errors during nightly sync' })).toBeVisible();
  await snap(page, '47-case-board');

  const [article] = await findRecords(page.request, 'knowledge_article', 'title', 'Fixing API rate limit (429) errors');
  await page.goto(`/r/${article!.id}`);
  await expect(page.getByRole('heading', { name: 'Fixing API rate limit (429) errors' })).toBeVisible();
  await expect(page.getByText(/honor the Retry-After header/)).toBeVisible();
  await snap(page, '48-knowledge-article');
});

test('plans campaigns on a timeline and collects leads with a public web form', async ({ page, browser }) => {
  await signIn(page, 'liam');
  await home(page, 'marketing', 'Liam', ['Converted leads', 'Lead funnel', 'New leads by month', 'Campaign budget']);
  await snap(page, '49-marketing-home');

  await page.goto('/o/campaign');
  await pickView(page, 'Campaign Timeline');
  for (const campaign of ['Annual Customer Summit', 'Partner Roadshow']) await expectBar(page, campaign);
  await snap(page, '50-campaign-timeline');

  // Visitors fill in web forms without signing in. Submitting one is covered by the server tests: here it would add a
  // lead that later specs see.
  const [form] = await findRecords(page.request, 'web_form', 'name', 'Contact Sales');
  const visitor = await browser.newPage();
  await visitor.goto(`/f/${form!.id}`);
  await expect(visitor.getByRole('heading', { name: 'Contact Sales' })).toBeVisible();
  for (const label of ['First Name', 'Last Name', 'Email', 'Company']) await expect(visitor.getByLabel(label)).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Talk to sales' })).toBeVisible();
  await snap(visitor, '51-web-form');
  await visitor.close();
});

test('tracks projects and work items on a board and a timeline', async ({ page }) => {
  await signIn(page, 'admin');
  await home(page, 'work', 'Alex', ['Overdue work items', 'Projects by status', 'Work items by status', 'Open work by assignee']);
  await snap(page, '52-work-home');

  await page.goto('/o/work_item');
  await pickView(page, 'Board');
  await expectLanes(page, ['Backlog', 'To Do', 'In Progress', 'In Review', 'Done']);
  await snap(page, '53-work-board');

  await page.goto('/o/project');
  await pickView(page, 'Project Timeline');
  for (const project of ['Website Relaunch', 'HRIS Migration']) await expectBar(page, project);
  await snap(page, '54-project-timeline');
});

test('follows recruiting on a board and time off on a team calendar', async ({ page }) => {
  await signIn(page, 'hannah');
  await home(page, 'people', 'Hannah', ['Headcount', 'Open positions', 'Headcount by department', 'Recruiting funnel']);
  await snap(page, '55-people-home');

  await page.goto('/o/candidate');
  await pickView(page, 'Candidate Pipeline');
  await expectLanes(page, ['Applied', 'Screening', 'Interview', 'Offer']);
  await expect(page.getByRole('listitem', { name: 'Offer' }).getByRole('link', { name: 'Divya Iyer' })).toBeVisible();
  await snap(page, '56-candidate-pipeline');

  // The calendar shows submitted and approved time off on its first day, such as Noah's vacation in two weeks.
  await page.goto('/o/time_off_request');
  await pickView(page, 'Team Calendar');
  const start = day(14);
  if (start.slice(0, 7) !== day().slice(0, 7)) await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('grid', { name: 'Calendar' }).getByRole('link', { name: `Vacation · ${start}` })).toBeVisible();
  await snap(page, '57-team-calendar');
});

test('configures objects, automations, approval processes, AI agents and apps in Setup', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/setup/objects/invoice');
  await expect(page.getByRole('row').filter({ hasText: 'Subtotal' })).toContainText('Roll-up (sum)');
  await expect(page.getByRole('cell', { name: 'Formula (currency)' }).first()).toBeVisible();
  await snap(page, '64-setup-object-fields');

  await page.goto('/setup/automations');
  for (const automation of ['Qualify new leads with AI', 'Case SLA', 'Apply customer payments']) await expect(page.getByRole('row').filter({ hasText: automation })).toBeVisible();
  await snap(page, '58-setup-automations');

  await page.goto('/setup/approval-processes');
  for (const process of ['Purchase order approval', 'Quote discount approval', 'Time off approval']) await expect(page.getByRole('row').filter({ hasText: process })).toBeVisible();
  await snap(page, '59-setup-approval-processes');

  await page.goto('/setup/agents');
  for (const agent of ['titoForce Copilot', 'Deal Coach', 'Operations Assistant']) await expect(page.getByRole('listitem', { name: agent })).toBeVisible();
  await snap(page, '60-setup-agents');

  await page.goto('/setup/apps');
  const operations = page.getByRole('row').filter({ hasText: 'ERP: orders, inventory, purchasing, invoicing and accounting.' });
  await expect(operations).toContainText('Operations Overview');
  await snap(page, '61-setup-apps');
});

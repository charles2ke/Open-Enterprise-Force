# titoForce

**An open-source, agentic CRM and work platform.** Sales, service, marketing, work management and HR run on one
metadata-driven core. AI agents work through the same permissions, approvals and audit trail as people.

titoForce takes ideas from Salesforce, Microsoft Dynamics 365, HubSpot, monday.com and Workday. It is an early
project (v0.1), not a drop-in replacement for any of them. See [What is not there yet](#what-is-not-there-yet).

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/sales-home.png"><img src="docs/screenshots/sales-home.png"
        alt="The Sales home page with pipeline dashboards, open tasks and approvals"></a><br>
      <b>Sales home</b>: dashboards, open tasks and approvals.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/japanese.png"><img src="docs/screenshots/japanese.png"
        alt="The opportunity Kanban board with the interface in Japanese"></a><br>
      <b>Six languages</b>: the opportunity board in Japanese.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <a href="docs/screenshots/collaboration.png"><img src="docs/screenshots/collaboration.png"
        alt="An edit form showing that someone else changed the same field, with both values and a choice of which to keep"></a><br>
      <b>Real-time collaboration</b>: someone else changed the field you were editing, so you choose which value to keep.
    </td>
    <td valign="top">
      <a href="docs/screenshots/page-layout-editor.png"><img src="docs/screenshots/page-layout-editor.png"
        alt="The page layout editor with a layout assigned to the Marketing role, the list of fields and the record header"></a><br>
      <b>Page layout editor</b>: drag fields into sections and give a team its own layout.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <a href="docs/screenshots/sandbox-deploy.png"><img src="docs/screenshots/sandbox-deploy.png"
        alt="Deploying a sandbox: new fields, a page layout, translations and a sharing rule selected for production"></a><br>
      <b>Sandboxes</b>: choose which changes made in a sandbox to deploy to production.
    </td>
    <td valign="top">
      <a href="docs/screenshots/translations.png"><img src="docs/screenshots/translations.png"
        alt="Setup Translations page with the Spanish labels of opportunity fields"></a><br>
      <b>Translations</b>: replace the built-in translations or translate your own labels.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <a href="docs/screenshots/sign-up.png"><img src="docs/screenshots/sign-up.png"
        alt="The Create your organization page"></a><br>
      <b>Organizations</b>: with sign-up turned on, anyone can create an organization, which gets its own database.
    </td>
    <td valign="top">
      <a href="docs/screenshots/mobile.png"><img src="docs/screenshots/mobile.png"
        alt="Three phone screens: the Sales home, an account and the navigation drawer"></a><br>
      <b>Mobile</b>: the web app on a phone, which also runs as iOS and Android apps.
    </td>
  </tr>
</table>

## Features

### Platform (Salesforce-style metadata)

- **Custom objects and fields** created in Setup, with no code or migrations.
  - Field types: text, long text, email, phone, URL, number, currency, percent, date, date/time, checkbox,
    picklist, multi-select, lookup, user, formula and roll-up summary.
  - Required, default-value and help-text options, plus sensitive fields that only some roles can see.
- **Record pages**:
  - Highlights, plus a stage path you can click through.
  - Inline editing and field sections.
  - Related lists with quick create.
  - An activity composer and a unified timeline of activities, field history and AI actions.
- **Page layouts**, edited with drag and drop in Setup (_Objects_ → an object → _Page layouts_).
  - Drag fields into sections of one or two columns, and arrange the sections, the highlights in the record header
    and the related lists. Buttons and menus do the same without dragging, for keyboards and touch screens.
  - Assign a layout to roles; everyone else gets the object's default layout. Record pages and edit forms follow it.
- **List views**: table, Kanban board (drag to change stage), calendar and timeline (Gantt-style).
  - Saved views with filters and sorting.
  - Search, bulk edit, and CSV import and export.
- **Security**:
  - Roles with create, read, edit and delete access per object. Read, edit and delete can each be all records,
    own records or none.
  - Field permissions per role: each field can be editable, read only or hidden. Unless a field permission says
    otherwise, sensitive fields are hidden from roles without the permission to view them.
  - Sharing rules give roles read or edit access to records they could not otherwise see: records owned by users with
    chosen roles, or records that match conditions.
  - Two-factor authentication with authenticator apps and recovery codes. Roles can require it.
  - Single sign-on with OpenID Connect or SAML 2.0, optionally creating users on their first sign-in.
  - Setup, automation and agent administration permissions.
- **Apps**: each app has its own navigation, home page and dashboard. Five are included: Sales, Service, Marketing,
  Work and People.

### Organizations, sandboxes and collaboration

- **Multi-tenancy**: one server can host many organizations. Each has its own database (a SQLite file or a
  PostgreSQL schema), with its own users, configuration and records.
  - People enter their organization's ID on the sign-in page, or use its own address: a subdomain when
    `TITO_BASE_DOMAIN` is set, otherwise one starting with `/org/<ID>`. See [Organizations](#organizations).
  - With `TITO_ALLOW_SIGNUP=true`, anyone can create an organization and becomes its administrator. Operators manage
    organizations with `npm run orgs` (`list`, `create`, `suspend`, `resume` and `delete`).
  - A single-organization install works as before: its organization keeps using `TITO_DATABASE_URL`.
- **Sandboxes**: copies of an organization for building and testing changes, in Setup → _Sandboxes_ (up to 10).
  - _Developer_ sandboxes copy the configuration and users. _Full copy_ sandboxes also copy every record and its
    history. Refreshing a sandbox copies production again.
  - **Deploy** compares a sandbox with production component by component: objects and fields, page layouts,
    translations, apps, automations, approval processes, agents, reports, dashboards, roles (with their field
    permissions) and sharing rules. You choose what to copy to production, and every deployment is recorded.
- **Real-time collaboration**: pages update as soon as someone changes a record, a notification arrives or an
  administrator changes the configuration.
  - Record pages show who else is viewing the record and which field someone is editing. Only people who can read the
    record see who is viewing it, and a field's name is only shown to people who can see that field.
  - Editing a record, in its edit form or inline, never silently overwrites someone else's changes. Their changes to
    other fields are merged into your open form. If you both changed the same field, whoever saves second sees both
    values and chooses which one to keep.

### Languages and mobile

- **Six languages**: the interface is available in English, Spanish, French, German, Portuguese (Brazil) and
  Japanese. Everyone picks a language in _My settings_ (by default, the browser's), and dates, numbers and
  currencies follow it.
- **Translations** (Setup → _Translations_) translate the labels of objects, fields, picklist values, page layout
  sections and apps. Standard objects and apps come with built-in translations, which you can replace.
- **Mobile**: the layout adapts to phones and tablets. On small screens, the navigation moves into a drawer.
  - Browsers can **install titoForce as an app** (a progressive web app). Installed, it opens without a connection
    and shows a retry message until the server is reachable. Data is never stored offline.
  - **iOS and Android apps** wrap the same web app with Capacitor. See [Mobile apps](#mobile-apps).

### Business modules

| Area                     | Included                                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sales (CRM)              | Accounts, contacts, leads with lead scoring and **lead conversion**, opportunities with stages and forecast categories, products, quotes and quote lines, **sales forecast** (by month or owner) |
| Service                  | Cases with priority and SLA fields, knowledge base                                                                                                                               |
| Marketing                | Campaigns, **public web forms** that create leads or cases (web-to-lead, web-to-case)                                                                                            |
| Work (monday.com-style)  | Projects and work items on boards, calendars and timelines                                                                                                                       |
| People (Workday-style)   | Departments, employees, **org chart**, time off requests with manager approval, performance reviews, job requisitions and candidates                                             |

### Email, calendars, phone and files

- **Email from the record page**, with attachments. Replies stay in the customer's thread.
  - People connect Gmail, Microsoft 365 or any IMAP mailbox in their settings, and send as themselves.
  - Without a connected mailbox, email goes out through the organization's SMTP relay, and replies go to the sender.
  - An email sent from somewhere else can be logged instead of sent.
- **Inbox sync** logs emails exchanged with contacts, leads, accounts and other records with an email address on their
  timelines, with their attachments.
  - A new mailbox is read from two weeks back.
  - Each person chooses whether mail from unknown senders is ignored, or creates a lead or a case.
- **Calendar sync** with Google Calendar and Microsoft 365 imports meetings with people in the CRM, from a month back
  to three months ahead.
  - Meetings scheduled in titoForce can be added to the calendar, with invitations to the attendees.
  - Meetings from any other calendar with an iCal address can be imported the same way, read-only.
  - Each person can create a private calendar link to their meetings, calls and tasks for Google Calendar, Outlook or
    Apple Calendar.
- **Phone calls through Twilio**:
  - Click to call: titoForce rings your phone first, then connects you once you press 1.
  - Calls to the company number ring the owner of the caller's record. A missed call stays open as a call-back
    reminder, and the person it rang is notified.
  - Calls are logged with their direction, outcome and duration.
- **Files** can be uploaded to any record and attached to emails.

### Automation and approvals

- **Record-triggered automations** run when a record is created, updated, saved or deleted.
  - An automation can watch specific fields and have entry conditions.
  - Actions: update the record, update a related record, create a record, notify users, run an AI agent, call a
    webhook, or submit for approval.
  - Templates such as `{{record.name}}`. Run history for every execution.
- **Approval processes**:
  - Entry criteria.
  - Approver chosen as a fixed user or from a field, for example the employee's manager.
  - Actions on submit, approve and reject.
  - An approvals inbox, plus approve, reject and recall from the record page.

### Analytics

- **Reports**: filter, group by a field or a date interval, then count, sum, average, minimum or maximum.
  - Eight chart types: bar, column, line, pie, donut, KPI, table and funnel.
- **Dashboards** built from reports. Every app has one on its home page.

### AI agents

- **Six built-in agents**:
  - titoForce Copilot: a general assistant for every app.
  - Lead Qualifier: runs automatically on new leads.
  - Service Triage: runs automatically on new cases.
  - Deal Coach.
  - HR Assistant.
  - Project Manager.
- **Ask AI** in the header opens an assistant panel on any page. Choose an active agent and chat with it.
  - On a record page, _Ask AI_ and _Summarize with AI_ give the agent the record as context.
  - The panel docks beside the page on screens at least 1280px wide, and overlays it on narrower screens.
  - The **Agents** page keeps your past conversations with each agent.
- **You can build your own agent** in Setup: write its instructions, pick from 17 tools, and set its autonomy.
  - Tools let an agent search, query, aggregate, read the timeline, search knowledge, score leads, create and update
    records, log activities, convert leads, submit approvals and notify people.
- **Autonomy levels**:
  - _Read only_.
  - _Approval required_: write actions wait in the approvals inbox until a person approves them.
  - _Autonomous_.
- **Agents never bypass security**:
  - In chat, an agent acts with the permissions of the user it is helping.
  - When an automation runs an agent, it acts as the dedicated "titoForce AI" user and its role.
  - Every run records its steps and tool calls, and every change appears on the record timeline.
- **Providers**: any OpenAI-compatible API (OpenAI, Azure OpenAI, Ollama, vLLM and others) or Anthropic. See
  [AI providers](#ai-providers) for setup.
  - Until a provider is configured, agents use a built-in offline rules engine. It handles common requests such as
    "show open deals over 50k closing this quarter", "total pipeline by stage", "summarize Acme Corporation",
    "qualify all new leads" and "log a call with Acme about renewal". It is useful for demos and tests, but it is not
    a language model.

## Quick start

You need **Node.js 24 or newer**. TypeScript runs natively, so there is no compile step for the server.

```bash
git clone https://github.com/charles2ke/titoForce.git
cd titoForce
npm install
npm run build      # builds the web app
npm start          # http://127.0.0.1:3000
```

On first start, the server creates `data/titoforce.db` (SQLite) and loads a demo company. Every demo user's password
is `titoforce`.

| User                         | Role             | Good for trying                                                   |
| ---------------------------- | ---------------- | ----------------------------------------------------------------- |
| `admin@titoforce.example`    | Administrator    | Setup: objects, fields, roles, apps, automations, agents          |
| `maria@titoforce.example`    | Sales manager    | Pipeline, forecast, approvals for quote discounts                 |
| `james@titoforce.example`    | Sales rep        | Own-record security, deal coaching                                |
| `priya@titoforce.example`    | Sales rep        | A second rep's pipeline, a pending quote discount request         |
| `sofia@titoforce.example`    | Support agent    | Cases, knowledge, service triage                                  |
| `liam@titoforce.example`     | Marketing        | Campaigns and web forms                                           |
| `hannah@titoforce.example`   | HR manager       | Employees, org chart, time off and requisition approvals          |
| `noah@titoforce.example`     | Employee         | Self-service time off, HR assistant                               |

For development, `npm run dev` starts the API with auto-restart and the Vite dev server on http://localhost:5173,
which forwards `/api` requests to the API on `TITO_PORT`. Set `TITO_WEB_PORT` to run Vite on another port. Run
`npm run db:reset` to delete the local database, and those of any other organizations, and start over.

To try a second organization, create one with demo data, then enter its ID (`acme`) on the sign-in page. The
command prints the administrator's generated password.

```bash
npm run orgs -- create acme --name "Acme Inc" --admin-email ada@acme.example --demo
```

## Configuration

Settings are environment variables, or a `.env` file in the repository root. Variables already set in the environment
take precedence. [`.env.example`](.env.example) documents every server option. The most important ones:

| Variable                                  | Default                                                    | Purpose                                                                                |
| ----------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `TITO_PORT`, `TITO_HOST`                  | `3000`, `127.0.0.1`                                        | Where the server listens (use `0.0.0.0` in containers)                                 |
| `TITO_DATABASE_URL`                       | `data/titoforce.db` in the repository root                 | `sqlite:/path/to/file.db` or `postgres://user:pass@host:5432/db`                       |
| `TITO_SEED_DEMO`                          | `true` unless `NODE_ENV=production`                        | Load the demo company on first start                                                   |
| `TITO_ADMIN_EMAIL`, `TITO_ADMIN_PASSWORD` | `admin@titoforce.example`, `titoforce` (demo) or generated | First administrator, created on first start only. A generated password is printed once |
| `TITO_TRUST_PROXY`                        | `false`                                                    | Set to `true` only when direct server access is blocked and trusted proxies overwrite client-supplied forwarding headers |
| `TITO_PUBLIC_URL`                         | the address of each request                                | Public address of titoForce, such as `https://crm.example.com`, used in single sign-on URLs. With several organizations, the default organization's address: see [Organizations](#organizations) |
| `TITO_SECRET_KEY`                         | none                                                       | Encrypts two-factor secrets and SSO client secrets stored in the database. Keep it stable: changing or removing it makes stored secrets unreadable |
| `TITO_ALLOW_SIGNUP`                       | `false`                                                    | Let anyone create an organization on the sign-up page                                  |
| `TITO_BASE_DOMAIN`                        | none                                                       | Organizations by subdomain: with `crm.example.com`, `acme.crm.example.com` is organization `acme` |
| `TITO_CORS_ORIGINS`                       | none                                                       | Origins that may call the API, such as the [mobile apps](#mobile-apps)                 |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`       | none, `https://api.openai.com/v1`                          | OpenAI or any OpenAI-compatible endpoint                                               |
| `ANTHROPIC_API_KEY`                       | none                                                       | Anthropic                                                                              |
| `TITO_AI_PROVIDER`, `TITO_AI_MODEL`       | auto-detected, see [AI providers](#ai-providers)           | Choose `openai`, `anthropic` or `offline`, and the model                               |

To store the SQLite database elsewhere, use an absolute path. Relative paths resolve from the server's working
directory, which is `apps/server` under the npm scripts.

### Organizations

Each organization has an ID, such as `acme`, that appears in its addresses:

- With `TITO_BASE_DOMAIN=crm.example.com`, organization `acme` is at `https://acme.crm.example.com`. DNS and the TLS
  certificate must cover the subdomains (`*.crm.example.com`).
- Otherwise, organizations share the server's address, and people enter their organization's ID on the sign-in page.
  Addresses starting with `/org/<ID>` open a given organization: `https://crm.example.com/org/acme/settings` opens
  _My settings_ in `acme`.
- API clients can also name the organization with the `X-Tito-Org` header or the `org` query parameter.

Addresses given to other systems name the organization the same way. `TITO_PUBLIC_URL` is the default organization's
address, and other organizations, sandboxes included, add `/org/<ID>` to it or use their subdomain:

- **Single sign-on**: register each organization's own redirect URI, or SAML addresses, with its identity provider.
  Setup → _Single sign-on_ shows them. A sandbox copies production's providers, but they only work in the sandbox
  once the identity provider accepts the sandbox's addresses too.
- **Calendar links**, and links to records in calendar invitations, include the organization.
- **Google and Microsoft** are the exception: every organization uses the default organization's redirect URIs, so
  they are registered once. Each sign-in then returns to the organization it started from.

The SMTP relay (`TITO_SMTP_URL`) and the Twilio number belong to the server's operator, so only the default
organization uses them. In other organizations, people send email through the mailboxes they connect, and phone calls
are not available.

The default organization's mailboxes and calendars sync in the background all the time. Those of other organizations
sync while the organization is in use: from its first request until nobody has used it for 10 minutes.

### AI providers

Setting `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` switches agents from the offline engine to that provider. If both are
set, OpenAI is used unless `TITO_AI_PROVIDER=anthropic`. `TITO_AI_PROVIDER=offline` keeps agents offline even when a
key is set. Agents rely on tool calling, so choose a model that supports it.

- **OpenAI**: set `OPENAI_API_KEY`. The model defaults to `gpt-4.1-mini`.
- **Anthropic**: set `ANTHROPIC_API_KEY`. The model defaults to `claude-sonnet-4-5`.
- **Other OpenAI-compatible APIs**, such as vLLM or Azure OpenAI's v1 API
  (`https://<resource>.openai.azure.com/openai/v1`): also set `OPENAI_BASE_URL` and `TITO_AI_MODEL` (on Azure, the
  deployment name). Requests go to `{OPENAI_BASE_URL}/chat/completions`, with the key sent as a bearer token.
- **Local servers without a key**, such as Ollama: set `TITO_AI_PROVIDER=openai`,
  `OPENAI_BASE_URL=http://localhost:11434/v1` and a `TITO_AI_MODEL` the server provides. Without
  `TITO_AI_PROVIDER`, agents stay offline.

### Email, calendars and phone

Providers are configured with environment variables. **Setup › Email, Calendar & Phone** shows which ones are
configured, and the redirect and webhook URLs to register with each provider. People then connect their own mailboxes
and calendars, and add their phone number, in **My settings**.

| Variable                                                                            | Default                   | Purpose                                                                                                                                                |
| ----------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TITO_PUBLIC_URL`                                                                   | `http://localhost:<port>` | The address people and providers reach titoForce at, such as `https://crm.example.com`. Used in OAuth redirects, Twilio webhooks and calendar links    |
| `TITO_SECRET_KEY`                                                                   | none                      | Encrypts stored credentials. **Required in production**, where accounts cannot be connected without it                                                 |
| `TITO_SMTP_URL`, `TITO_EMAIL_FROM`                                                  | none                      | Organization relay for people without a connected mailbox, such as `smtps://user:pass@smtp.example.com:465` and `crm@example.com`                      |
| `TITO_GOOGLE_CLIENT_ID`, `TITO_GOOGLE_CLIENT_SECRET`                                | none                      | Gmail and Google Calendar                                                                                                                              |
| `TITO_MICROSOFT_CLIENT_ID`, `TITO_MICROSOFT_CLIENT_SECRET`, `TITO_MICROSOFT_TENANT` | none, none, `common`      | Outlook mail and calendar in Microsoft 365                                                                                                             |
| `TITO_TWILIO_ACCOUNT_SID`, `TITO_TWILIO_AUTH_TOKEN`, `TITO_TWILIO_NUMBER`           | none                      | Phone calls. The number is in international format, such as `+14155550100`                                                                             |
| `TITO_DEFAULT_CALLING_CODE`                                                         | none                      | Country calling code for phone numbers written without one, such as `1` or `44`. Without it, only numbers starting with `+` or `00` can be called      |
| `TITO_SYNC_INTERVAL_MINUTES`                                                        | `5`                       | Minutes between background syncs of mailboxes and calendars. `0` turns background sync off                                                             |
| `TITO_ATTACHMENT_MAX_MB`                                                            | `10`                      | Largest file that can be uploaded or attached. Larger attachments of synced emails are not saved. An email's attachments are limited to 20 MB in total |
| `TITO_ALLOW_PRIVATE_NETWORK`                                                        | `false`                   | Lets people connect mail servers and calendar addresses on private networks. For local testing only                                                    |

- **Secret key**: use a long random value, for example from `openssl rand -base64 32`, and keep it. If it changes,
  stored credentials can no longer be decrypted, and people have to connect their accounts again. Without a key
  outside production, credentials are encrypted with a generated key that is stored in the database.
- **Google**: in Google Cloud, enable the Gmail API and the Google Calendar API. Create an OAuth client of type
  "Web application" with the redirect URI `<TITO_PUBLIC_URL>/api/integrations/oauth/google/callback`. titoForce asks
  for the `gmail.send`, `gmail.readonly` and `calendar.events` scopes. Google treats `gmail.readonly` as a restricted
  scope: unless the OAuth app is internal to your Google Workspace organization, Google has to verify it before it
  can be used widely.
- **Microsoft 365**: register an app in Microsoft Entra ID with a client secret and the Web redirect URI
  `<TITO_PUBLIC_URL>/api/integrations/oauth/microsoft/callback`. Add the delegated permissions `User.Read`,
  `Mail.Read`, `Mail.Send`, `Calendars.ReadWrite` and `offline_access`. The default tenant, `common`, needs an app
  that accepts accounts in any organizational directory. For an app limited to your organization, set
  `TITO_MICROSOFT_TENANT` to your tenant ID. Emails sent through Microsoft 365 can be at most about 3 MB, including
  attachments.
- **IMAP mailboxes** need no server configuration. People enter their IMAP server, and optionally an SMTP server to
  send email, and titoForce signs in to both before saving. Unless `TITO_ALLOW_PRIVATE_NETWORK` is set, passwords are
  only sent over TLS, and only the standard mail ports are allowed: 143 and 993 for IMAP, and 25, 465, 587 and 2525
  for SMTP.
- **Twilio**: point the "A call comes in" webhook of a voice-capable number at
  `<TITO_PUBLIC_URL>/api/telephony/twilio/voice` (HTTP POST). Twilio signs its requests over this URL, so
  `TITO_PUBLIC_URL` must match the address configured in Twilio exactly.
  - Click to call rings the person's own phone. Once they press 1, Twilio calls the customer from the company number.
  - Calls to the company number ring the owner of the caller's record. Unknown callers, and owners without a phone
    number, fall back to the first administrator.
  - If voicemail answers a forwarded call, the call is logged as answered.
- **Calendar links** list a person's meetings, calls and tasks from 90 days back to a year ahead. Calendar apps
  refresh subscriptions on their own schedule, often only every few hours.

### PostgreSQL

SQLite (built into Node.js) is the default. For PostgreSQL, set `TITO_DATABASE_URL=postgres://…`. The schema is
created on first start, and the same migrations run on both databases. On PostgreSQL, `npm run db:reset` drops every
titoForce table and organization schema, so it only runs when confirmed: `npm run db:reset -- --yes`.

## Mobile apps

**Installable web app.** Production builds (`npm run build`) include a web app manifest and a service worker, so
browsers can install titoForce: _Install app_ in Chrome and Edge, or _Share_ → _Add to Home Screen_ in Safari on iOS.
The service worker caches the app itself, never API data.

**iOS and Android apps.** `apps/mobile` packages the web app with [Capacitor](https://capacitorjs.com). The native
projects are generated on your machine rather than committed. Building them needs Android Studio, or Xcode on macOS.

```bash
npm run build              # in the repository root: build the web app
cd apps/mobile
npx cap add android        # once (or: npx cap add ios)
npm run assets             # app icons and splash screens from apps/mobile/assets
npm run sync               # after each change to the web app: rebuild it and copy it into the native projects
npm run android            # open the project in Android Studio (or: npm run ios, for Xcode)
```

Before publishing your own build, change `appId` and `appName` in `apps/mobile/capacitor.config.json`.

On first launch, the app asks for the server's address, then shows the usual sign-in page. The server must:

- use **HTTPS** with a trusted certificate, because iOS and Android block plain HTTP by default;
- allow the apps' origins: `TITO_CORS_ORIGINS=capacitor://localhost,https://localhost` (iOS, Android).

The apps send bearer tokens instead of cookies, and keep a separate session for each organization. Single sign-on is
not available in the apps yet: people sign in with their password, and their two-factor code if they use one.

## Architecture

```
apps/
  server/   Fastify API (Node.js, native TypeScript)
    src/db/          SQLite and PostgreSQL adapters, schema and versioned migrations
    src/tenancy/     organizations and sandboxes: a database for each, copies and deployments
    src/routes/      HTTP API routes, and the WebSocket for real-time updates
    src/platform/    metadata, records, query builder, users and roles, sharing rules, two-factor
                     authentication, single sign-on (OIDC, SAML), list views, page layouts, translations,
                     CSV import, notifications, real-time updates
    src/automation/  automation engine, actions, approval processes
    src/analytics/   reports, dashboards
    src/ai/          agent runtime, tools, providers (OpenAI-compatible, Anthropic), offline rules engine
    src/modules/     lead conversion, forecast, org chart, web forms
    src/integrations/ email (Gmail, Microsoft Graph, IMAP/SMTP), calendar sync and links, Twilio calls, files
    src/seed/        standard objects, roles, apps, agents and the demo company
    src/i18n/        built-in translations of the standard objects and apps
    src/cli/         database reset (`npm run db:reset`) and organizations (`npm run orgs`)
  web/      React 19, Vite, Tailwind CSS 4, TanStack Query, Recharts; interface text in src/i18n/messages/
  mobile/   Capacitor project for the iOS and Android apps
packages/
  shared/   types and pure logic shared by server and web (formulas, filters, validation)
scripts/    development runner (`npm run dev`)
e2e/        Playwright end-to-end tests
```

- **Records** are stored generically. A `records` table holds a JSON document per record (`JSONB` on PostgreSQL),
  and object and field definitions live in metadata tables.
  - The query builder compiles filters, sorting, search and aggregates into SQL for each database dialect.
  - Formula and roll-up fields are calculated by the platform.
- **Every write goes through one service.** People, automations, approvals and agents all use it, so validation,
  security, field history, automations and timeline entries apply the same way everywhere.
  - An update can name the version it started from (`expectedUpdatedAt`). If someone has changed the same fields
    since, it is refused with their changes; changes to other fields go through.
  - After each change, the server tells the connected users who can read the record, sending only its ID. Their
    browsers then reload what they show.
- **Each organization has its own database.** On SQLite it is a file in a folder next to the main database
  (`titoforce-orgs/` for `titoforce.db`); on PostgreSQL, a schema in the same database.
  - The default organization uses `TITO_DATABASE_URL` itself, which also lists the other organizations.
  - A request's organization comes from an `/org/<ID>` path prefix, the `X-Tito-Org` header or `org` query
    parameter, its subdomain (with `TITO_BASE_DOMAIN`), or its bearer token. Databases unused for 10 minutes are
    closed and reopened on the next request.
- **Agents run as background jobs.** The API returns a run ID straight away and the UI polls for the result. Runs
  are capped at a fixed number of model steps and tool calls, and automation chains have a depth limit, so agents
  and automations cannot trigger each other forever.

## Testing

```bash
npm run typecheck   # all workspaces, plus scripts and e2e
npm test            # unit and integration tests (shared + server, in-memory SQLite)
npm run i18n:check  # translations: placeholders, plural forms and no empty messages
npm run e2e         # builds the web app, then runs Playwright against a fresh demo database
```

- **Translations**: the typecheck makes sure every language has the same messages as English (in
  `apps/web/src/i18n/messages/`). `npm run i18n:check` checks what types cannot.
- **Browsers**: end-to-end tests need a browser. Install one with `npx playwright install chromium`, or set
  `PW_CHANNEL=chrome` to use an installed Google Chrome. Named screenshots of key screens are written to
  `e2e/screenshots/`.
- **PostgreSQL**: to run the server tests or the end-to-end tests against PostgreSQL, set
  `TITO_TEST_DATABASE_URL=postgres://…` or `E2E_DATABASE_URL=postgres://…`. Tests create their own schemas and drop
  them when they finish.
- **Integrations** are tested without the real providers. Server tests replace Google, Microsoft and Twilio with a
  mocked `fetch`, and mail servers with fakes. End-to-end tests use a local SMTP relay, a local calendar server and
  webhooks signed like Twilio's (`e2e/fakes.ts`).
- **CI**: GitHub Actions runs typechecks, the translation check and tests on Node 24 and 26, the server tests on
  PostgreSQL 17, and the Playwright suite. Screenshots and the Playwright report are uploaded as artifacts.

## Security notes

- **Disable demo data in production.** Demo users share a well-known password. The demo company is only loaded
  automatically when `NODE_ENV` is not `production`; set `TITO_SEED_DEMO=false` for any real deployment.
- **Sessions** last 7 days and use HttpOnly, SameSite=Lax cookies, which are Secure in production. API clients can
  sign in with `"issueToken": true` and send the returned token as `Authorization: Bearer <token>`.
- **Two-factor authentication** uses time-based codes (TOTP) from an authenticator app, and 10 single-use recovery
  codes. When a role requires it, its users set it up at their next password sign-in. Turning it on, in settings or
  while signing in, signs the user out everywhere else. Changing a password or deactivating a user ends sign-ins that
  are still waiting for a code. Administrators can reset it for a user who lost their device.
- **Single sign-on**:
  - **Linking accounts:** the first sign-in through a provider links to the user with the same email address,
    including administrators. Only connect identity providers you trust to verify email addresses. Set _Allowed
    domains_ to limit which addresses a provider accepts.
  - **Two-factor authentication** for single sign-on users is up to the identity provider; titoForce does not ask for
    its own second factor. Users created on first sign-in have no password.
  - **Sign-ins must start in titoForce.** SAML sign-ins started at the identity provider are not accepted, and
    signing out does not sign out of the identity provider.
  - **Public address:** set `TITO_PUBLIC_URL` when titoForce runs behind a proxy, so the addresses registered with the
    identity provider match. Each organization, sandboxes included, has its own addresses (see
    [Organizations](#organizations)).
- **Field permissions and sharing** apply everywhere records are read or changed: the API, search, reports, list
  views, related lists, exports and agents. Roles with Setup access ignore field permissions. Changes to roles,
  objects and fields are rejected when they would show a role a hidden value through a record name, a formula or a
  roll-up (including the roll-up's filter and relationship); sensitive fields count as hidden for roles that cannot
  view them. Sharing never grants delete access, edit access also needs the role's own edit permission, and only the
  owner, or a role that can read and edit all records of the object, can change a record's owner.
- **Secrets at rest:** set `TITO_SECRET_KEY` to encrypt two-factor secrets and SSO client secrets in the database.
  Without it they are stored unencrypted, and a production server logs a warning at startup.
- **Organizations are separated by database.** Users, sessions and records live in each organization's own
  database, so a session only works in the organization where it was created.
- **Sign-up is off by default.** With `TITO_ALLOW_SIGNUP=true`, anyone who can reach the server can create an
  organization, and with it a database. Sign-ups are limited to 10 per client IP per hour.
- **Sandboxes copy production's users, including their password hashes, two-factor secrets and single sign-on
  identities**, and _Full copy_ sandboxes copy every record too. Only administrators can create them, but anyone who
  could sign in to production when a sandbox was copied can sign in to it, with the password they had then.
  - Connected mailboxes and calendars, and calendar links, are not copied, so a sandbox never syncs or sends
    anyone's email.
  - Automations run in sandboxes as they do in production, webhook actions included. Change webhook URLs in a
    sandbox when its tests must not reach production systems.
- **Cross-origin requests**, from the mobile apps for example, are only allowed from the origins in
  `TITO_CORS_ORIGINS`, and only with bearer tokens: the server never allows cookies cross-origin.
- **Rate limits** are kept in memory by each server process:
  - Sign-in: 10 failures per account and 50 per client IP in 15 minutes.
  - Two-factor codes, and passwords that confirm two-factor changes: 5 failures per user in 15 minutes.
  - Password changes: 10 failures per user in 15 minutes.
  - Agent chat: 30 messages per user per minute.
  - Public web forms: 10 submissions per client IP per form per minute.
- **Behind a reverse proxy**, set `TITO_TRUST_PROXY=true` only when direct server access is blocked and trusted
  proxies overwrite client-supplied forwarding headers; otherwise clients could fake their IP address.
- **Public web forms** accept submissions without signing in. Only active forms accept them, and a submission can only
  fill in the fields its form lists.
- **Webhook actions can call any HTTP(S) URL**, including internal addresses. Only give the _Manage automations_
  permission to people you trust.
- **When an LLM provider is configured**, prompts that include CRM data are sent to that provider. Use the offline
  engine, or a self-hosted OpenAI-compatible model, if data must stay on your network.
- **Connected accounts**: OAuth tokens, mailbox passwords and subscribed calendar addresses are encrypted with
  AES-256-GCM, using a key derived from `TITO_SECRET_KEY`. The generated key used without it outside production sits
  in the same database, so it does not protect a copied database.
- **Mail servers and calendar addresses** that resolve to private, loopback, link-local or other reserved addresses
  are refused, including redirect targets, so people cannot use titoForce to reach internal services.
  `TITO_ALLOW_PRIVATE_NETWORK` lifts this check; do not set it in production.
- **Twilio webhooks** are only accepted with a valid Twilio signature.
- **Calendar links** contain a secret token and work without signing in: anyone with a link can see that person's
  schedule. People can replace or turn off their link in My settings.
- **Files** follow record permissions: people see the files of records they can read, and upload or delete files on
  records they can edit. Files are stored in the database.

## What is not there yet

titoForce covers the core of each product area but none of these products in full. Notable gaps:

- **Lead conversion recovery**: if the server stops during conversion, its database claim remains. Before deleting the
  corresponding row from `lead_conversion_claims`, check the lead and any partially created records.
- **Integrations**: Twilio is the only telephony provider, and there is no SMS. Email has no templates, open or click
  tracking, or shared team inboxes. Files are stored in the database rather than in object storage such as S3.
- **Sales and finance**: multi-currency, territories, CPQ pricing rules, invoicing.
- **Marketing**: email marketing campaigns and journeys.
- **HR**: payroll, benefits and compensation planning.
- **Security**: single logout, SCIM user provisioning, passkeys, and sharing with individual users or groups.
- **Platform**:
  - Real-time updates only reach people connected to the same server process. Running several processes would
    need a shared message bus.
  - Deployments add and update components in production but never delete them, and they cannot be undone.
  - Organizations are managed with `npm run orgs`; there is no operator console.
  - Only the default organization can use the server's SMTP relay and Twilio number. The mailboxes and calendars of
    other organizations only sync while the organization is in use (see [Organizations](#organizations)).
- **Mobile**: offline data, push notifications, app store releases, and single sign-on in the iOS and Android apps.
  The iOS and Android projects have not been built and tested on devices yet.
- **Languages**: right-to-left languages. The translations have not yet been reviewed by native speakers.

## License

[AGPL-3.0](LICENSE)

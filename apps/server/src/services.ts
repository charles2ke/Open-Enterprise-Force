import type { AwsCredentialsProvider } from './ai/providers/bedrock-auth.ts';
import { AgentService } from './ai/runtime.ts';
import { JoinedTableService } from './analytics/joined-tables.ts';
import { AnalyticsService } from './analytics/reports.ts';
import { ActionExecutor } from './automation/actions.ts';
import { ApprovalService } from './automation/approvals.ts';
import { AutomationService } from './automation/engine.ts';
import type { Config } from './config.ts';
import { type Db, openDatabase } from './db/database.ts';
import { migrate } from './db/schema.ts';
import { IntegrationService } from './integrations/index.ts';
import type { ImapFactory, TransportFactory } from './integrations/types.ts';
import { FormsService } from './modules/forms.ts';
import { FinanceService } from './modules/finance.ts';
import { HrService } from './modules/hr.ts';
import { OperationsSync } from './modules/operations.ts';
import { PostingService } from './modules/posting.ts';
import { SalesService } from './modules/sales.ts';
import { ChallengeStore } from './platform/challenges.ts';
import { MessageBus } from './platform/bus.ts';
import { EventBus, JobQueue } from './platform/events.ts';
import { assertObjectChangeAllowed } from './platform/field-security.ts';
import { GraphqlService } from './platform/graphql.ts';
import { LayoutService } from './platform/layouts.ts';
import { CurrencyService } from './platform/currency.ts';
import { MetadataService } from './platform/metadata.ts';
import { MfaService } from './platform/mfa.ts';
import { NotificationService } from './platform/notifications.ts';
import { canSeeField } from './platform/principal.ts';
import { RealtimeHub } from './platform/realtime.ts';
import { RecordService } from './platform/records.ts';
import { SecretBox } from './platform/secret-box.ts';
import { SharingService } from './platform/sharing.ts';
import { SsoService } from './platform/sso.ts';
import { TranslationService } from './platform/translations.ts';
import { UserService } from './platform/users.ts';
import { AppService, ListViewService } from './platform/views.ts';
import { upgradePaymentAutomations } from './seed/payment-status.ts';
import { DEFAULT_TENANT_ID } from './tenancy/locator.ts';

export interface Services {
  config: Config;
  /** Organization the services belong to. */
  tenantId: string;
  db: Db;
  events: EventBus;
  jobs: JobQueue;
  metadata: MetadataService;
  currency: CurrencyService;
  users: UserService;
  secrets: SecretBox;
  challenges: ChallengeStore;
  mfa: MfaService;
  sharing: SharingService;
  sso: SsoService;
  notifications: NotificationService;
  records: RecordService;
  executor: ActionExecutor;
  automations: AutomationService;
  approvals: ApprovalService;
  analytics: AnalyticsService;
  joinedTables: JoinedTableService;
  graphql: GraphqlService;
  views: ListViewService;
  apps: AppService;
  layouts: LayoutService;
  translations: TranslationService;
  sales: SalesService;
  hr: HrService;
  finance: FinanceService;
  posting: PostingService;
  forms: FormsService;
  agents: AgentService;
  integrations: IntegrationService;
  realtime: RealtimeHub;
  /** Connects the server processes of the organization. */
  bus: MessageBus;
  /** Loads configuration changed by another process. */
  reloadConfiguration(): Promise<void>;
  close(): Promise<void>;
}

export interface ServiceOptions {
  /** Used for LLM, webhook, single sign-on and integration API calls (tests inject fakes). */
  fetchImpl?: typeof fetch;
  /** AWS credentials for TITO_AI_AUTH=aws-iam instead of the default credential chain (tests inject fakes). */
  awsCredentials?: AwsCredentialsProvider;
  jobConcurrency?: number;
  /** SMTP and IMAP clients (tests inject fakes). */
  mailTransport?: TransportFactory;
  imapFactory?: ImapFactory;
  /** Organization these services belong to; its id prefixes session tokens so requests can be routed back to it. */
  tenantId?: string;
  /** An already open database (otherwise `config.databaseUrl` is opened). */
  db?: Db;
  /** PostgreSQL connection pool size. */
  poolSize?: number;
}

/** Work another process may be doing counts as interrupted after this time. */
const INTERRUPTED_AFTER_MS = 3600_000;

/** Work marked as running since before this time was interrupted; `alone`: no other process was running. */
export const interruptedBefore = (alone: boolean): string => new Date(Date.now() - (alone ? 0 : INTERRUPTED_AFTER_MS)).toISOString();

export async function createServices(config: Config, opts: ServiceOptions = {}): Promise<Services> {
  const db = opts.db ?? openDatabase(config.databaseUrl, { poolSize: opts.poolSize });
  await migrate(db);
  await upgradePaymentAutomations(db);
  const s = await buildServices(config, db, opts);
  try {
    await s.bus.start(
      {
        onMessage: (from, msg) => {
          if (msg.kind === 'config') void s.reloadConfiguration();
          else s.realtime.receive(from, msg);
        },
        onResync: () => {
          void s.reloadConfiguration();
          s.realtime.resync();
        },
      },
      (alone) => s.agents.recoverInterrupted(interruptedBefore(alone)),
    );
    if (s.bus.shared) {
      // Another process may have changed the configuration since it was loaded above.
      await s.reloadConfiguration();
      s.realtime.join();
    }
  } catch (err) {
    await s.close().catch(() => {});
    throw err;
  }
  await s.integrations.init();
  await s.posting.start();
  return s;
}

/**
 * Wires the services on an open, migrated database without starting or recovering any work. Deployments also use it
 * on a transaction, to validate configuration against what the organization will look like after the deployment.
 */
export async function buildServices(config: Config, db: Db, opts: ServiceOptions = {}): Promise<Services> {
  const events = new EventBus();
  const jobs = new JobQueue(opts.jobConcurrency ?? 2);
  const realtime = new RealtimeHub();
  const bus = new MessageBus(db);
  realtime.publish = (msg) => bus.publish(msg);
  const metadata = new MetadataService(db);
  await metadata.load();
  const secrets = new SecretBox(config.secretKey);
  const challenges = new ChallengeStore(db);
  const mfa = new MfaService(db, secrets);
  const users = new UserService(db, mfa, challenges, opts.tenantId ?? DEFAULT_TENANT_ID);
  await users.refreshFieldRestrictions();
  metadata.validateChange = async (next) => assertObjectChangeAllowed(await users.listRoles(), metadata.list(), next);
  const sharing = new SharingService(db, metadata, users);
  const sso = new SsoService(db, users, secrets, challenges);
  if (opts.fetchImpl) sso.oidc.fetchImpl = opts.fetchImpl;
  const notifications = new NotificationService(db);
  notifications.onCreated = (userId, n) => realtime.notify(userId, n);
  events.on(async (e) => realtime.recordChanged(e));
  const records = new RecordService(db, metadata, users, sharing, events);
  realtime.visibleChanges = (principal, changes, ownerRoles) => records.visibleChanges(principal, changes, ownerRoles);
  realtime.fieldVisible = (principal, object, field) => {
    const f = metadata.get(object)?.fields.find((x) => x.apiName === field);
    return !f || canSeeField(principal, object, f);
  };
  // Fields hidden from some role are kept out of the search index; re-index when that set changes.
  users.onSearchFieldsChanged = async (objects) => {
    for (const object of objects) if (metadata.get(object)) await records.reindexSearch(object);
  };
  const currency = new CurrencyService(db, metadata, users);
  const executor = new ActionExecutor(records, metadata, users, notifications, jobs);
  if (opts.fetchImpl) executor.fetchImpl = opts.fetchImpl;
  const automations = new AutomationService(db, metadata, executor, events);
  // Registers itself as the executor's approval submitter.
  const approvals = new ApprovalService(db, metadata, records, users, notifications, executor, events);
  const analytics = new AnalyticsService(db, metadata, records);
  const joinedTables = new JoinedTableService(db, metadata, records);
  const graphql = new GraphqlService(db, metadata, records, joinedTables);
  const views = new ListViewService(db, metadata);
  const apps = new AppService(db, metadata);
  const layouts = new LayoutService(db, metadata, users);
  const translations = new TranslationService(db, metadata, apps, layouts);
  /** Forgets what is derived from the configuration, and has clients load it again. */
  const configurationChanged = () => {
    translations.invalidate();
    graphql.invalidate();
    realtime.metadataChanged();
  };
  const configurationSaved = () => {
    configurationChanged();
    bus.publish({ kind: 'config' });
  };
  metadata.onChange = configurationSaved;
  apps.onChange = configurationSaved;
  layouts.onChange = configurationSaved;
  translations.onChange = configurationSaved;
  joinedTables.onChange = () => {
    graphql.invalidate();
    bus.publish({ kind: 'config' });
  };
  currency.onAutomationsChanged = () => {
    automations.invalidate();
    bus.publish({ kind: 'config' });
  };
  automations.onChange = () => bus.publish({ kind: 'config' });
  users.onRolesChanged = () => bus.publish({ kind: 'config' });
  let reloading: Promise<void> | null = null;
  let reloadAgain = false;
  const pendingSearchReindex = new Set<string>();
  const reloadConfiguration = (): Promise<void> => {
    reloadAgain = !!reloading;
    reloading ??= (async () => {
      do {
        reloadAgain = false;
        await metadata.reload();
        automations.invalidate();
        for (const object of await users.refreshFieldRestrictions()) pendingSearchReindex.add(object);
        for (const object of pendingSearchReindex) {
          if (metadata.get(object)) await records.reindexSearch(object);
          pendingSearchReindex.delete(object);
        }
        configurationChanged();
      } while (reloadAgain);
    })()
      .catch((err) => console.error('[bus] reloading the configuration failed', err))
      .finally(() => {
        reloading = null;
      });
    return reloading;
  };
  const sales = new SalesService(db, metadata, records);
  const hr = new HrService(metadata, records);
  const finance = new FinanceService(metadata, records);
  // Registers itself on the event bus.
  const operations = new OperationsSync(metadata, records, automations, events);
  currency.recalculate = async (objects) => {
    for (const object of objects) await records.recalculateObject(object, { propagateRollups: true });
    await operations.reconcilePaymentStatuses();
    // The metadata load announces rate changes before recalculation; announce again once stored roll-ups are current.
    realtime.metadataChanged();
    bus.publish({ kind: 'config' });
  };
  // After the automations, which fill in dates and statuses of the documents it posts.
  const posting = new PostingService(db, metadata, users, sharing, records, notifications, events);
  const forms = new FormsService(metadata, records);
  const agents = new AgentService(db, { records, metadata, users, approvals, notifications, sales, analytics }, jobs, config.ai, opts.fetchImpl, opts.awsCredentials);
  executor.launchAgent = (args) => agents.launchForRecord(args);
  automations.agentIds = () => agents.ids();
  const integrations = new IntegrationService(
    { db, cfg: config.integrations, metadata, records, users, notifications, jobs, events, bus, tenantId: opts.tenantId ?? DEFAULT_TENANT_ID },
    { fetchImpl: opts.fetchImpl, mailTransport: opts.mailTransport, imapFactory: opts.imapFactory, warn: (message) => console.warn(message) },
  );
  executor.connectorIds = () => integrations.connectors.messageConnectorIds();
  executor.postMessage = ({ connectorId, record, text, deleted }) => {
    const message = integrations.connectors.recordMessage(record, text);
    return integrations.connectors.post(connectorId, deleted ? { ...message, url: null } : message);
  };

  return {
    config,
    tenantId: opts.tenantId ?? DEFAULT_TENANT_ID,
    db,
    events,
    jobs,
    metadata,
    currency,
    users,
    secrets,
    challenges,
    mfa,
    sharing,
    sso,
    notifications,
    records,
    executor,
    automations,
    approvals,
    analytics,
    joinedTables,
    graphql,
    views,
    apps,
    layouts,
    translations,
    sales,
    hr,
    finance,
    posting,
    forms,
    agents,
    integrations,
    realtime,
    bus,
    reloadConfiguration,
    async close() {
      integrations.stop();
      await jobs.drain();
      await posting.stop();
      await realtime.close();
      await bus.stop();
      await reloading;
      await db.close();
    },
  };
}

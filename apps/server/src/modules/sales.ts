import type { CrmRecord, FilterGroup, RecordData, RefMap } from '@titoforce/shared';
import { type Db, parseJson } from '../db/database.ts';
import type { MetadataService } from '../platform/metadata.ts';
import { fieldAccessOf, type Principal } from '../platform/principal.ts';
import type { RecordService } from '../platform/records.ts';
import { addDays, AppError, conflict, isoDate, newId, nowIso } from '../util.ts';

export interface ConvertLeadOptions {
  createOpportunity?: boolean;
  opportunityName?: string;
  /** Attach to an existing account instead of creating one. */
  accountId?: string;
}

export interface ConvertLeadResult {
  account: CrmRecord;
  contact: CrmRecord;
  opportunity: CrmRecord | null;
  reusedAccount: boolean;
}

export interface ForecastRow {
  key: string;
  label: string;
  pipeline: number;
  bestCase: number;
  commit: number;
  weighted: number;
  closedWon: number;
  count: number;
}

const CLOSED = /closed|won|lost/i;
/** A conversion that has not created anything for this long was interrupted (each step takes well under a second). */
const STALE_CLAIM_MS = 5 * 60_000;
/** Forecasts read at most 20 pages of 500 opportunities (10,000) per window. */
const FORECAST_MAX_PAGES = 20;

export class SalesService {
  private db: Db;
  private metadata: MetadataService;
  private records: RecordService;

  constructor(db: Db, metadata: MetadataService, records: RecordService) {
    this.db = db;
    this.metadata = metadata;
    this.records = records;
  }

  /** Copies target object fields and the system owner column. With a principal, fields they cannot edit are skipped. */
  private pick(object: string, values: RecordData, principal?: Principal): RecordData {
    const def = this.metadata.require(object);
    const out: RecordData = {};
    for (const [k, v] of Object.entries(values)) {
      if (v === undefined || v === null || v === '') continue;
      const f = def.fields.find((x) => x.apiName === k);
      if (k === 'owner_id' || (f && (!principal || fieldAccessOf(principal, object, f) === 'edit'))) out[k] = v;
    }
    return out;
  }

  /** Converts a lead into an account, contact and (optionally) opportunity, like Salesforce lead conversion. */
  async convertLead(principal: Principal, leadId: string, opts: ConvertLeadOptions = {}): Promise<ConvertLeadResult> {
    await this.records.get(principal, 'lead', leadId);
    const claim = await this.claimLead(principal, leadId);
    const created: CrmRecord[] = [];
    /** Notes a new record on the claim in the transaction that creates it, so a crash leaves nothing unaccounted for. */
    const track = async (tx: Db, record?: CrmRecord) => {
      const ids = [...created, ...(record ? [record] : [])].map((r) => r.id);
      const held = await tx.run('UPDATE lead_conversion_claims SET created = ?, claimed_at = ? WHERE lead_id = ? AND token = ?', [JSON.stringify(ids), nowIso(), leadId, claim]);
      if (!held.changes) throw conflict('This conversion took too long and was cancelled');
    };
    try {
      const lead = await this.records.get(principal, 'lead', leadId);
      const f = lead.fields;
      if (String(f.status ?? '').toLowerCase() === 'converted') throw conflict('This lead has already been converted');
      let account: CrmRecord | undefined;
      let reusedAccount = false;
      if (opts.accountId) {
        account = await this.records.get(principal, 'account', opts.accountId);
        reusedAccount = true;
      } else if (f.company) {
        const existing = await this.records.query(principal, 'account', { filters: { match: 'all', rules: [{ field: 'name', op: 'eq', value: f.company }] }, pageSize: 1 });
        if (existing.records[0]) {
          account = existing.records[0];
          reusedAccount = true;
        }
      }
      if (!account) {
        account = await this.records.create(
          principal,
          'account',
          this.pick('account', {
            name: f.company || `${f.first_name ?? ''} ${f.last_name ?? ''}`.trim(),
            industry: f.industry,
            phone: f.phone,
            website: f.website,
            annual_revenue: f.annual_revenue,
            employees: f.employees,
            type: 'Prospect',
            owner_id: lead.ownerId,
          }, principal),
          { afterInsert: track },
        );
        created.push(account);
      }
      const contact = await this.records.create(
        principal,
        'contact',
        this.pick('contact', {
          first_name: f.first_name,
          last_name: f.last_name,
          email: f.email,
          phone: f.phone,
          title: f.title,
          account: account.id,
          lead_source: f.lead_source,
          owner_id: lead.ownerId,
        }, principal),
        { allowDuplicates: true, afterInsert: track },
      );
      created.push(contact);
      let opportunity: CrmRecord | null = null;
      if (opts.createOpportunity !== false) {
        const stage = this.metadata.field('opportunity', 'stage')?.options?.[0]?.value;
        opportunity = await this.records.create(
          principal,
          'opportunity',
          this.pick('opportunity', {
            name: opts.opportunityName?.trim() || `${account.name} - New Business`,
            account: account.id,
            primary_contact: contact.id,
            stage,
            amount: f.estimated_value,
            close_date: isoDate(addDays(new Date(), 30)),
            lead_source: f.lead_source,
            owner_id: lead.ownerId,
          }, principal),
          { afterInsert: track },
        );
        created.push(opportunity);
      }
      const conversion = this.pick('lead', { status: 'Converted', converted_account: account.id, converted_contact: contact.id, converted_opportunity: opportunity?.id });
      await this.records.update(
        principal,
        'lead',
        lead.id,
        conversion,
        {
          expectedUpdatedAt: lead.updatedAt,
          beforeUpdate: async (tx) => {
            await track(tx);
            const latest = await this.records.getRaw(lead.id, tx);
            if (!latest || String(latest.fields.status ?? '').toLowerCase() === 'converted') throw conflict('This lead has already been converted');
          },
        },
      );
      await this.db.run('DELETE FROM lead_conversion_claims WHERE lead_id = ? AND token = ?', [leadId, claim]);
      return { account, contact, opportunity, reusedAccount };
    } catch (err) {
      // Partial records may have been edited or referenced, so leave them and their claim for recovery.
      await this.db.run('DELETE FROM lead_conversion_claims WHERE lead_id = ? AND token = ? AND (created IS NULL OR created = ?)', [leadId, claim, '[]']);
      await this.db.run('UPDATE lead_conversion_claims SET claimed_at = NULL WHERE lead_id = ? AND token = ?', [leadId, claim]);
      throw err;
    }
  }

  /**
   * Reserves the lead for one conversion and returns its token. A claim that has not moved for a while belongs to a
   * server that stopped. Preserve its partial records if they still exist: they may have been edited or referenced.
   */
  private async claimLead(principal: Principal, leadId: string): Promise<string> {
    const token = newId('cnv');
    const claimed = await this.db.run('INSERT INTO lead_conversion_claims (lead_id, token, claimed_at, created) VALUES (?, ?, ?, ?) ON CONFLICT (lead_id) DO NOTHING', [leadId, token, nowIso(), '[]']);
    if (claimed.changes) return token;
    const stale = await this.db.get<{ token: string | null; claimed_at: string | null; created: unknown }>('SELECT token, claimed_at, created FROM lead_conversion_claims WHERE lead_id = ? AND (claimed_at IS NULL OR claimed_at < ?)', [
      leadId,
      new Date(Date.now() - STALE_CLAIM_MS).toISOString(),
    ]);
    // Only one caller takes over, and an old conversion cannot finish after its token has changed.
    const taken =
      stale &&
      (await this.db.run(
        `UPDATE lead_conversion_claims SET token = ?, claimed_at = ? WHERE lead_id = ? AND ${stale.token === null ? 'token IS NULL' : 'token = ?'} AND ${stale.claimed_at === null ? 'claimed_at IS NULL' : 'claimed_at = ?'}`,
        [
          token,
          nowIso(),
          leadId,
          ...(stale.token === null ? [] : [stale.token]),
          ...(stale.claimed_at === null ? [] : [stale.claimed_at]),
        ],
      ));
    if (!stale || !taken?.changes) throw conflict('This lead is already being converted');
    try {
      const lead = await this.records.getRaw(leadId);
      if (String(lead?.fields.status ?? '').toLowerCase() !== 'converted') {
        // Legacy claims have no recovery list; their partial records cannot be inferred safely.
        if (stale.created == null) throw conflict('A previous conversion has no recovery list and must be reconciled before retrying');
        const ids = parseJson<unknown>(stale.created, null);
        if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) throw conflict('A previous conversion has an invalid recovery list');
        const recordIds: string[] = [];
        let hasLeftovers = false;
        for (const id of ids) {
          const record = await this.records.getRaw(id);
          if (!record) continue;
          hasLeftovers = true;
          try {
            recordIds.push((await this.records.get(principal, null, id)).id);
          } catch (err) {
            if (!(err instanceof AppError && (err.status === 403 || err.status === 404))) throw err;
          }
        }
        if (hasLeftovers) throw new AppError(409, 'conflict', 'A previous conversion left records that must be reviewed before retrying', { recordIds });
      }
      await this.db.run('UPDATE lead_conversion_claims SET created = ? WHERE lead_id = ? AND token = ?', ['[]', leadId, token]);
    } catch (err) {
      // Keep the list of records to remove, for the next attempt.
      await this.db.run('UPDATE lead_conversion_claims SET claimed_at = NULL WHERE lead_id = ? AND token = ?', [leadId, token]);
      throw err;
    }
    return token;
  }

  /** Pipeline forecast grouped by close month or owner, from the opportunities the principal can read. */
  async forecast(principal: Principal, opts: { groupBy?: 'month' | 'owner'; months?: number } = {}): Promise<{ rows: ForecastRow[]; totals: ForecastRow | null; truncated: boolean; matchingCount: number }> {
    const def = this.metadata.require('opportunity');
    const months = Math.min(Math.max(opts.months ?? 6, 1), 24);
    const start = new Date();
    const from = `${start.toISOString().slice(0, 7)}-01`;
    const endDate = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 0));
    const filters: FilterGroup = {
      match: 'all',
      rules: [
        { field: 'close_date', op: 'gte', value: from },
        { field: 'close_date', op: 'lte', value: isoDate(endDate) },
      ],
    };
    const opportunities: CrmRecord[] = [];
    let refs: RefMap = {};
    let matchingCount = 0;
    for (let page = 1; page <= FORECAST_MAX_PAGES; page++) {
      const res = await this.records.query(principal, 'opportunity', { filters, page, pageSize: 500 });
      matchingCount = res.total;
      opportunities.push(...res.records);
      refs = { ...refs, ...res.refs };
      if (!res.records.length || page * 500 >= res.total) break;
    }
    const rows = new Map<string, ForecastRow>();
    const groupBy = opts.groupBy ?? 'month';
    if (groupBy === 'month') {
      for (let i = 0; i < months; i++) {
        const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
        const key = d.toISOString().slice(0, 7);
        rows.set(key, { key, label: d.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }), pipeline: 0, bestCase: 0, commit: 0, weighted: 0, closedWon: 0, count: 0 });
      }
    }
    const totals: ForecastRow = { key: 'total', label: 'Total', pipeline: 0, bestCase: 0, commit: 0, weighted: 0, closedWon: 0, count: 0 };
    const hasCategory = def.fields.some((x) => x.apiName === 'forecast_category');
    let currencyUnavailable = false;
    for (const r of opportunities) {
      if (this.metadata.currencies?.enabled === true && (!r.currency || !Number.isFinite(r.currency.rate) || r.currency.rate <= 0)) {
        currencyUnavailable = true;
        continue;
      }
      const amount = Number(r.fields.amount ?? 0) * (r.currency?.rate ?? 1);
      const stage = String(r.fields.stage ?? '');
      const probability = Number(r.fields.probability ?? 0);
      const category = hasCategory ? String(r.fields.forecast_category ?? '') : '';
      const key = groupBy === 'month' ? String(r.fields.close_date ?? '').slice(0, 7) : (r.ownerId ?? 'none');
      if (!rows.has(key)) {
        const label = groupBy === 'owner' ? (r.ownerId ? (refs[r.ownerId]?.name ?? 'Unknown') : 'Unassigned') : key;
        rows.set(key, { key, label, pipeline: 0, bestCase: 0, commit: 0, weighted: 0, closedWon: 0, count: 0 });
      }
      for (const row of [rows.get(key)!, totals]) {
        row.count++;
        if (/won/i.test(stage)) row.closedWon += amount;
        else if (!CLOSED.test(stage)) {
          row.pipeline += amount;
          row.weighted += (amount * probability) / 100;
          if (category === 'Commit' || probability >= 75) row.commit += amount;
          if (category === 'Best Case' || category === 'Commit' || probability >= 50) row.bestCase += amount;
        }
      }
    }
    const cents = (n: number) => Math.round(n * 100) / 100;
    const round = (row: ForecastRow) => ({
      ...row,
      pipeline: cents(row.pipeline),
      bestCase: cents(row.bestCase),
      commit: cents(row.commit),
      weighted: cents(row.weighted),
      closedWon: cents(row.closedWon),
    });
    if (currencyUnavailable) return { rows: [], totals: null, truncated: opportunities.length < matchingCount, matchingCount };
    return { rows: [...rows.values()].map(round), totals: round(totals), truncated: opportunities.length < matchingCount, matchingCount };
  }
}

import { isDeepStrictEqual } from 'node:util';
import {
  BASE_RATE_DATE,
  CURRENCY_DOCUMENTS,
  CURRENCY_FIELD,
  CURRENCY_LINES,
  type CrmRecord,
  type CurrencyInput,
  type CurrencyRate,
  type CurrencySettings,
  type CurrencyStatus,
  DEFAULT_CURRENCY,
  type FieldDef,
  numberFormat,
  PALETTE,
} from '@titoforce/shared';
import { SEEDED_CURRENCY_AUTOMATIONS } from '../automation/seeded-currency-automations.ts';
import type { AutomationInput } from '../automation/engine.ts';
import { type Db, jsonText, parseJson } from '../db/database.ts';
import { badRequest, conflict } from '../util.ts';
import { fieldSecurityProblems, firstNewProblem } from './field-security.ts';
import { MetadataService } from './metadata.ts';
import { lockDeploymentRecords } from './record-locks.ts';
import type { UserService } from './users.ts';

const SETTING = 'currency';
const KNOWN = new Set(Intl.supportedValuesOf('currency'));

/** The currency settings and rates, loaded with the object definitions. */
export interface Currencies extends CurrencySettings {
  rates: CurrencyRate[];
}

export async function loadCurrencies(db: Db): Promise<Currencies> {
  const row = await db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [SETTING]);
  const rates = await db.all<{ currency: string; start_date: string; rate: number }>('SELECT currency, start_date, rate FROM currency_rates ORDER BY currency, start_date');
  return {
    ...DEFAULT_CURRENCY,
    ...parseJson<Partial<CurrencySettings>>(row?.value, {}),
    rates: rates.map((r) => ({ currency: r.currency, startDate: r.start_date, rate: Number(r.rate) })),
  };
}

/** What one unit of a currency is worth in the corporate currency on a date. */
export function rateOn(c: Pick<Currencies, 'rates'>, currency: string | null | undefined, date: string): number {
  let rate = 1;
  // Rates are in date order.
  for (const r of c.rates) if (r.currency === currency && r.startDate <= date) rate = r.rate;
  return rate;
}

/** The document object holding the currency of an object's amounts, while the organization uses several currencies. */
export function currencyDocument(metadata: MetadataService, object: string): string | null {
  if (!metadata.currencies.enabled) return null;
  const document = object in CURRENCY_DOCUMENTS ? object : CURRENCY_LINES[object];
  if (!document) return null;
  const field = metadata.field(document, CURRENCY_FIELD);
  return field && !field.isCustom && !metadata.get(object)?.isCustom ? document : null;
}

export const isAmount = (f: FieldDef): boolean => numberFormat(f) === 'currency';

/** The date whose rate converts a document. */
export function currencyDate(document: string, rec: Pick<CrmRecord, 'fields' | 'createdAt'>): string {
  const field = CURRENCY_DOCUMENTS[document]?.date;
  const value = field ? rec.fields[field] : null;
  return (typeof value === 'string' && value ? value : rec.createdAt).slice(0, 10);
}

export function currencyOf(c: Pick<Currencies, 'corporate'>, rec: Pick<CrmRecord, 'fields'> | undefined): string {
  const code = rec?.fields[CURRENCY_FIELD];
  return typeof code === 'string' && code ? code : c.corporate;
}

/** SQL for the currency (null: corporate) and date of the document that `table`, a row of the object, belongs to. */
function documentSql(db: Pick<Db, 'dialect'>, object: string, document: string, table: string, pick: (code: string, date: string) => string): string {
  const inner = object === document ? table : 'currency_doc';
  const dateField = CURRENCY_DOCUMENTS[document]!.date;
  const created = `substr(${inner}.created_at, 1, 10)`;
  const date = dateField ? `COALESCE(NULLIF(substr(${jsonText(db, dateField, `${inner}.data`)}, 1, 10), ''), ${created})` : created;
  const picked = pick(jsonText(db, CURRENCY_FIELD, `${inner}.data`), date);
  if (object === document) return picked;
  return `(SELECT ${picked} FROM records currency_doc WHERE currency_doc.id = ${jsonText(db, document, `${table}.data`)})`;
}

const rateSql = (code: string, date: string): string =>
  `(SELECT cr.rate FROM currency_rates cr WHERE cr.currency = ${code} AND cr.start_date <= ${date} ORDER BY cr.start_date DESC LIMIT 1)`;

/** An amount of the object's rows in the corporate currency, at the rate of each document's date. */
export function corporateSql(db: Pick<Db, 'dialect'>, metadata: MetadataService, object: string, field: FieldDef, expr: string, table = 'records'): string {
  const document = currencyDocument(metadata, object);
  if (!document || !isAmount(field)) return expr;
  return `(${expr} * COALESCE(${documentSql(db, object, document, table, rateSql)}, 1))`;
}

/** An amount of child rows in the currency `target` of the record they are added up on. */
export function inCurrencySql(
  db: Pick<Db, 'dialect'>,
  metadata: MetadataService,
  object: string,
  field: FieldDef,
  expr: string,
  target: string,
): string {
  const document = currencyDocument(metadata, object);
  if (!isAmount(field) || !metadata.currencies.enabled) return expr;
  if (!/^[A-Z]{3}$/.test(target)) throw badRequest(`Invalid currency ${target}`);
  const { corporate } = metadata.currencies;
  if (!document && target === corporate) return expr;
  if (!document) return `(${expr} / COALESCE(${rateSql(`'${target}'`, 'substr(records.created_at, 1, 10)')}, 1))`;
  const code = `COALESCE(NULLIF(${documentSql(db, object, document, 'records', (c) => c)}, ''), '${corporate}')`;
  const rate = documentSql(db, object, document, 'records', rateSql);
  const targetRate = documentSql(db, object, document, 'records', (_, date) => rateSql(`'${target}'`, date));
  // Amounts already in the currency are not converted there and back.
  return `(CASE WHEN ${code} = '${target}' THEN ${expr} ELSE ${expr} * COALESCE(${rate}, 1) / COALESCE(${targetRate}, 1) END)`;
}

export const currencyField = (active: string[]): FieldDef => ({
  apiName: CURRENCY_FIELD,
  label: 'Currency',
  type: 'picklist',
  isCustom: false,
  helpText: 'Empty: the corporate currency.',
  options: active.map((value, i) => ({ value, label: value, color: PALETTE[i % PALETTE.length] })),
});

/**
 * Turns on several currencies and maintains their rates. The corporate currency is the one reports and the ledger use;
 * a document without a currency is in it, so amounts entered before mean the same as they did.
 */
export class CurrencyService {
  private db: Db;
  private metadata: MetadataService;
  private users: UserService;
  /** Called after seeded automations were changed. */
  onAutomationsChanged: (() => void) | null = null;
  /** Called after rates changed, with the objects whose roll-ups convert amounts. */
  recalculate: ((objects: string[]) => Promise<void>) | null = null;

  constructor(db: Db, metadata: MetadataService, users: UserService) {
    this.db = db;
    this.metadata = metadata;
    this.users = users;
  }

  settings(): CurrencySettings {
    const { corporate, active, enabled } = this.metadata.currencies;
    return { corporate, active, enabled };
  }

  status(): CurrencyStatus {
    return { ...this.settings(), rates: this.metadata.currencies.rates };
  }

  /** Changes the corporate currency (while it is the only one) and adds currencies. */
  async configure(input: CurrencyInput): Promise<CurrencyStatus> {
    await this.db.transaction(async (tx) => {
      await lockDeploymentRecords(tx, true);
      await this.lockConfiguration(tx);
      const metadata = new MetadataService(tx);
      await metadata.load();
      const { rates: _, ...settings } = metadata.currencies;
      const previous = { ...settings };
      const corporate = input.corporate ?? settings.corporate;
      this.assertKnown(corporate);
      if (corporate !== settings.corporate) {
        if (settings.enabled) throw conflict('The corporate currency cannot change once documents have currencies of their own');
        settings.corporate = corporate;
        settings.active = [corporate];
      }
      const add = input.add ?? [];
      for (const { currency, rate } of add) {
        this.assertKnown(currency);
        if (settings.active.includes(currency)) throw badRequest(`${currency} is already in use`);
        settings.active = [...settings.active, currency];
        await this.saveRate(tx, { currency, startDate: BASE_RATE_DATE, rate });
      }
      const enabling = !settings.enabled && add.length > 0;
      if (enabling) await this.assertEnableAllowed(tx, metadata, settings.active);
      if (add.length) settings.enabled = true;
      await tx.run('UPDATE settings SET value = ? WHERE key = ?', [JSON.stringify(settings), SETTING]);
      if (!add.length) {
        if (corporate !== previous.corporate) await this.updateAutomations(tx, previous, settings);
        return;
      }
      for (const object of Object.keys(CURRENCY_DOCUMENTS)) {
        const def = metadata.get(object);
        if (!def || def.isCustom) continue;
        const existing = def.fields.find((f) => f.apiName === CURRENCY_FIELD);
        if (existing?.isCustom) throw conflict(`${def.label} already has a custom field "${CURRENCY_FIELD}". Delete it first.`);
        const field = { ...currencyField(settings.active), sortOrder: existing?.sortOrder ?? def.fields.length };
        const fields = existing ? def.fields.map((f) => (f === existing ? { ...f, options: field.options } : f)) : [...def.fields, field];
        await metadata.saveObject({ ...def, fields });
      }
      if (enabling) await this.updateAutomations(tx, previous, settings);
    });
    await this.metadata.load();
    await this.users.refreshFieldRestrictions();
    this.onAutomationsChanged?.();
    return this.status();
  }

  /** Serializes role-permission checks with currency configuration changes. */
  async lockConfiguration(tx: Db): Promise<void> {
    await tx.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = settings.value', [SETTING, JSON.stringify(DEFAULT_CURRENCY)]);
  }

  private async assertEnableAllowed(tx: Db, metadata: MetadataService, active: string[]): Promise<void> {
    const before = metadata.list();
    const after = before.map((def) => {
      if (!Object.hasOwn(CURRENCY_DOCUMENTS, def.apiName) || def.isCustom) return def;
      const existing = def.fields.find((f) => f.apiName === CURRENCY_FIELD);
      if (existing?.isCustom) throw conflict(`${def.label} already has a custom field "${CURRENCY_FIELD}". Delete it first.`);
      const field = { ...currencyField(active), sortOrder: existing?.sortOrder ?? def.fields.length };
      return {
        ...def,
        fields: existing
          ? def.fields.map((f) => (f === existing ? { ...f, options: field.options } : f))
          : [...def.fields, field],
      };
    });
    for (const role of await this.users.listRoles(tx)) {
      const ref = `the ${role.name} role`;
      const problem = firstNewProblem(
        fieldSecurityProblems(before, role.permissions, ref),
        fieldSecurityProblems(after, role.permissions, ref),
      );
      if (problem) throw badRequest(problem.message);
    }
  }

  async setRate(rate: CurrencyRate): Promise<CurrencyStatus> {
    const { active, corporate } = this.metadata.currencies;
    if (rate.currency === corporate) throw badRequest('The corporate currency always has the rate 1');
    if (!active.includes(rate.currency)) throw badRequest(`${rate.currency} is not in use`);
    await this.saveRate(this.db, rate);
    return this.ratesChanged();
  }

  async deleteRate(currency: string, startDate: string): Promise<CurrencyStatus> {
    if (startDate === BASE_RATE_DATE) throw badRequest('The first rate can be changed but not deleted');
    await this.db.run('DELETE FROM currency_rates WHERE currency = ? AND start_date = ?', [currency, startDate]);
    return this.ratesChanged();
  }

  private async ratesChanged(): Promise<CurrencyStatus> {
    await this.metadata.load();
    const objects = this.metadata
      .list()
      .filter((def) => def.fields.some((f) => f.rollup && (currencyDocument(this.metadata, def.apiName) || currencyDocument(this.metadata, f.rollup.childObject))))
      .map((def) => def.apiName);
    // Documents first: other objects may add up their recalculated amounts.
    objects.sort((a, b) => Number(b in CURRENCY_DOCUMENTS) - Number(a in CURRENCY_DOCUMENTS));
    await this.recalculate?.(objects);
    return this.status();
  }

  private assertKnown(currency: string): void {
    if (!/^[A-Z]{3}$/.test(currency) || !KNOWN.has(currency)) throw badRequest(`"${currency}" is not a known currency`);
  }

  private async saveRate(db: Db, { currency, startDate, rate }: CurrencyRate): Promise<void> {
    if (!(rate > 0) || !Number.isFinite(rate)) throw badRequest('A rate must be greater than zero');
    await db.run('INSERT INTO currency_rates (currency, start_date, rate) VALUES (?, ?, ?) ON CONFLICT (currency, start_date) DO UPDATE SET rate = excluded.rate', [currency, startDate, rate]);
  }

  /** Reconstructs only managed variants; customized definitions are never rewritten. */
  private currencyAutomation(seeded: AutomationInput, settings: CurrencySettings): AutomationInput {
    const dollar = "CONCAT('$', TEXT(";
    const replacement = settings.enabled
      ? `CONCAT(BLANKVALUE(record.currency_code, '${settings.corporate}'), ' ', TEXT(`
      : `CONCAT('${settings.corporate}', ' ', TEXT(`;
    const result = structuredClone(seeded);
    for (const action of result.actions) {
      if (action.type !== 'notify') continue;
      action.title = action.title.replaceAll(dollar, replacement);
      if (action.body !== undefined) action.body = action.body.replaceAll(dollar, replacement);
    }
    return result;
  }

  /** Keeps unmodified seeded notifications in the corporate or document currency. */
  private async updateAutomations(tx: Db, previous: CurrencySettings, settings: CurrencySettings): Promise<void> {
    const rows = await tx.all<{ id: string; object_api_name: string; definition: unknown }>('SELECT id, object_api_name, definition FROM automations');
    for (const row of rows) {
      const definition = parseJson<Record<string, unknown>>(row.definition, {});
      const seeded = Object.values(SEEDED_CURRENCY_AUTOMATIONS).find((a) => a.object === row.object_api_name && a.name === definition.name);
      if (!seeded || (!isDeepStrictEqual(definition, seeded) && !isDeepStrictEqual(definition, this.currencyAutomation(seeded, previous)))) continue;
      const next = this.currencyAutomation(seeded, settings);
      if (isDeepStrictEqual(definition, next)) continue;
      const original = typeof row.definition === 'string' ? row.definition : JSON.stringify(row.definition);
      if (original === undefined) continue;
      await tx.run('UPDATE automations SET definition = ? WHERE id = ? AND definition = ?', [JSON.stringify(next), row.id, original]);
    }
  }
}

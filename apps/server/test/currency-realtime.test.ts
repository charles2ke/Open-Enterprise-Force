import type { RealtimeServerMessage } from '@titoforce/shared';
import { afterAll, describe, expect, it } from 'vitest';
import type { RealtimeConnection } from '../src/platform/realtime.ts';
import type { Services } from '../src/services.ts';
import { createTestServices, demoUser, principal } from './helpers.ts';

describe('currency rate realtime updates', () => {
  let services: Services | undefined;

  afterAll(async () => services?.close());

  it('announces stored roll-ups again after rate recalculation completes', async () => {
    services = await createTestServices();
    const admin = await principal(services, 'admin');
    await services.currency.configure({ add: [{ currency: 'EUR', rate: 1.25 }] });
    await services.metadata.addField('account', {
      apiName: 'invoiced',
      label: 'Invoiced',
      type: 'rollup',
      formulaType: 'currency',
      rollup: { childObject: 'invoice', relationshipField: 'account', fn: 'sum', field: 'total' },
    });

    const account = await services.records.create(admin, 'account', { name: 'Rate-sensitive account' });
    const invoice = await services.records.create(admin, 'invoice', {
      name: 'Rate-sensitive invoice',
      account: account.id,
      status: 'Draft',
      invoice_date: '2025-03-10',
      currency_code: 'EUR',
    });
    await services.records.create(admin, 'invoice_line', { name: 'Line', invoice: invoice.id, quantity: 1, unit_price: 100 });
    await services.records.update(admin, 'invoice', invoice.id, { status: 'Sent' });
    const readTotal = async () => (await services!.records.get(admin, 'account', account.id)).fields.invoiced;
    expect(await readTotal()).toBe(125);

    const user = await demoUser(services, 'admin');
    const metadataAtRecalculation: boolean[] = [];
    let recalculationCompleted = false;
    let expectedRecalculations = 0;
    let completedRecalculations = 0;
    const conn: RealtimeConnection = {
      userId: user.id,
      name: user.name,
      avatarColor: user.avatarColor,
      principal: admin,
      send: (msg: RealtimeServerMessage) => {
        if (msg.type === 'metadata') metadataAtRecalculation.push(recalculationCompleted);
      },
      close: () => {},
    };
    const recalculate = services.currency.recalculate;
    if (!recalculate) throw new Error('Currency recalculation callback was not configured');
    const recalculateObject = services.records.recalculateObject.bind(services.records);
    services.records.recalculateObject = async (object, opts) => {
      const count = await recalculateObject(object, opts);
      completedRecalculations++;
      recalculationCompleted = completedRecalculations === expectedRecalculations;
      return count;
    };
    services.currency.recalculate = async (objects) => {
      expectedRecalculations = objects.length;
      recalculationCompleted = expectedRecalculations === 0;
      await recalculate(objects);
    };
    services.realtime.connect(conn);
    try {
      const settings = services.currency.settings();
      await services.currency.setRate({ currency: 'EUR', startDate: '2025-03-10', rate: 2 });
      expect(services.currency.settings()).toEqual(settings);
      expect(await readTotal()).toBe(200);
      expect(metadataAtRecalculation).toEqual([false, true]);
    } finally {
      services.realtime.disconnect(conn);
    }
  });
});

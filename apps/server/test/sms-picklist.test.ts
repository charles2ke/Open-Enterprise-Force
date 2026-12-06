import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { seedIfNeeded } from '../src/seed/index.ts';
import type { Services } from '../src/services.ts';
import { createTestServices, principal } from './helpers.ts';
import { FakeHttp, INTEGRATION_ENV, signIn, twilioPost } from './integration-fakes.ts';

describe('SMS activity picklist values', () => {
  const http = new FakeHttp().on('POST', /^https:\/\/api\.twilio\.com\/2010-04-01\/Accounts\/AC123\/Messages\.json$/, () => ({ sid: 'SMout', status: 'queued' }));
  let s: Services;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    s = await createTestServices({ env: INTEGRATION_ENV, fetchImpl: http.fetch });
    app = await buildApp(s);
  });
  afterAll(async () => {
    await app?.close();
    await s?.close();
  });

  it('preserves an existing mixed-case option during upgrade and uses it for outgoing and incoming messages', async () => {
    const activity = s.metadata.get('activity')!;
    const type = activity.fields.find((f) => f.apiName === 'type')!;
    await s.metadata.saveObject({
      ...activity,
      fields: activity.fields.map((f) => f === type ? { ...f, options: f.options!.map((o) => o.value === 'SMS' ? { ...o, value: 'Sms' } : o) } : f),
    });
    await s.db.run('DELETE FROM settings WHERE key = ?', ['sms_activity_type_added']);
    await seedIfNeeded(s);
    expect(s.metadata.get('activity')!.fields.find((f) => f.apiName === 'type')!.options!.filter((o) => o.value.toLowerCase() === 'sms').map((o) => o.value)).toEqual(['Sms']);

    const james = await signIn(app, 'james');
    const contact = await s.records.create(await principal(s, 'james'), 'contact', { first_name: 'Ann', last_name: 'Customer', mobile: '+14155550123' });
    const sent = await james('POST', '/api/sms', { recordId: contact.id, to: '+14155550123', body: 'Hello' });
    expect(sent.statusCode).toBe(201);
    const outgoing = await james('GET', `/api/records/activity/${sent.json().activityId}`);
    expect(outgoing.json().record.fields.type).toBe('Sms');

    const reply = await twilioPost(app, '/api/telephony/twilio/sms', { AccountSid: 'AC123', MessageSid: 'SMin', From: '+14155550123', To: INTEGRATION_ENV.TITO_TWILIO_NUMBER, Body: 'Reply' });
    expect(reply.statusCode).toBe(200);
    const timeline = await james('GET', `/api/records/contact/${contact.id}/timeline`);
    expect(timeline.json().items).toEqual(expect.arrayContaining([
      expect.objectContaining({ activityType: 'Sms', body: 'Reply', sms: expect.objectContaining({ direction: 'inbound' }) }),
      expect.objectContaining({ activityType: 'Sms', body: 'Hello', sms: expect.objectContaining({ direction: 'outbound' }) }),
    ]));
  });

  it('rejects sending before contacting the provider when the option is removed', async () => {
    const activity = s.metadata.get('activity')!;
    const type = activity.fields.find((f) => f.apiName === 'type')!;
    await s.metadata.saveObject({ ...activity, fields: activity.fields.map((f) => f === type ? { ...f, options: f.options!.filter((o) => o.value.toLowerCase() !== 'sms') } : f) });
    const james = await signIn(app, 'james');
    const contact = await s.records.create(await principal(s, 'james'), 'contact', { first_name: 'Pat', last_name: 'Customer' });
    const before = http.requests.length;
    const sent = await james('POST', '/api/sms', { recordId: contact.id, to: '+14155550123', body: 'Hello' });
    expect(sent.statusCode).toBe(400);
    expect(sent.json().error.message).toContain('add "SMS"');
    expect(http.requests).toHaveLength(before);
  });
});

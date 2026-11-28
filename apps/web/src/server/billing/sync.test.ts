// @vitest-environment node
import Stripe from 'stripe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLANS } from '@northledger/domain/billing';
import { ApiProblem } from '../api/problem';
import { planForPriceId } from './config';
import {
  stripeGateway,
  routeEvent,
  type StripeGateway,
  type SubscriptionSnapshot,
} from './gateway';
import { handleStripeWebhook, type WorkflowCall } from './sync';
import { decide, toEntitlements } from './entitlement';

const SECRET = 'whsec_test_secret_for_unit_tests';
const WS = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_unit');
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', SECRET);
  vi.stubEnv('STRIPE_PRICE_STARTER_MONTHLY', 'price_starter_m');
  vi.stubEnv('STRIPE_PRICE_BUSINESS_ANNUAL', 'price_business_a');
});
afterEach(() => vi.unstubAllEnvs());

const sign = (payload: string, secret = SECRET) =>
  new Stripe('sk_test_unit').webhooks.generateTestHeaderString({ payload, secret });

const eventBody = (id: string, type = 'customer.subscription.updated') =>
  JSON.stringify({
    id,
    type,
    object: 'event',
    data: { object: { id: 'sub_1', object: 'subscription', customer: 'cus_1' } },
  });

/** An in-memory stand-in for the workflow functions with the same observable rules as the SQL (pgTAP 115 pins the SQL). */
function fakeDb(mapped = true) {
  const processed = new Set<string>();
  let token: string | null = null;
  const applied: Record<string, unknown>[] = [];
  const call: WorkflowCall = async <T>(fn: string, a: Record<string, unknown>) => {
    switch (fn) {
      case 'stripe_event_processed':
        return processed.has(a.p_event_id as string) as T;
      case 'stripe_customer_workspace':
        return (mapped && a.p_stripe_customer_id === 'cus_1' ? WS : null) as T;
      case 'claim_subscription_sync':
        token = `token-${Math.random()}`;
        return token as T;
      case 'complete_subscription_sync': {
        if (processed.has(a.p_event_id as string)) return 'duplicate' as T;
        processed.add(a.p_event_id as string);
        if (a.p_token !== token) return 'superseded' as T;
        applied.push(a);
        return 'applied' as T;
      }
      default:
        throw new Error(`unexpected ${fn}`);
    }
  };
  return { call, applied, processed, claimNewer: () => (token = 'newer') };
}

const snap = (over: Partial<SubscriptionSnapshot> = {}): SubscriptionSnapshot => ({
  id: 'sub_1',
  customerId: 'cus_1',
  status: 'active',
  priceId: 'price_starter_m',
  currentPeriodEnd: 1_800_000_000,
  trialEnd: null,
  cancelAtPeriodEnd: false,
  metadataWorkspaceId: WS,
  ...over,
});

function gatewayWith(s: () => Promise<SubscriptionSnapshot>): StripeGateway {
  const real = stripeGateway();
  return { ...real, retrieveSubscription: s };
}

describe('webhook signature (real verification, no network)', () => {
  it('rejects a forged signature, a wrong secret, a missing header and a tampered body with 400 and no writes', async () => {
    const db = fakeDb();
    const gw = gatewayWith(async () => snap());
    const body = eventBody('evt_1');
    for (const sig of [null, 'garbage', sign(body, 'whsec_other')]) {
      await expect(handleStripeWebhook(gw, db.call, body, sig)).rejects.toMatchObject({
        status: 400,
        code: 'invalid_signature',
      });
    }
    await expect(
      handleStripeWebhook(gw, db.call, body.replace('sub_1', 'sub_2'), sign(body)),
    ).rejects.toBeInstanceOf(ApiProblem);
    expect(db.applied).toHaveLength(0);
    expect(db.processed.size).toBe(0);
  });
  it('accepts a correctly signed event', async () => {
    const db = fakeDb();
    const body = eventBody('evt_ok');
    const r = await handleStripeWebhook(
      gatewayWith(async () => snap()),
      db.call,
      body,
      sign(body),
    );
    expect(r.outcome).toBe('applied');
    expect(db.applied[0]).toMatchObject({
      p_stripe_status: 'active',
      p_plan_key: 'starter',
      p_billing_interval: 'month',
    });
  });
});

describe('webhook handling', () => {
  it('replays are duplicates and do not apply twice', async () => {
    const db = fakeDb();
    const gw = gatewayWith(async () => snap());
    const body = eventBody('evt_r');
    expect((await handleStripeWebhook(gw, db.call, body, sign(body))).outcome).toBe('applied');
    expect((await handleStripeWebhook(gw, db.call, body, sign(body))).outcome).toBe('duplicate');
    expect(db.applied).toHaveLength(1);
  });
  it('an out-of-order delivery whose claim was superseded writes no state', async () => {
    const db = fakeDb();
    const gw = gatewayWith(async () => {
      db.claimNewer(); // a newer delivery claimed the subscription while this one was fetching
      return snap({ status: 'past_due' });
    });
    const body = eventBody('evt_old');
    expect((await handleStripeWebhook(gw, db.call, body, sign(body))).outcome).toBe('superseded');
    expect(db.applied).toHaveLength(0);
  });
  it('a Stripe fetch failure throws (so Stripe retries) and the event is not marked processed', async () => {
    const db = fakeDb();
    const gw = gatewayWith(async () => {
      throw new Error('timeout');
    });
    const body = eventBody('evt_f');
    await expect(handleStripeWebhook(gw, db.call, body, sign(body))).rejects.toThrow('timeout');
    expect(db.processed.size).toBe(0);
  });
  it('ignores events it does not handle, and customers it did not create', async () => {
    const db = fakeDb(false);
    const gw = gatewayWith(async () => snap());
    const other = eventBody('evt_x', 'customer.created');
    expect((await handleStripeWebhook(gw, db.call, other, sign(other))).outcome).toBe(
      'ignored_event',
    );
    const body = eventBody('evt_y');
    expect((await handleStripeWebhook(gw, db.call, body, sign(body))).outcome).toBe(
      'ignored_unknown_customer',
    );
    expect(db.applied).toHaveLength(0);
  });
  it('refuses a subscription whose workspace metadata or customer disagrees with our mapping', async () => {
    const db = fakeDb();
    const body = eventBody('evt_m');
    const wrongWs = gatewayWith(async () =>
      snap({ metadataWorkspaceId: '22222222-2222-4222-8222-222222222222' }),
    );
    expect((await handleStripeWebhook(wrongWs, db.call, body, sign(body))).outcome).toBe(
      'rejected_mismatch',
    );
    const wrongCustomer = gatewayWith(async () => snap({ customerId: 'cus_other' }));
    const body2 = eventBody('evt_m2');
    expect((await handleStripeWebhook(wrongCustomer, db.call, body2, sign(body2))).outcome).toBe(
      'rejected_mismatch',
    );
    expect(db.applied).toHaveLength(0);
  });
  it('a price we do not sell fails (retry after configuration is fixed) and applies nothing', async () => {
    const db = fakeDb();
    const body = eventBody('evt_p');
    await expect(
      handleStripeWebhook(
        gatewayWith(async () => snap({ priceId: 'price_unknown' })),
        db.call,
        body,
        sign(body),
      ),
    ).rejects.toBeInstanceOf(ApiProblem);
    expect(db.applied).toHaveLength(0);
  });
  it('never trusts the event body for state: status and plan come from the fetched subscription', async () => {
    const db = fakeDb();
    const body = JSON.stringify({
      id: 'evt_t',
      type: 'customer.subscription.updated',
      object: 'event',
      data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', plan_key: 'business' } },
    });
    await handleStripeWebhook(
      gatewayWith(async () => snap({ status: 'canceled', priceId: 'price_business_a' })),
      db.call,
      body,
      sign(body),
    );
    expect(db.applied[0]).toMatchObject({
      p_stripe_status: 'canceled',
      p_plan_key: 'business',
      p_billing_interval: 'year',
    });
  });
});

describe('event routing and price mapping', () => {
  it('finds the subscription in each handled event shape', () => {
    const e = (type: string, object: unknown) =>
      routeEvent({ id: 'evt_1', type, data: { object } });
    expect(e('customer.subscription.deleted', { id: 'sub_a', customer: 'cus_a' })).toMatchObject({
      subscriptionId: 'sub_a',
      customerId: 'cus_a',
    });
    expect(
      e('checkout.session.completed', { subscription: 'sub_b', customer: 'cus_b' }).subscriptionId,
    ).toBe('sub_b');
    expect(
      e('invoice.payment_failed', {
        parent: { subscription_details: { subscription: 'sub_c' } },
        customer: 'cus_c',
      }).subscriptionId,
    ).toBe('sub_c');
    expect(e('invoice.paid', { subscription: 'sub_d', customer: 'cus_d' }).subscriptionId).toBe(
      'sub_d',
    );
  });
  it('maps configured price ids and nothing else', () => {
    expect(planForPriceId('price_starter_m')).toEqual({ plan: 'starter', interval: 'month' });
    expect(planForPriceId('price_business_a')).toEqual({ plan: 'business', interval: 'year' });
    expect(planForPriceId('price_nope')).toBeNull();
  });
});

describe('entitlement enforcement (server side, from the database usage)', () => {
  const usage = (o: Partial<Parameters<typeof decide>[1]> = {}) => ({
    mode: 'active',
    plan_key: 'starter',
    entitlements: {},
    corporations: 1,
    roles: ['owner'],
    storage_bytes: 0,
    ...o,
  });
  const e = (u: ReturnType<typeof usage>) => toEntitlements(u);
  it('starter allows one corporation: a second is refused whatever the client says', () => {
    expect(decide(e(usage()), usage(), { kind: 'corporations' }).reason).toBe('limit_reached');
    expect(
      decide(e(usage({ corporations: 0 })), usage({ corporations: 0 }), { kind: 'corporations' })
        .allowed,
    ).toBe(true);
  });
  it('counts pending invitations as seats, but an accountant is free', () => {
    const u = usage({ roles: ['owner'] });
    expect(decide(e(u), u, { kind: 'seat', role: 'bookkeeper' }).reason).toBe('limit_reached');
    expect(decide(e(u), u, { kind: 'seat', role: 'accountant' }).allowed).toBe(true);
  });
  it('storage is checked in bytes against the plan gigabytes', () => {
    const limit = PLANS.starter.limits.storageGb! * 1024 ** 3;
    const u = usage({ storage_bytes: limit - 10 });
    expect(decide(e(u), u, { kind: 'storage', addingBytes: 10 }).allowed).toBe(true);
    expect(decide(e(u), u, { kind: 'storage', addingBytes: 11 }).reason).toBe('limit_reached');
  });
  it('a lapsed or unknown mode cannot write; a malformed override cannot widen a limit', () => {
    for (const mode of ['lapsed', 'weird']) {
      const u = usage({ mode });
      expect(decide(e(u), u, { kind: 'writable' }).reason).toBe('read_only');
      expect(decide(e(u), u, { kind: 'corporations' }).allowed).toBe(false);
    }
    const u = usage({ entitlements: { limits: { corporations: null } } });
    expect(decide(e(u), u, { kind: 'corporations' }).allowed).toBe(false);
  });
});

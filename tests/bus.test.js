import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEAT_IDS,
  TOTAL_SEATS,
  bookSeats,
  computeStats,
  createInitialState,
  groupBookings,
  moveSeat,
  releaseSeats,
  updateMeta,
} from '../lib/bus.js';
import { onRequestGet as getBus } from '../functions/api/bus.js';
import { onRequestPost as postAuth } from '../functions/api/auth.js';
import { onRequestPost as postSeats } from '../functions/api/seats.js';
import { onRequestPut as putMeta } from '../functions/api/meta.js';

function createMemoryKV() {
  const store = new Map();
  return {
    async get(key, type) {
      const val = store.get(key) ?? null;
      if (!val) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key, value) {
      store.set(key, value);
    },
  };
}

test('bus domain starts with 40 empty seats', () => {
  const state = createInitialState();
  assert.equal(TOTAL_SEATS, 40);
  assert.equal(SEAT_IDS.length, 40);
  assert.equal(SEAT_IDS[0], '1A');
  assert.equal(SEAT_IDS[39], '10D');

  const stats = computeStats(state);
  assert.deepEqual(stats, { total: 40, booked: 0, empty: 40, percentFull: 0 });
});

test('booking, grouping, moving, and releasing seats updates counts accurately', () => {
  let state = createInitialState();
  state = bookSeats(state, {
    seatIds: ['1A', '1B', '2A'],
    guestName: 'Sharma Family',
    group: 'Bride Family',
    note: 'Hotel Taj',
  });

  assert.deepEqual(computeStats(state), { total: 40, booked: 3, empty: 37, percentFull: 8 });
  assert.throws(
    () => bookSeats(state, { seatIds: ['1A'], guestName: 'Other Guest' }),
    /already booked/,
  );

  const groups = groupBookings(state);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].seatIds, ['1A', '1B', '2A']);

  state = moveSeat(state, { fromSeatId: '2A', toSeatId: '2B' });
  assert.equal(state.seats['2A'], null);
  assert.equal(state.seats['2B'].guestName, 'Sharma Family');

  state = releaseSeats(state, { seatIds: ['1A', '1B'] });
  assert.deepEqual(computeStats(state), { total: 40, booked: 1, empty: 39, percentFull: 3 });

  state = updateMeta(state, { title: 'Meera & Kabir Bus' });
  assert.equal(state.meta.title, 'Meera & Kabir Bus');
});

test('Cloudflare Pages Functions endpoints enforce KV binding and Host PIN', async () => {
  const unconfiguredRes = await getBus({
    request: new Request('https://example.pages.dev/api/bus'),
    env: {},
  });
  assert.equal(unconfiguredRes.status, 503);

  const env = { BUS_KV: createMemoryKV(), HOST_PIN: '4321' };

  const initialRes = await getBus({
    request: new Request('https://example.pages.dev/api/bus'),
    env,
  });
  assert.equal(initialRes.status, 200);
  const initialJson = await initialRes.json();
  assert.equal(initialJson.stats.total, 40);
  assert.equal(initialJson.stats.empty, 40);
  assert.equal(initialJson.usingDefaultPin, false);

  const badAuth = await postAuth({
    request: new Request('https://example.pages.dev/api/auth', {
      method: 'POST',
      body: JSON.stringify({ pin: '0000' }),
    }),
    env,
  });
  assert.equal(badAuth.status, 401);

  const goodAuth = await postAuth({
    request: new Request('https://example.pages.dev/api/auth', {
      method: 'POST',
      body: JSON.stringify({ pin: '4321' }),
    }),
    env,
  });
  assert.equal(goodAuth.status, 200);

  const unauthBook = await postSeats({
    request: new Request('https://example.pages.dev/api/seats', {
      method: 'POST',
      body: JSON.stringify({ action: 'book', seatIds: ['3C'], guestName: 'Uncle Raj' }),
    }),
    env,
  });
  assert.equal(unauthBook.status, 401);

  const authBook = await postSeats({
    request: new Request('https://example.pages.dev/api/seats', {
      method: 'POST',
      headers: { 'x-host-pin': '4321' },
      body: JSON.stringify({
        action: 'book',
        seatIds: ['3C', '3D'],
        guestName: 'Uncle Raj',
        group: 'Groom Family',
      }),
    }),
    env,
  });
  assert.equal(authBook.status, 200);
  const bookedJson = await authBook.json();
  assert.equal(bookedJson.stats.booked, 2);
  assert.equal(bookedJson.stats.empty, 38);

  const metaRes = await putMeta({
    request: new Request('https://example.pages.dev/api/meta', {
      method: 'PUT',
      headers: { 'x-host-pin': '4321' },
      body: JSON.stringify({ title: 'Baraat Coach #1', pickupPoint: 'Main Gate' }),
    }),
    env,
  });
  assert.equal(metaRes.status, 200);
  const metaJson = await metaRes.json();
  assert.equal(metaJson.meta.title, 'Baraat Coach #1');
  assert.equal(metaJson.meta.pickupPoint, 'Main Gate');

  const persistedRes = await getBus({
    request: new Request('https://example.pages.dev/api/bus'),
    env,
  });
  const persistedJson = await persistedRes.json();
  assert.equal(persistedJson.stats.booked, 2);
  assert.equal(persistedJson.meta.title, 'Baraat Coach #1');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fetchWithNetworkRetries} from '../../src/p4/fetch-with-network-retries.js';

test('retries transient fetch failures with a bounded backoff', async () => {
  let attempts = 0;
  const delays = [];
  const response = {};
  const result = await fetchWithNetworkRetries(
    async () => {
      attempts++;
      if (attempts < 3) {
        throw new TypeError('Failed to fetch');
      }
      return response;
    },
    '/status',
    {},
    async (delay) => delays.push(delay)
  );

  assert.strictEqual(result, response);
  assert.strictEqual(attempts, 3);
  assert.deepStrictEqual(delays, [1000, 2000]);
});

test('does not retry aborted requests', async () => {
  let attempts = 0;
  const signal = AbortSignal.abort();

  await assert.rejects(
    fetchWithNetworkRetries(
      async () => {
        attempts++;
        throw new TypeError('Failed to fetch');
      },
      '/status',
      {signal},
      async () => assert.fail('an aborted request must not wait to retry')
    ),
    /Failed to fetch/
  );
  assert.strictEqual(attempts, 1);
});

test('stops after the configured retry limit', async () => {
  let attempts = 0;
  const delays = [];
  const failure = new TypeError('Failed to fetch');

  await assert.rejects(
    fetchWithNetworkRetries(
      async () => {
        attempts++;
        throw failure;
      },
      '/status',
      {},
      async (delay) => delays.push(delay)
    ),
    (error) => error === failure
  );
  assert.strictEqual(attempts, 4);
  assert.deepStrictEqual(delays, [1000, 2000, 4000]);
});

test('does not retry other errors', async () => {
  let attempts = 0;

  await assert.rejects(
    fetchWithNetworkRetries(
      async () => {
        attempts++;
        throw new Error('unexpected failure');
      },
      '/status',
      {},
      async () => assert.fail('non-network errors must not be retried')
    ),
    /unexpected failure/
  );
  assert.strictEqual(attempts, 1);
});

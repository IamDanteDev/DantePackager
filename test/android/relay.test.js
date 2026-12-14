import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRelayWorker} from '../../tools/android/relay/worker.mjs';

const createBucket = () => {
  const objects = new Map();
  let version = 0;
  return {
    async put (key, value, options = {}) {
      const previous = objects.get(key);
      if (options.onlyIf?.etagDoesNotMatch === '*' && previous) {
        return null;
      }
      if (options.onlyIf?.etagMatches && previous?.etag !== options.onlyIf.etagMatches) {
        return null;
      }
      const body = value instanceof ReadableStream
        ? new Uint8Array(await new Response(value).arrayBuffer())
        : new TextEncoder().encode(value);
      const etag = String(++version);
      objects.set(key, {body, contentType: options.httpMetadata?.contentType, etag});
      return {etag};
    },
    async get (key) {
      const object = objects.get(key);
      if (!object) {
        return null;
      }
      return {
        body: new Response(object.body).body,
        size: object.body.byteLength,
        etag: object.etag,
        json: async () => JSON.parse(new TextDecoder().decode(object.body))
      };
    },
    async delete (key) {
      objects.delete(key);
    }
  };
};

const createRelay = (
  fetchImpl = async () => new Response(null, {status: 204}),
  rateLimitSuccess = true
) => {
  const env = {
    APK_JOBS: createBucket(),
    BUILD_RATE_LIMIT: {limit: async () => ({success: rateLimitSuccess})},
    ANDROID_RELAY_TOKEN: 'test-relay-token',
    ANDROID_RELAY_GITHUB_TOKEN: 'test-github-token',
    ANDROID_RELAY_ALLOWED_ORIGINS: 'https://packager.test',
    ANDROID_RELAY_GITHUB_REPOSITORY: 'IamDanteDev/DantePackager',
    ANDROID_RELAY_GITHUB_REF: 'master'
  };
  const worker = createRelayWorker(fetchImpl);
  const request = (path, init = {}) => worker.fetch(new Request(`https://relay.test${path}`, init), env);
  return {request, env};
};

test('relay validates the website origin and queues a build', async () => {
  let dispatch;
  const {request} = createRelay(async (url, options) => {
    dispatch = {url, options};
    return new Response(null, {status: 204});
  });
  const response = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])
  });
  const result = await response.json();

  assert.strictEqual(response.status, 202);
  assert.strictEqual(result.status, 'queued');
  assert.strictEqual(dispatch.url, 'https://api.github.com/repos/IamDanteDev/DantePackager/actions/workflows/build-android-apk.yml/dispatches');
  assert.deepStrictEqual(JSON.parse(dispatch.options.body), {
    ref: 'master',
    inputs: {job_id: result.jobId}
  });

  const denied = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://attacker.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04])
  });
  assert.strictEqual(denied.status, 403);
});

test('relay requires its internal token and returns the completed APK', async () => {
  const {request} = createRelay();
  const queued = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])
  });
  const {jobId} = await queued.json();
  const inputPath = `/internal/jobs/${jobId}/input`;

  const unauthorized = await request(inputPath);
  assert.strictEqual(unauthorized.status, 401);

  const input = await request(inputPath, {
    headers: {Authorization: 'Bearer test-relay-token'}
  });
  assert.strictEqual(Buffer.from(await input.arrayBuffer())[0], 0x50);

  const output = await request(`/internal/jobs/${jobId}/result`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-relay-token',
      'Content-Type': 'application/vnd.android.package-archive'
    },
    body: Buffer.from('test-apk')
  });
  assert.strictEqual(output.status, 200);

  const status = await request(`/api/jobs/${jobId}`, {
    headers: {Origin: 'https://packager.test'}
  });
  assert.strictEqual((await status.json()).status, 'complete');

  const apk = await request(`/api/jobs/${jobId}/apk`, {
    headers: {Origin: 'https://packager.test'}
  });
  assert.strictEqual(Buffer.from(await apk.arrayBuffer()).toString(), 'test-apk');

  const nextBuild = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])
  });
  assert.strictEqual(nextBuild.status, 202);
});

test('relay only allows one active build at a time', async () => {
  const {request} = createRelay();
  const firstBuild = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])
  });
  const secondBuild = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])
  });
  assert.strictEqual(firstBuild.status, 202);
  assert.strictEqual(secondBuild.status, 429);
});

test('relay releases the active build lock after a reported failure', async () => {
  const {request} = createRelay();
  const firstBuild = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])
  });
  const {jobId} = await firstBuild.json();
  const failedBuild = await request(`/internal/jobs/${jobId}/fail`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-relay-token',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({message: 'Build failed.'})
  });
  const nextBuild = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])
  });
  assert.strictEqual(failedBuild.status, 200);
  assert.strictEqual(nextBuild.status, 202);
});

test('relay rejects uploads with the wrong content type', async () => {
  const {request} = createRelay();
  const invalidUpload = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/octet-stream'
    },
    body: Buffer.from('nope')
  });
  assert.strictEqual(invalidUpload.status, 415);
});

test('relay rate limits build requests', async () => {
  const {request} = createRelay(undefined, false);
  const limited = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04])
  });
  assert.strictEqual(limited.status, 429);
});

test('relay rejects uploads larger than the Cloudflare request limit', async () => {
  const {request} = createRelay();
  const oversized = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip',
      'Content-Length': '100000001'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04])
  });
  assert.strictEqual(oversized.status, 413);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRelayWorker} from '../../tools/android/relay/worker.mjs';

const createBucket = () => {
  const objects = new Map();
  return {
    async put (key, value) {
      let body;
      if (value instanceof ReadableStream) {
        body = new Uint8Array(await new Response(value).arrayBuffer());
      } else if (value instanceof ArrayBuffer) {
        body = new Uint8Array(value);
      } else {
        body = new TextEncoder().encode(value);
      }
      objects.set(key, body);
    },
    async get (key, options = {}) {
      const body = objects.get(key);
      if (!body) {
        return null;
      }
      if (options.type === 'json') {
        return JSON.parse(new TextDecoder().decode(body));
      }
      if (options.type === 'arrayBuffer') {
        return body.slice().buffer;
      }
      return new TextDecoder().decode(body);
    },
    async delete (key) {
      objects.delete(key);
    }
  };
};

const createRelay = (
  fetchImpl = async () => new Response(null, {status: 204}),
  rateLimitSuccess = true,
  workerOptions = {}
) => {
  const env = {
    APK_JOBS: createBucket(),
    BUILD_RATE_LIMIT: {limit: async () => ({success: rateLimitSuccess})},
    ANDROID_RELAY_TOKEN: 'test-relay-token',
    ANDROID_RELAY_GITHUB_TOKEN: 'test-github-token',
    SWITCH_RELAY_TOKEN: 'test-switch-relay-token',
    SWITCH_RELAY_GITHUB_TOKEN: 'test-switch-github-token',
    ANDROID_RELAY_ALLOWED_ORIGINS: 'https://packager.test',
    ANDROID_RELAY_GITHUB_REPOSITORY: 'IamDanteDev/DantePackager',
    ANDROID_RELAY_GITHUB_REF: 'master',
    SWITCH_RELAY_GITHUB_REF: 'switch-feature',
    SWITCH_RELAY_GITHUB_WORKFLOW: 'build-switch-nro.yml'
  };
  const worker = createRelayWorker(fetchImpl, workerOptions);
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

test('relay dispatches Switch builds and returns the NRO through isolated routes', async () => {
  let dispatch;
  const {request} = createRelay(async (url, options) => {
    dispatch = {url, options};
    return new Response(null, {status: 204});
  });
  const queued = await request('/api/switch/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from('switch-bundle')
  });
  const {jobId} = await queued.json();
  assert.strictEqual(queued.status, 202);
  assert.strictEqual(dispatch.url, 'https://api.github.com/repos/IamDanteDev/DantePackager/actions/workflows/build-switch-nro.yml/dispatches');
  assert.strictEqual(dispatch.options.headers.authorization, 'Bearer test-switch-github-token');
  assert.deepStrictEqual(JSON.parse(dispatch.options.body), {
    ref: 'switch-feature',
    inputs: {job_id: jobId}
  });

  const androidTokenDenied = await request(`/internal/switch/jobs/${jobId}/input`, {
    headers: {Authorization: 'Bearer test-relay-token'}
  });
  assert.strictEqual(androidTokenDenied.status, 401);

  const input = await request(`/internal/switch/jobs/${jobId}/input`, {
    headers: {Authorization: 'Bearer test-switch-relay-token'}
  });
  assert.strictEqual(Buffer.from(await input.arrayBuffer()).toString(), 'switch-bundle');

  const nroContents = Buffer.from('NRO-data');
  const result = await request(`/internal/switch/jobs/${jobId}/result`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-switch-relay-token',
      'Content-Type': 'application/octet-stream'
    },
    body: nroContents
  });
  assert.strictEqual(result.status, 200);

  const status = await request(`/api/switch/jobs/${jobId}`, {
    headers: {Origin: 'https://packager.test'}
  });
  assert.strictEqual((await status.json()).status, 'complete');

  const nro = await request(`/api/switch/jobs/${jobId}/nro`, {
    headers: {Origin: 'https://packager.test'}
  });
  assert.strictEqual(nro.headers.get('content-type'), 'application/octet-stream');
  assert.deepStrictEqual(Buffer.from(await nro.arrayBuffer()), nroContents);

  const wrongArtifactRoute = await request(`/api/jobs/${jobId}/apk`, {
    headers: {Origin: 'https://packager.test'}
  });
  assert.strictEqual(wrongArtifactRoute.status, 404);
});

test('Android and Switch builds use separate active-job locks', async () => {
  const {request} = createRelay();
  const android = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from('android-bundle')
  });

  const switchBuild = await request('/api/switch/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from('switch-bundle')
  });
  assert.strictEqual(android.status, 202);
  assert.strictEqual(switchBuild.status, 202);
});

test('Switch relay credentials are independent from Android credentials', async () => {
  const {request, env} = createRelay();
  delete env.ANDROID_RELAY_TOKEN;
  delete env.ANDROID_RELAY_GITHUB_TOKEN;

  const switchBuild = await request('/api/switch/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from('switch-bundle')
  });
  const androidBuild = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from('android-bundle')
  });

  assert.strictEqual(switchBuild.status, 202);
  assert.strictEqual(androidBuild.status, 503);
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

  const switchTokenDenied = await request(inputPath, {
    headers: {Authorization: 'Bearer test-switch-relay-token'}
  });
  assert.strictEqual(switchTokenDenied.status, 401);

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

test('relay stores and returns files split into KV-sized chunks', async () => {
  const {request} = createRelay(undefined, true, {chunkBytes: 4});
  const source = Buffer.from('PK-zip-content');
  const queued = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: source
  });
  const {jobId} = await queued.json();
  const input = await request(`/internal/jobs/${jobId}/input`, {
    headers: {Authorization: 'Bearer test-relay-token'}
  });
  assert.deepStrictEqual(Buffer.from(await input.arrayBuffer()), source);

  const apkContents = Buffer.from('APK-data');
  const result = await request(`/internal/jobs/${jobId}/result`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-relay-token',
      'Content-Type': 'application/vnd.android.package-archive'
    },
    body: apkContents
  });
  assert.strictEqual(result.status, 200);
  const apk = await request(`/api/jobs/${jobId}/apk`, {
    headers: {Origin: 'https://packager.test'}
  });
  assert.deepStrictEqual(Buffer.from(await apk.arrayBuffer()), apkContents);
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

test('relay enforces the upload limit while streaming', async () => {
  const {request} = createRelay(undefined, true, {chunkBytes: 2, maxUploadBytes: 4});
  const oversized = await request('/api/jobs', {
    method: 'POST',
    headers: {
      Origin: 'https://packager.test',
      'Content-Type': 'application/zip'
    },
    body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x05])
  });
  assert.strictEqual(oversized.status, 413);
});

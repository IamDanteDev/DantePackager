const JOB_ID_PATTERN = /^[0-9a-f-]{36}$/;
const MAX_UPLOAD_BYTES = 100_000_000;
const JOB_PREFIX = 'jobs/';
const ACTIVE_JOB_KEY = '_locks/android-apk-active.json';
const ACTIVE_JOB_TTL_MS = 60 * 60 * 1000;

class HttpError extends Error {
  constructor (status, message) {
    super(message);
    this.status = status;
  }
}

const jsonResponse = (status, value, headers = new Headers()) => {
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(value), {status, headers});
};

const safeEqual = (left, right) => {
  if (!left || !right || left.length !== right.length) {
    return false;
  }
  let difference = 0;
  for (let i = 0; i < left.length; i++) {
    difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return difference === 0;
};

const jobKey = (jobId, name) => `${JOB_PREFIX}${jobId}/${name}`;

const assertJobId = (jobId) => {
  if (!JOB_ID_PATTERN.test(jobId)) {
    throw new HttpError(404, 'Build job not found.');
  }
};

const getJob = async (bucket, jobId) => {
  assertJobId(jobId);
  const object = await bucket.get(jobKey(jobId, 'status.json'));
  if (!object) {
    throw new HttpError(404, 'Build job not found.');
  }
  return object.json();
};

const updateJob = async (bucket, jobId, values) => {
  const previous = await getJob(bucket, jobId);
  const next = {...previous, ...values, updatedAt: Date.now()};
  await bucket.put(jobKey(jobId, 'status.json'), JSON.stringify(next), {
    httpMetadata: {contentType: 'application/json'}
  });
  return next;
};

const acquireJobLock = async (bucket, jobId) => {
  const now = Date.now();
  const lock = {
    status: 'active',
    jobId,
    updatedAt: now,
    expiresAt: now + ACTIVE_JOB_TTL_MS
  };
  const existing = await bucket.get(ACTIVE_JOB_KEY);
  if (!existing) {
    return await bucket.put(ACTIVE_JOB_KEY, JSON.stringify(lock), {
      onlyIf: {etagDoesNotMatch: '*'},
      httpMetadata: {contentType: 'application/json'}
    }) !== null;
  }

  const previous = await existing.json();
  if (previous.status === 'active' && previous.expiresAt > now) {
    return false;
  }
  return await bucket.put(ACTIVE_JOB_KEY, JSON.stringify(lock), {
    onlyIf: {etagMatches: existing.etag},
    httpMetadata: {contentType: 'application/json'}
  }) !== null;
};

const releaseJobLock = async (bucket, jobId) => {
  const existing = await bucket.get(ACTIVE_JOB_KEY);
  if (!existing) {
    return;
  }
  const previous = await existing.json();
  if (previous.status !== 'active' || previous.jobId !== jobId) {
    return;
  }
  await bucket.put(ACTIVE_JOB_KEY, JSON.stringify({
    status: 'released',
    releasedAt: Date.now()
  }), {
    onlyIf: {etagMatches: existing.etag},
    httpMetadata: {contentType: 'application/json'}
  });
};

const assertDeclaredSize = (request) => {
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES) {
    throw new HttpError(413, 'The upload exceeds the 100 MB limit.');
  }
};

const readJson = async (request, limit = 4096) => {
  if (!request.body) {
    throw new HttpError(400, 'Invalid JSON body.');
  }
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new HttpError(413, 'Request body is too large.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, 'Invalid JSON body.');
  }
};

const assertOrigin = (request, env, headers) => {
  const origin = request.headers.get('origin');
  const allowedOrigins = (env.ANDROID_RELAY_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!origin || !allowedOrigins.includes(origin)) {
    throw new HttpError(403, 'This website is not allowed to use the APK build service.');
  }
  headers.set('access-control-allow-origin', origin);
  headers.set('access-control-allow-methods', 'GET, POST, OPTIONS');
  headers.set('access-control-allow-headers', 'Content-Type');
  headers.set('access-control-max-age', '600');
  headers.set('vary', 'Origin');
};

const assertRelayToken = (request, env) => {
  const authorization = request.headers.get('authorization') || '';
  const suppliedToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!safeEqual(suppliedToken, env.ANDROID_RELAY_TOKEN)) {
    throw new HttpError(401, 'Unauthorized.');
  }
};

const contentType = (request) => (request.headers.get('content-type') || '').split(';')[0];

export const createRelayWorker = (fetchImpl = globalThis.fetch) => ({
  async fetch (request, env) {
    const url = new URL(request.url);
    const corsHeaders = new Headers();

    try {
      const jobMatch = /^\/api\/jobs\/([0-9a-f-]{36})(?:\/(apk))?$/.exec(url.pathname);
      const internalMatch = /^\/internal\/jobs\/([0-9a-f-]{36})\/(input|result|fail)$/.exec(url.pathname);

      if (request.method === 'GET' && url.pathname === '/healthz') {
        return jsonResponse(200, {status: 'ok'});
      }

      if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
        assertOrigin(request, env, corsHeaders);
        return new Response(null, {status: 204, headers: corsHeaders});
      }

      if (request.method === 'POST' && url.pathname === '/api/jobs') {
        assertOrigin(request, env, corsHeaders);
        if (!env.ANDROID_RELAY_TOKEN || !env.ANDROID_RELAY_GITHUB_TOKEN) {
          throw new HttpError(503, 'The APK build service has not been configured.');
        }
        const rateLimit = await env.BUILD_RATE_LIMIT.limit({
          key: request.headers.get('cf-connecting-ip') || 'unknown'
        });
        if (!rateLimit.success) {
          throw new HttpError(429, 'Too many APK build requests. Please wait a minute and try again.');
        }
        if (contentType(request) !== 'application/zip') {
          throw new HttpError(415, 'Upload the packaged project as an application/zip file.');
        }
        assertDeclaredSize(request);
        if (!request.body) {
          throw new HttpError(400, 'Request body is empty.');
        }

        const jobId = crypto.randomUUID();
        if (!await acquireJobLock(env.APK_JOBS, jobId)) {
          throw new HttpError(429, 'An APK is already being built. Please wait for it to finish.');
        }
        const inputKey = jobKey(jobId, 'input.zip');
        try {
          await env.APK_JOBS.put(inputKey, request.body, {
            httpMetadata: {contentType: 'application/zip'}
          });
          const now = Date.now();
          await env.APK_JOBS.put(jobKey(jobId, 'status.json'), JSON.stringify({
            status: 'queued',
            createdAt: now,
            updatedAt: now
          }), {
            httpMetadata: {contentType: 'application/json'}
          });

          const repository = env.ANDROID_RELAY_GITHUB_REPOSITORY || 'IamDanteDev/DantePackager';
          const workflow = env.ANDROID_RELAY_GITHUB_WORKFLOW || 'build-android-apk.yml';
          const ref = env.ANDROID_RELAY_GITHUB_REF || 'master';
          try {
            const response = await fetchImpl(
              `https://api.github.com/repos/${repository}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`,
              {
                method: 'POST',
                headers: {
                  accept: 'application/vnd.github+json',
                  authorization: `Bearer ${env.ANDROID_RELAY_GITHUB_TOKEN}`,
                  'x-github-api-version': '2022-11-28',
                  'user-agent': 'Dante-Packager-APK-Relay',
                  'content-type': 'application/json'
                },
                body: JSON.stringify({ref, inputs: {job_id: jobId}})
              }
            );
            if (!response.ok) {
              throw new Error(`GitHub rejected the dispatch with HTTP ${response.status}.`);
            }
          } catch (error) {
            console.error('[android-relay] workflow dispatch failed:', error.message);
            await updateJob(env.APK_JOBS, jobId, {
              status: 'failed',
              message: 'Could not start the APK build. Please try again later.'
            });
            await env.APK_JOBS.delete(inputKey);
            throw new HttpError(502, 'Could not start the APK build. Please try again later.');
          }
          return jsonResponse(202, {jobId, status: 'queued'}, corsHeaders);
        } catch (error) {
          try {
            await env.APK_JOBS.delete(inputKey);
          } catch (cleanupError) {
            console.error('[android-relay] failed to remove an incomplete upload:', cleanupError);
          }
          await releaseJobLock(env.APK_JOBS, jobId);
          throw error;
        }
      }

      if (jobMatch && request.method === 'GET') {
        assertOrigin(request, env, corsHeaders);
        const job = await getJob(env.APK_JOBS, jobMatch[1]);
        if (jobMatch[2] === 'apk') {
          if (job.status !== 'complete') {
            throw new HttpError(409, 'The APK is not ready yet.');
          }
          const apk = await env.APK_JOBS.get(jobKey(jobMatch[1], 'output.apk'));
          if (!apk) {
            throw new HttpError(404, 'The APK is no longer available.');
          }
          corsHeaders.set('content-type', 'application/vnd.android.package-archive');
          corsHeaders.set('content-length', String(apk.size));
          corsHeaders.set('content-disposition', 'attachment; filename="packager.apk"');
          corsHeaders.set('cache-control', 'no-store');
          return new Response(apk.body, {headers: corsHeaders});
        }
        return jsonResponse(200, {
          status: job.status,
          ...(job.message ? {message: job.message} : {})
        }, corsHeaders);
      }

      if (internalMatch) {
        assertRelayToken(request, env);
        const jobId = internalMatch[1];
        const operation = internalMatch[2];
        const job = await getJob(env.APK_JOBS, jobId);

        if (operation === 'input' && request.method === 'GET') {
          if (!['queued', 'building'].includes(job.status)) {
            throw new HttpError(409, 'This build job is no longer waiting for input.');
          }
          const input = await env.APK_JOBS.get(jobKey(jobId, 'input.zip'));
          if (!input) {
            throw new HttpError(404, 'Build input not found.');
          }
          await updateJob(env.APK_JOBS, jobId, {status: 'building'});
          return new Response(input.body, {
            headers: {
              'content-type': 'application/zip',
              'content-length': String(input.size),
              'cache-control': 'no-store'
            }
          });
        }

        if (operation === 'result' && request.method === 'POST') {
          if (!['queued', 'building'].includes(job.status)) {
            throw new HttpError(409, 'This build job is no longer active.');
          }
          if (contentType(request) !== 'application/vnd.android.package-archive') {
            throw new HttpError(415, 'Upload the generated APK.');
          }
          assertDeclaredSize(request);
          if (!request.body) {
            throw new HttpError(400, 'Request body is empty.');
          }
          await env.APK_JOBS.put(jobKey(jobId, 'output.apk'), request.body, {
            httpMetadata: {contentType: 'application/vnd.android.package-archive'}
          });
          await env.APK_JOBS.delete(jobKey(jobId, 'input.zip'));
          await updateJob(env.APK_JOBS, jobId, {status: 'complete'});
          await releaseJobLock(env.APK_JOBS, jobId);
          return jsonResponse(200, {status: 'complete'});
        }

        if (operation === 'fail' && request.method === 'POST') {
          if (['complete', 'failed'].includes(job.status)) {
            throw new HttpError(409, 'This build job has already finished.');
          }
          const body = await readJson(request);
          const message = typeof body.message === 'string'
            ? body.message.slice(0, 200)
            : 'APK build failed.';
          await updateJob(env.APK_JOBS, jobId, {status: 'failed', message});
          await env.APK_JOBS.delete(jobKey(jobId, 'input.zip'));
          await releaseJobLock(env.APK_JOBS, jobId);
          return jsonResponse(200, {status: 'failed'});
        }
      }

      return jsonResponse(404, {message: 'Not found.'});
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse(error.status, {message: error.message}, corsHeaders);
      }
      console.error('[android-relay] request failed:', error);
      return jsonResponse(500, {message: 'The APK build service encountered an error.'}, corsHeaders);
    }
  }
});

export default createRelayWorker();

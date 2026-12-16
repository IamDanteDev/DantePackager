var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// tools/android/relay/worker.mjs
var JOB_ID_PATTERN = /^[0-9a-f-]{36}$/;
var MAX_UPLOAD_BYTES = 1e8;
var DEFAULT_CHUNK_BYTES = 20 * 1024 * 1024;
var JOB_TTL_SECONDS = 24 * 60 * 60;
var KV_CACHE_TTL_SECONDS = 30;
var JOB_PREFIX = "jobs/";
var ACTIVE_JOB_KEY = "_locks/android-apk-active.json";
var ACTIVE_SWITCH_JOB_KEY = "_locks/switch-nro-active.json";
var ACTIVE_JOB_TTL_MS = 60 * 60 * 1e3;
var BUILD_TYPES = {
  android: {
    label: "APK",
    artifact: "apk",
    contentType: "application/vnd.android.package-archive",
    lockKey: ACTIVE_JOB_KEY,
    relayTokenName: "ANDROID_RELAY_TOKEN",
    githubTokenName: "ANDROID_RELAY_GITHUB_TOKEN"
  },
  switch: {
    label: "Switch NRO",
    artifact: "nro",
    contentType: "application/octet-stream",
    lockKey: ACTIVE_SWITCH_JOB_KEY,
    relayTokenName: "SWITCH_RELAY_TOKEN",
    githubTokenName: "SWITCH_RELAY_GITHUB_TOKEN"
  }
};
var HttpError = class extends Error {
  static {
    __name(this, "HttpError");
  }
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
var jsonResponse = /* @__PURE__ */ __name((status, value, headers = new Headers()) => {
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(value), { status, headers });
}, "jsonResponse");
var safeEqual = /* @__PURE__ */ __name((left, right) => {
  if (!left || !right || left.length !== right.length) {
    return false;
  }
  let difference = 0;
  for (let i = 0; i < left.length; i++) {
    difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return difference === 0;
}, "safeEqual");
var jobKey = /* @__PURE__ */ __name((jobId, name) => `${JOB_PREFIX}${jobId}/${name}`, "jobKey");
var chunkKey = /* @__PURE__ */ __name((jobId, type, index) => jobKey(jobId, `${type}/${index}`), "chunkKey");
var assertJobId = /* @__PURE__ */ __name((jobId) => {
  if (!JOB_ID_PATTERN.test(jobId)) {
    throw new HttpError(404, "Build job not found.");
  }
}, "assertJobId");
var putJson = /* @__PURE__ */ __name(async (namespace, key, value) => {
  await namespace.put(key, JSON.stringify(value), { expirationTtl: JOB_TTL_SECONDS });
}, "putJson");
var getJob = /* @__PURE__ */ __name(async (namespace, jobId) => {
  assertJobId(jobId);
  const job = await namespace.get(jobKey(jobId, "status.json"), {
    type: "json",
    cacheTtl: KV_CACHE_TTL_SECONDS
  });
  if (!job) {
    throw new HttpError(503, "Build information is still syncing. Please retry shortly.");
  }
  return job;
}, "getJob");
var updateJob = /* @__PURE__ */ __name(async (namespace, jobId, values) => {
  const previous = await getJob(namespace, jobId);
  const next = { ...previous, ...values, updatedAt: Date.now() };
  await putJson(namespace, jobKey(jobId, "status.json"), next);
  return next;
}, "updateJob");
var acquireJobLock = /* @__PURE__ */ __name(async (namespace, jobId, lockKey = ACTIVE_JOB_KEY) => {
  const now = Date.now();
  const lock = {
    status: "active",
    jobId,
    updatedAt: now,
    expiresAt: now + ACTIVE_JOB_TTL_MS
  };
  const existing = await namespace.get(lockKey, {
    type: "json",
    cacheTtl: KV_CACHE_TTL_SECONDS
  });
  if (!existing) {
    await namespace.put(lockKey, JSON.stringify(lock), { expirationTtl: 60 * 60 });
    return true;
  }
  const previous = existing;
  if (previous.status === "active" && previous.expiresAt > now) {
    return false;
  }
  await namespace.put(lockKey, JSON.stringify(lock), { expirationTtl: 60 * 60 });
  return true;
}, "acquireJobLock");
var releaseJobLock = /* @__PURE__ */ __name(async (namespace, jobId, lockKey = ACTIVE_JOB_KEY) => {
  const existing = await namespace.get(lockKey, {
    type: "json",
    cacheTtl: KV_CACHE_TTL_SECONDS
  });
  if (!existing) {
    return;
  }
  if (existing.status !== "active" || existing.jobId !== jobId) {
    return;
  }
  await namespace.put(lockKey, JSON.stringify({
    status: "released",
    releasedAt: Date.now()
  }), { expirationTtl: 60 * 60 });
}, "releaseJobLock");
var assertDeclaredSize = /* @__PURE__ */ __name((request, maxUploadBytes) => {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxUploadBytes) {
    throw new HttpError(413, "The upload exceeds the 100 MB limit.");
  }
}, "assertDeclaredSize");
var createChunkStream = /* @__PURE__ */ __name((reader, state, chunkBytes, maxBytes) => {
  let chunkSize = 0;
  return new ReadableStream({
    async pull(controller) {
      try {
        if (chunkSize >= chunkBytes) {
          controller.close();
          return;
        }
        while (true) {
          if (!state.current || state.offset >= state.current.byteLength) {
            const next = await reader.read();
            if (next.done) {
              state.done = true;
              controller.close();
              return;
            }
            state.current = next.value;
            state.offset = 0;
            if (!state.current.byteLength) {
              continue;
            }
          }
          const length = Math.min(
            state.current.byteLength - state.offset,
            chunkBytes - chunkSize
          );
          if (state.total + length > maxBytes) {
            controller.error(new HttpError(413, "The upload exceeds the 100 MB limit."));
            return;
          }
          controller.enqueue(state.current.subarray(state.offset, state.offset + length));
          state.offset += length;
          state.total += length;
          chunkSize += length;
          return;
        }
      } catch (error) {
        controller.error(error);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    }
  });
}, "createChunkStream");
var storeFile = /* @__PURE__ */ __name(async (namespace, jobId, type, body, chunkBytes, maxBytes) => {
  const reader = body.getReader();
  const state = { total: 0, current: null, offset: 0, done: false };
  let chunks = 0;
  while (!state.done) {
    const previousSize = state.total;
    const key = chunkKey(jobId, type, chunks);
    await namespace.put(key, createChunkStream(reader, state, chunkBytes, maxBytes), {
      expirationTtl: JOB_TTL_SECONDS
    });
    if (state.total === previousSize) {
      await namespace.delete(key);
      break;
    }
    chunks++;
  }
  if (!state.total) {
    throw new HttpError(400, "The uploaded file is empty.");
  }
  return { chunks, size: state.total };
}, "storeFile");
var deleteFile = /* @__PURE__ */ __name(async (namespace, jobId, type, file) => {
  if (!file) {
    return;
  }
  const keys = Array.from({ length: file.chunks }, (_, index) => chunkKey(jobId, type, index));
  for (const key of keys) {
    await namespace.delete(key);
  }
}, "deleteFile");
var assertFileAvailable = /* @__PURE__ */ __name(async (namespace, jobId, type, file) => {
  if (!file || !Number.isInteger(file.chunks) || file.chunks < 1 || !Number.isInteger(file.size) || file.size < 1 || file.size > MAX_UPLOAD_BYTES) {
    throw new HttpError(503, "The file is not available yet. Please retry shortly.");
  }
  for (let index = 0; index < file.chunks; index++) {
    const value = await namespace.get(chunkKey(jobId, type, index), {
      type: "arrayBuffer",
      cacheTtl: KV_CACHE_TTL_SECONDS
    });
    if (!value) {
      throw new HttpError(503, "The file is still syncing. Please retry shortly.");
    }
  }
}, "assertFileAvailable");
var createFileStream = /* @__PURE__ */ __name((namespace, jobId, type, file) => {
  let index = 0;
  return new ReadableStream({
    async pull(controller) {
      if (index >= file.chunks) {
        controller.close();
        return;
      }
      try {
        const value = await namespace.get(chunkKey(jobId, type, index), {
          type: "arrayBuffer",
          cacheTtl: KV_CACHE_TTL_SECONDS
        });
        if (!value) {
          throw new Error("Stored file chunk is not available.");
        }
        controller.enqueue(new Uint8Array(value));
        index++;
      } catch (error) {
        controller.error(error);
      }
    }
  });
}, "createFileStream");
var readJson = /* @__PURE__ */ __name(async (request, limit = 4096) => {
  if (!request.body) {
    throw new HttpError(400, "Invalid JSON body.");
  }
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new HttpError(413, "Request body is too large.");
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
    throw new HttpError(400, "Invalid JSON body.");
  }
}, "readJson");
var assertOrigin = /* @__PURE__ */ __name((request, env, headers) => {
  const origin = request.headers.get("origin");
  const allowedOrigins = (env.ANDROID_RELAY_ALLOWED_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean);
  if (!origin || !allowedOrigins.includes(origin)) {
    throw new HttpError(403, "This website is not allowed to use the APK build service.");
  }
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
  headers.set("access-control-allow-headers", "Content-Type");
  headers.set("access-control-max-age", "600");
  headers.set("vary", "Origin");
}, "assertOrigin");
var assertRelayToken = /* @__PURE__ */ __name((request, env, tokenName) => {
  const authorization = request.headers.get("authorization") || "";
  const suppliedToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!safeEqual(suppliedToken, env[tokenName])) {
    throw new HttpError(401, "Unauthorized.");
  }
}, "assertRelayToken");
var contentType = /* @__PURE__ */ __name((request) => (request.headers.get("content-type") || "").split(";")[0], "contentType");
var createRelayWorker = /* @__PURE__ */ __name((fetchImpl = globalThis.fetch, options = {}) => {
  const chunkBytes = options.chunkBytes ?? DEFAULT_CHUNK_BYTES;
  const maxUploadBytes = options.maxUploadBytes ?? MAX_UPLOAD_BYTES;
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const corsHeaders = new Headers();
      try {
        const jobMatch = /^\/api\/(switch\/)?jobs\/([0-9a-f-]{36})(?:\/(apk|nro))?$/.exec(url.pathname);
        const internalMatch = /^\/internal\/(switch\/)?jobs\/([0-9a-f-]{36})\/(input|result|fail)$/.exec(url.pathname);
        const createKind = url.pathname === "/api/jobs" ? "android" : url.pathname === "/api/switch/jobs" ? "switch" : null;
        if (request.method === "GET" && url.pathname === "/healthz") {
          return jsonResponse(200, { status: "ok" });
        }
        if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
          assertOrigin(request, env, corsHeaders);
          return new Response(null, { status: 204, headers: corsHeaders });
        }
        if (request.method === "POST" && createKind) {
          const buildType = BUILD_TYPES[createKind];
          assertOrigin(request, env, corsHeaders);
          if (!env[buildType.relayTokenName] || !env[buildType.githubTokenName]) {
            throw new HttpError(503, `The ${buildType.label} build service has not been configured.`);
          }
          const rateLimit = await env.BUILD_RATE_LIMIT.limit({
            key: request.headers.get("cf-connecting-ip") || "unknown"
          });
          if (!rateLimit.success) {
            throw new HttpError(429, `Too many ${buildType.label} build requests. Please wait a minute and try again.`);
          }
          if (contentType(request) !== "application/zip") {
            throw new HttpError(415, "Upload the packaged project as an application/zip file.");
          }
          assertDeclaredSize(request, maxUploadBytes);
          if (!request.body) {
            throw new HttpError(400, "Request body is empty.");
          }
          const jobId = crypto.randomUUID();
          if (!await acquireJobLock(env.APK_JOBS, jobId, buildType.lockKey)) {
            throw new HttpError(429, `A ${buildType.label} is already being built. Please wait for it to finish.`);
          }
          let input;
          try {
            input = await storeFile(env.APK_JOBS, jobId, "input", request.body, chunkBytes, maxUploadBytes);
            const now = Date.now();
            await putJson(env.APK_JOBS, jobKey(jobId, "status.json"), {
              kind: createKind,
              status: "queued",
              createdAt: now,
              updatedAt: now,
              input
            });
            const repository = env.ANDROID_RELAY_GITHUB_REPOSITORY || "IamDanteDev/DantePackager";
            const workflow = createKind === "switch" ? env.SWITCH_RELAY_GITHUB_WORKFLOW || "build-switch-nro.yml" : env.ANDROID_RELAY_GITHUB_WORKFLOW || "build-android-apk.yml";
            const ref = createKind === "switch" ? env.SWITCH_RELAY_GITHUB_REF || env.ANDROID_RELAY_GITHUB_REF || "master" : env.ANDROID_RELAY_GITHUB_REF || "master";
            try {
              const response = await fetchImpl(
                `https://api.github.com/repos/${repository}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`,
                {
                  method: "POST",
                  headers: {
                    accept: "application/vnd.github+json",
                    authorization: `Bearer ${env[buildType.githubTokenName]}`,
                    "x-github-api-version": "2022-11-28",
                    "user-agent": "Dante-Packager-Build-Relay",
                    "content-type": "application/json"
                  },
                  body: JSON.stringify({ ref, inputs: { job_id: jobId } })
                }
              );
              if (!response.ok) {
                throw new Error(`GitHub rejected the dispatch with HTTP ${response.status}.`);
              }
            } catch (error) {
              console.error("[build-relay] workflow dispatch failed:", error.message);
              await updateJob(env.APK_JOBS, jobId, {
                status: "failed",
                message: `Could not start the ${buildType.label} build. Please try again later.`
              });
              throw new HttpError(502, `Could not start the ${buildType.label} build. Please try again later.`);
            }
            return jsonResponse(202, { jobId, status: "queued" }, corsHeaders);
          } catch (error) {
            try {
              await deleteFile(env.APK_JOBS, jobId, "input", input);
            } catch (cleanupError) {
              console.error("[build-relay] failed to remove an incomplete upload:", cleanupError);
            }
            await releaseJobLock(env.APK_JOBS, jobId, buildType.lockKey);
            throw error;
          }
        }
        if (jobMatch && request.method === "GET") {
          assertOrigin(request, env, corsHeaders);
          const kind = jobMatch[1] ? "switch" : "android";
          const buildType = BUILD_TYPES[kind];
          const jobId = jobMatch[2];
          const job = await getJob(env.APK_JOBS, jobId);
          if ((job.kind || "android") !== kind) {
            throw new HttpError(404, "Build job not found.");
          }
          if (jobMatch[3]) {
            if (jobMatch[3] !== buildType.artifact) {
              throw new HttpError(404, "Build artifact not found.");
            }
            if (job.status !== "complete") {
              throw new HttpError(409, `The ${buildType.label} is not ready yet.`);
            }
            const output = job.output;
            await assertFileAvailable(env.APK_JOBS, jobId, "output", output);
            corsHeaders.set("content-type", buildType.contentType);
            corsHeaders.set("content-length", String(output.size));
            corsHeaders.set("content-disposition", `attachment; filename="packager.${buildType.artifact}"`);
            corsHeaders.set("cache-control", "no-store");
            return new Response(createFileStream(env.APK_JOBS, jobId, "output", output), { headers: corsHeaders });
          }
          return jsonResponse(200, {
            status: job.status,
            ...job.message ? { message: job.message } : {}
          }, corsHeaders);
        }
        if (internalMatch) {
          const kind = internalMatch[1] ? "switch" : "android";
          const buildType = BUILD_TYPES[kind];
          assertRelayToken(request, env, buildType.relayTokenName);
          const jobId = internalMatch[2];
          const operation = internalMatch[3];
          const job = await getJob(env.APK_JOBS, jobId);
          if ((job.kind || "android") !== kind) {
            throw new HttpError(404, "Build job not found.");
          }
          if (operation === "input" && request.method === "GET") {
            if (!["queued", "building"].includes(job.status)) {
              throw new HttpError(409, "This build job is no longer waiting for input.");
            }
            const input = job.input;
            await assertFileAvailable(env.APK_JOBS, jobId, "input", input);
            await updateJob(env.APK_JOBS, jobId, { status: "building" });
            return new Response(createFileStream(env.APK_JOBS, jobId, "input", input), {
              headers: {
                "content-type": "application/zip",
                "content-length": String(input.size),
                "cache-control": "no-store"
              }
            });
          }
          if (operation === "result" && request.method === "POST") {
            if (!["queued", "building"].includes(job.status)) {
              throw new HttpError(409, "This build job is no longer active.");
            }
            if (contentType(request) !== buildType.contentType) {
              throw new HttpError(415, `Upload the generated ${buildType.label}.`);
            }
            assertDeclaredSize(request, maxUploadBytes);
            if (!request.body) {
              throw new HttpError(400, "Request body is empty.");
            }
            const output = await storeFile(env.APK_JOBS, jobId, "output", request.body, chunkBytes, maxUploadBytes);
            await updateJob(env.APK_JOBS, jobId, { status: "complete", output });
            try {
              await deleteFile(env.APK_JOBS, jobId, "input", job.input);
            } catch (error) {
              console.error("[build-relay] failed to remove the completed input:", error);
            }
            await releaseJobLock(env.APK_JOBS, jobId, buildType.lockKey);
            return jsonResponse(200, { status: "complete" });
          }
          if (operation === "fail" && request.method === "POST") {
            if (["complete", "failed"].includes(job.status)) {
              throw new HttpError(409, "This build job has already finished.");
            }
            const body = await readJson(request);
            const message = typeof body.message === "string" ? body.message.slice(0, 200) : `${buildType.label} build failed.`;
            await updateJob(env.APK_JOBS, jobId, { status: "failed", message });
            try {
              await deleteFile(env.APK_JOBS, jobId, "input", job.input);
            } catch (error) {
              console.error("[build-relay] failed to remove the failed input:", error);
            }
            await releaseJobLock(env.APK_JOBS, jobId, buildType.lockKey);
            return jsonResponse(200, { status: "failed" });
          }
        }
        return jsonResponse(404, { message: "Not found." });
      } catch (error) {
        if (error instanceof HttpError) {
          return jsonResponse(error.status, { message: error.message }, corsHeaders);
        }
        console.error("[build-relay] request failed:", error);
        return jsonResponse(500, { message: "The build service encountered an error." }, corsHeaders);
      }
    }
  };
}, "createRelayWorker");
var worker_default = createRelayWorker();
export {
  createRelayWorker,
  worker_default as default
};
//# sourceMappingURL=worker.js.map

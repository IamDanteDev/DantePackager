const yieldToMain = () => new Promise((resolve) => setTimeout(resolve, 0));

const encodeStringChunked = async (value, push) => {
  // Encode large strings in slices to avoid one long main-thread block.
  const CHUNK = 256 * 1024;
  if (value.length <= CHUNK) {
    push(new TextEncoder().encode(value));
    return;
  }
  for (let i = 0; i < value.length; i += CHUNK) {
    push(new TextEncoder().encode(value.slice(i, i + CHUNK)));
    await yieldToMain();
  }
};

const pushValue = async (value, push) => {
  if (typeof value === 'string') {
    await encodeStringChunked(value, push);
    return;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'undefined' || value === null) {
    push(new TextEncoder().encode(String(value)));
    return;
  }
  if (value instanceof Uint8Array) {
    push(value);
    return;
  }
  if (value instanceof ArrayBuffer) {
    push(new Uint8Array(value));
    return;
  }
  if (ArrayBuffer.isView && ArrayBuffer.isView(value)) {
    push(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      await pushValue(item, push);
    }
    return;
  }
  throw new Error(`Unknown value in encodeComponent: ${value}`);
};

/**
 * Async tagged template to generate encoded UTF-8 without blocking the main thread.
 * Returns a Blob to avoid allocating a second full-size merged buffer (memory spike).
 * @param {TemplateStringsArray} strings
 * @param {unknown[]} values
 * @returns {Promise<Blob>}
 */
const encodeBigString = async (strings, ...values) => {
  /** @type {Uint8Array[]} */
  const encodedChunks = [];
  let sinceYield = 0;

  const push = (part) => {
    encodedChunks.push(part);
    sinceYield += part.byteLength;
  };

  for (let i = 0; i < strings.length - 1; i++) {
    await pushValue(strings[i], push);
    if (sinceYield >= 512 * 1024) { sinceYield = 0; await yieldToMain(); }
    await pushValue(values[i], push);
    if (sinceYield >= 512 * 1024) { sinceYield = 0; await yieldToMain(); }
  }
  await pushValue(strings[strings.length - 1], push);

  return new Blob(encodedChunks, {type: 'text/plain;charset=utf-8'});
};

export default encodeBigString;

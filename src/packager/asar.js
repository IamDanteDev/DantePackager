// Minimal ASAR writer used for Neutralino's resources.neu.
// ASAR is a Chromium pickle containing a JSON header followed by raw file bytes.

const alignTo4 = (value) => value + ((4 - (value % 4)) % 4);

const encode = (value) => new TextEncoder().encode(value);

const concat = (chunks) => {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
};

/**
 * @param {Array<{path: string, data: string|Uint8Array|ArrayBuffer}>} files
 * @returns {Uint8Array}
 */
export const createAsar = (files) => {
  const root = {files: Object.create(null)};
  const contents = [];
  let offset = 0;

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    if (parts.length === 0) {
      throw new Error(`Invalid ASAR path: ${file.path}`);
    }
    let node = root;
    for (const part of parts.slice(0, -1)) {
      if (!node.files[part]) {
        node.files[part] = {files: Object.create(null)};
      }
      node = node.files[part];
    }
    const bytes = typeof file.data === 'string'
      ? encode(file.data)
      : file.data instanceof ArrayBuffer ? new Uint8Array(file.data) : file.data;
    node.files[parts[parts.length - 1]] = {
      size: bytes.length,
      offset: String(offset),
      mode: 420 // 0644
    };
    contents.push(bytes);
    offset += bytes.length;
  }

  const headerJSON = encode(JSON.stringify(root));
  const alignedJSONLength = alignTo4(headerJSON.length);

  // Pickle: [payload size][string length][string bytes + padding]
  const headerPickle = new Uint8Array(8 + alignedJSONLength);
  const headerView = new DataView(headerPickle.buffer);
  headerView.setUint32(0, 4 + alignedJSONLength, true);
  headerView.setUint32(4, headerJSON.length, true);
  headerPickle.set(headerJSON, 8);

  // Pickle: [payload size][header pickle length]
  const sizePickle = new Uint8Array(8);
  const sizeView = new DataView(sizePickle.buffer);
  sizeView.setUint32(0, 4, true);
  sizeView.setUint32(4, headerPickle.length, true);

  return concat([sizePickle, headerPickle, ...contents]);
};

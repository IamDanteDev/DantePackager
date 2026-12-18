const deepClone = (obj, seen = new WeakMap()) => {
  if (obj instanceof Blob) {
    return obj;
  }
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (seen.has(obj)) {
    return seen.get(obj);
  }
  if (Array.isArray(obj)) {
    const result = [];
    seen.set(obj, result);
    for (const value of obj) {
      result.push(deepClone(value, seen));
    }
    return result;
  }
  // TODO: there's probably some prototype pollution in here
  const result = {};
  seen.set(obj, result);
  for (const key of Object.keys(obj)) {
    result[key] = deepClone(obj[key], seen);
  }
  return result;
};

export default deepClone;

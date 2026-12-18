import {writable} from 'svelte/store';

const MAX_ENTRIES = 200;
let nextId = 1;

export const consoleEntries = writable([]);

const formatArg = (arg) => {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return arg.stack || String(arg);
  try {
    return JSON.stringify(arg);
  } catch (e) {
    return String(arg);
  }
};

export const logConsole = (level, ...args) => {
  consoleEntries.update((entries) => [
    ...entries,
    {
      id: nextId++,
      level,
      time: new Date().toLocaleTimeString(),
      text: args.map(formatArg).join(' ')
    }
  ].slice(-MAX_ENTRIES));
};

export const clearConsole = () => consoleEntries.set([]);

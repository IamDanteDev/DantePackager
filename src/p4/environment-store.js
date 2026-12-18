import {writable} from 'svelte/store';

// The environment selection is global (not per-project) and persisted like the theme.
const readStored = (key, defaultValue) => {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? defaultValue : JSON.parse(stored);
  } catch (e) {
    return defaultValue;
  }
};

const writeStored = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    // Ignore
  }
};

export const environmentTarget = writable(readStored('P4.environmentTarget', 'html'));
environmentTarget.subscribe((value) => writeStored('P4.environmentTarget', value));

export const environmentChosen = writable(readStored('P4.environmentChosen', false));
environmentChosen.subscribe((value) => writeStored('P4.environmentChosen', value));

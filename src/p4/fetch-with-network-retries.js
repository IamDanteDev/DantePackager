const RETRY_DELAYS = [1000, 2000, 4000];

export const fetchWithNetworkRetries = async (fetchImpl, input, options, wait, onRetry = () => {}) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchImpl(input, options);
    } catch (error) {
      if ((options.signal && options.signal.aborted) || !(error instanceof TypeError) || attempt >= RETRY_DELAYS.length) {
        throw error;
      }
      onRetry(attempt + 1, RETRY_DELAYS.length);
      await wait(RETRY_DELAYS[attempt], options.signal);
    }
  }
};

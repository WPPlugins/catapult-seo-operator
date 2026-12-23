/* Restore the saved mode before the shared settings block is painted. */
try {
  const ccseoStoredAiMode = window.localStorage.getItem('cjg_cloud_ai_mode');
  if (ccseoStoredAiMode === 'cloud' || ccseoStoredAiMode === 'local') {
    document.documentElement.dataset.ccseoAiMode = ccseoStoredAiMode;
  }
} catch (ccseoStorageError) {}

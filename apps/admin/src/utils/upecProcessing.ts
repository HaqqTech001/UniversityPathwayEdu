export type UpecProcessingHandle = { end: () => void };
let sequence = 0;
export function startUpecProcessing(message: string): UpecProcessingHandle {
  const id = 'admin-' + (++sequence) + '-' + Date.now();
  window.dispatchEvent(new CustomEvent('upec-processing-start', { detail: { id, message } }));
  let ended = false;
  return { end: () => { if (ended) return; ended = true; window.dispatchEvent(new CustomEvent('upec-processing-end', { detail: { id } })); } };
}
export async function withUpecProcessing<T>(message: string, task: () => Promise<T>): Promise<T> {
  const handle = startUpecProcessing(message);
  try { return await task(); } finally { handle.end(); }
}

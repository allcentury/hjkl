// Dev-only (dead-code-eliminated from production builds). Listens to
// `npm run dev` and reloads the extension after each rebuild. The background
// worker's onInstalled handler then reloads the open tabs.
const SERVER = 'ws://127.0.0.1:35729';
const RETRY_MS = 2000;

export function startDevReload(): void {
  const connect = (): void => {
    const ws = new WebSocket(SERVER);
    ws.addEventListener('message', (e: MessageEvent<unknown>) => {
      if (e.data === 'reload') chrome.runtime.reload();
    });
    ws.addEventListener('close', () => {
      setTimeout(connect, RETRY_MS);
    });
  };
  connect();
}

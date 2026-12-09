// Dev-only (dead-code-eliminated from production builds). Listens to
// `npm run dev` and reloads the extension after each rebuild. The background
// worker's onInstalled handler then reloads the open tabs.
const SERVER = 'ws://127.0.0.1:35729';
const RETRY_MS = 2000;

/** Connects to the dev server; returns a way to send it a message. */
export function startDevReload(): (msg: string) => boolean {
  let ws: WebSocket | null = null;
  const connect = (): void => {
    ws = new WebSocket(SERVER);
    ws.addEventListener('message', (e: MessageEvent<unknown>) => {
      if (e.data === 'reload') chrome.runtime.reload();
    });
    ws.addEventListener('close', () => {
      setTimeout(connect, RETRY_MS);
    });
  };
  connect();
  return (msg) => {
    if (ws?.readyState !== WebSocket.OPEN) return false;
    ws.send(msg);
    return true;
  };
}

export interface DginxApi {
  ping: () => Promise<'pong'>;
}

declare global {
  interface Window {
    api: DginxApi;
  }
}

export {};

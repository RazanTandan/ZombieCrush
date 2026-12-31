// The small part of the "ws" package that the server uses.
declare module "ws" {
  export interface WebSocket {
    readyState: number; OPEN: number; bufferedAmount: number;
    send(data: string | Uint8Array): void; ping(): void; terminate(): void; close(): void;
    on(event: string, cb: (...args: any[]) => void): void;
  }
  export class WebSocketServer { constructor(o: object); on(event: "connection", cb: (ws: WebSocket) => void): void }
}

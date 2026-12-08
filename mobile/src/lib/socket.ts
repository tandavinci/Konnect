import { io, Socket } from 'socket.io-client';
import { WS_URL } from '../constants/config';
import { getAccessToken } from './storage';

let socket: Socket | null = null;
let connecting: Promise<Socket> | null = null;

type Listener = (socket: Socket | null) => void;
const listeners = new Set<Listener>();

function emitState() {
  const current = socket?.connected ? socket : null;
  listeners.forEach((l) => l(current));
}

/**
 * Watch the live socket. The listener gets the socket whenever it is connected
 * (including reconnects) and null while it is down or closed, so screens can
 * attach and detach their handlers instead of reading getSocket() once at mount.
 * Returns an unsubscribe function.
 */
export function subscribeSocket(listener: Listener): () => void {
  listeners.add(listener);
  listener(socket?.connected ? socket : null);
  return () => { listeners.delete(listener); };
}

// One connection attempt at a time: concurrent callers share the same promise.
export function connectSocket(): Promise<Socket> {
  if (socket?.connected) return Promise.resolve(socket);
  if (connecting) return connecting;

  connecting = (async () => {
    const token = await getAccessToken();
    if (!token) throw new Error('No auth token available');

    // Replace a half-open socket from an earlier attempt.
    if (socket) { socket.removeAllListeners(); socket.disconnect(); }
    const s = io(WS_URL, {
      path: '/ws',
      // Read the token on every (re)connect so a refreshed token is used.
      auth: (cb) => { getAccessToken().then((t) => cb({ token: t })); },
      transports: ['websocket'],
    });
    socket = s;
    s.on('connect', emitState);
    s.on('disconnect', emitState);

    return new Promise<Socket>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Socket connection timeout')), 10000);
      s.once('connect', () => { clearTimeout(timer); resolve(s); });
      s.once('connect_error', (err) => { clearTimeout(timer); reject(err); });
    });
  })().finally(() => { connecting = null; });

  return connecting;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  connecting = null;
  emitState();
}

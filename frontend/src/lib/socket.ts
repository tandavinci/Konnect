import { io, Socket } from 'socket.io-client';

// No fallback address: the socket URL comes from the environment (frontend/.env.local).
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || process.env.NEXT_PUBLIC_API_URL || '';

let socket: Socket | null = null;
type Listener = (socket: Socket | null) => void;
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((fn) => fn(socket));
}

export function connectSocket(token: string): Socket {
  if (!WS_URL) {
    throw new Error('The app is missing NEXT_PUBLIC_WS_URL (or NEXT_PUBLIC_API_URL). Set it in frontend/.env.local and restart.');
  }
  if (socket?.connected) return socket;
  socket = io(WS_URL, {
    path: '/ws',
    auth: { token },
    transports: ['websocket', 'polling'],
  });
  socket.on('connect', () => {
    console.log('WebSocket connected');
    notify();
  });
  socket.on('connect_error', (err) => {
    console.error('WebSocket connection error:', err.message);
  });
  notify();
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

/**
 * Calls fn with the live socket now (if any) and again after every (re)connect,
 * and with null after a disconnect. Returns an unsubscribe function.
 */
export function subscribeSocket(fn: Listener): () => void {
  listeners.add(fn);
  fn(socket);
  return () => {
    listeners.delete(fn);
  };
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
    notify();
  }
}

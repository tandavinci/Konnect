import { io, Socket } from 'socket.io-client';
import { WS_URL } from '../constants/config';
import { getAccessToken } from './storage';

let socket: Socket | null = null;

export async function connectSocket(): Promise<Socket> {
  if (socket?.connected) return socket;

  const token = await getAccessToken();
  if (!token) throw new Error('No auth token available');

  socket = io(WS_URL, {
    path: '/ws',
    auth: { token },
    transports: ['websocket'],
  });

  return new Promise((resolve, reject) => {
    socket!.on('connect', () => resolve(socket!));
    socket!.on('connect_error', (err) => reject(err));
    // Timeout after 10 seconds
    setTimeout(() => reject(new Error('Socket connection timeout')), 10000);
  });
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

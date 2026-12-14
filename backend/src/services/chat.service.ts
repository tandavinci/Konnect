import { Server as HttpServer } from 'http';
import { Server as SocketServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { query } from '../config/database';
import { redis, isRedisConnected } from '../config/redis';
import { AuthPayload } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

let io: SocketServer;

/**
 * Initialize the Socket.io server with JWT-based authentication.
 */
export function initSocketServer(httpServer: HttpServer): SocketServer {
  io = new SocketServer(httpServer, {
    cors: {
      origin: config.corsOrigins,
      methods: ['GET', 'POST'],
    },
    path: '/ws',
  });

  // JWT authentication middleware for WebSocket connections
  io.use((socket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];

    if (!token) {
      return next(new Error('Authentication required'));
    }

    try {
      const decoded = jwt.verify(token, config.jwt.secret) as AuthPayload;
      (socket as any).user = decoded;
      next();
    } catch (err) {
      return next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = (socket as any).user as AuthPayload;
    console.log(`Socket connected: ${user.userId} (${socket.id})`);

    // Track online status in Redis
    if (isRedisConnected()) {
      redis.set(`online:${user.userId}`, socket.id, 'EX', 3600).catch(() => {});
    }

    // Join personal notification room
    socket.join(`user:${user.userId}`);

    // --- Event Handlers ---

    // Join a chat room
    socket.on('join_room', async (roomId: string) => {
      try {
        // Verify user is a participant in this room
        const room = await query(
          `SELECT id FROM chat_rooms 
           WHERE id = $1 AND (participant_one = $2 OR participant_two = $2)`,
          [roomId, user.userId]
        );

        if (room.rows.length === 0) {
          socket.emit('error', { message: 'You don\'t have access to this conversation.' });
          return;
        }

        socket.join(`room:${roomId}`);
        socket.emit('joined_room', { roomId });
      } catch (err) {
        socket.emit('error', { message: 'Couldn\'t open this conversation. Try again.' });
      }
    });

    // Leave a chat room
    socket.on('leave_room', (roomId: string) => {
      socket.leave(`room:${roomId}`);
    });

    // Send a message
    socket.on('send_message', async (data: { roomId: string; message: string }) => {
      try {
        const { roomId, message } = data;

        if (!message || message.trim().length === 0) {
          socket.emit('error', { message: 'Write a message before sending.' });
          return;
        }

        // Verify user is a participant
        const room = await query(
          `SELECT id, participant_one, participant_two FROM chat_rooms 
           WHERE id = $1 AND (participant_one = $2 OR participant_two = $2)`,
          [roomId, user.userId]
        );

        if (room.rows.length === 0) {
          socket.emit('error', { message: 'You don\'t have access to this conversation.' });
          return;
        }

        // Persist message
        const result = await query(
          `INSERT INTO chat_messages (room_id, sender_id, message_text)
           VALUES ($1, $2, $3)
           RETURNING id, room_id, sender_id, message_text, created_at`,
          [roomId, user.userId, message.trim()]
        );

        const savedMessage = result.rows[0];
        const sender = await query(`SELECT full_name FROM users WHERE id = $1`, [user.userId]);

        // Broadcast to room
        io.to(`room:${roomId}`).emit('new_message', {
          ...savedMessage,
          sender_name: sender.rows[0]?.full_name || 'Unknown',
        });

        // Notify the other participant if not in room
        const otherUserId = room.rows[0].participant_one === user.userId
          ? room.rows[0].participant_two
          : room.rows[0].participant_one;

        io.to(`user:${otherUserId}`).emit('message_notification', {
          roomId,
          message: savedMessage,
          senderId: user.userId,
        });
      } catch (err) {
        socket.emit('error', { message: 'Couldn\'t send. Check your connection and try again.' });
      }
    });

    // Mark messages as read
    socket.on('mark_read', async (data: { roomId: string }) => {
      try {
        const mine = await query(
          `SELECT 1 FROM chat_rooms WHERE id = $1 AND (participant_one = $2 OR participant_two = $2)`,
          [data.roomId, user.userId]
        );
        if (mine.rows.length === 0) {
          socket.emit('error', { message: 'You don\'t have access to this conversation.' });
          return;
        }

        await query(
          `UPDATE chat_messages SET read_at = NOW()
           WHERE room_id = $1 AND sender_id != $2 AND read_at IS NULL`,
          [data.roomId, user.userId]
        );

        // Notify sender their messages were read
        const room = await query(
          `SELECT participant_one, participant_two FROM chat_rooms WHERE id = $1`,
          [data.roomId]
        );

        if (room.rows.length > 0) {
          const otherUserId = room.rows[0].participant_one === user.userId
            ? room.rows[0].participant_two
            : room.rows[0].participant_one;

          io.to(`user:${otherUserId}`).emit('messages_read', {
            roomId: data.roomId,
            readBy: user.userId,
          });
        }
      } catch (err) {
        socket.emit('error', { message: 'Couldn\'t mark messages as read. Try again.' });
      }
    });

    // Typing indicator
    socket.on('typing', (data: { roomId: string; isTyping: boolean }) => {
      // join_room already verified participation; only sockets in the room may signal typing
      if (!socket.rooms.has(`room:${data.roomId}`)) return;
      socket.to(`room:${data.roomId}`).emit('user_typing', {
        userId: user.userId,
        isTyping: data.isTyping,
      });
    });

    // --- Team Group Chat Events ---

    // Join a team chat room
    socket.on('join_team', async (teamId: string) => {
      try {
        const membership = await query(
          `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`,
          [teamId, user.userId]
        );
        if (membership.rows.length === 0) {
          socket.emit('error', { message: 'You\'re not on this team.' });
          return;
        }
        socket.join(`team:${teamId}`);
        socket.emit('joined_team', { teamId });
      } catch {
        socket.emit('error', { message: 'Couldn\'t open the team chat. Try again.' });
      }
    });

    // Leave team chat room
    socket.on('leave_team', (teamId: string) => {
      socket.leave(`team:${teamId}`);
    });

    // Send message to team group chat
    socket.on('team_send_message', async (data: { teamId: string; message: string; channelId?: string }) => {
      try {
        const { teamId, message, channelId } = data;
        if (!message || !message.trim()) {
          socket.emit('error', { message: 'Write a message before sending.' });
          return;
        }

        // Verify membership
        const membership = await query(
          `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`,
          [teamId, user.userId]
        );
        if (membership.rows.length === 0) {
          socket.emit('error', { message: 'You\'re not on this team.' });
          return;
        }

        // Persist and broadcast (uses teamService.sendMessage which handles broadcast)
        const { teamService } = await import('./team.service');
        await teamService.sendMessage(teamId, user.userId, message.trim(), channelId);
      } catch (err: any) {
        const known = err?.statusCode >= 400 && err?.statusCode < 500 && typeof err?.message === 'string';
        socket.emit('error', { message: known ? err.message : 'Couldn\'t send. Check your connection and try again.' });
      }
    });

    // Acknowledge a call-sheet card ("Got it"); broadcast comes from teamService.ackMessage
    socket.on('team_ack', async (data: { teamId: string; messageId: string }) => {
      try {
        const { teamService } = await import('./team.service');
        await teamService.ackMessage(data?.teamId, user.userId, data?.messageId);
      } catch (err: any) {
        socket.emit('error', { message: err?.statusCode === 403 ? 'You\'re not on this team.' : 'Couldn\'t save that. Try again.' });
      }
    });

    // Team typing indicator
    socket.on('team_typing', async (data: { teamId: string; isTyping: boolean; channelId?: string }) => {
      try {
        const membership = await query(
          `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`,
          [data.teamId, user.userId]
        );
        if (membership.rows.length === 0) return;
      } catch {
        return;
      }
      socket.to(`team:${data.teamId}`).emit('team_user_typing', {
        userId: user.userId,
        channelId: data.channelId || null,
        isTyping: data.isTyping,
      });
    });

    // Disconnect
    socket.on('disconnect', () => {
      if (isRedisConnected()) {
        redis.del(`online:${user.userId}`).catch(() => {});
      }
      console.log(`Socket disconnected: ${user.userId}`);
    });
  });

  return io;
}

export function getIO(): SocketServer {
  if (!io) {
    throw new Error('Socket.io not initialized');
  }
  return io;
}

// --- REST-accessible chat service functions ---

export class ChatService {
  /**
   * Create or get a chat room between two users for a specific job.
   * Called when a poster clicks "Message" on a comment.
   */
  async createRoom(userId: string, otherUserId: string, jobId: string, userAccountTier: number) {
    // Access control: Only Pro/Studio can initiate DM on any comment
    // Free users can only message via their own job postings
    if (userAccountTier === 0) {
      // Check if user is the poster of this job
      const job = await query(`SELECT poster_id FROM job_postings WHERE id = $1`, [jobId]);
      if (job.rows.length === 0 || job.rows[0].poster_id !== userId) {
        // Free users can only be messaged (not initiate), unless it's their job post
        throw new AppError(403, 'Free accounts can only message people from their own job postings.', 'FORBIDDEN');
      }
    }

    // Normalize participant order to prevent duplicates
    const [p1, p2] = [userId, otherUserId].sort();

    // Check if room already exists for this job + pair
    const existing = await query(
      `SELECT id FROM chat_rooms 
       WHERE job_id = $1 AND participant_one = $2 AND participant_two = $3`,
      [jobId, p1, p2]
    );

    if (existing.rows.length > 0) {
      return existing.rows[0];
    }

    // Create new room
    const result = await query(
      `INSERT INTO chat_rooms (job_id, participant_one, participant_two)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [jobId, p1, p2]
    );

    return result.rows[0];
  }

  /**
   * Get all chat rooms for a user.
   */
  async getUserRooms(userId: string) {
    const result = await query(
      `SELECT cr.id AS room_id, cr.job_id, cr.created_at,
              jp.title AS job_title,
              CASE 
                WHEN cr.participant_one = $1 THEN cr.participant_two
                ELSE cr.participant_one
              END AS other_user_id,
              CASE 
                WHEN cr.participant_one = $1 THEN u2.full_name
                ELSE u1.full_name
              END AS other_user_name,
              CASE 
                WHEN cr.participant_one = $1 THEN up2.headshot_url
                ELSE up1.headshot_url
              END AS other_user_headshot,
              (SELECT message_text FROM chat_messages cm 
               WHERE cm.room_id = cr.id ORDER BY cm.created_at DESC LIMIT 1) AS last_message,
              (SELECT created_at FROM chat_messages cm 
               WHERE cm.room_id = cr.id ORDER BY cm.created_at DESC LIMIT 1) AS last_message_at,
              (SELECT COUNT(*) FROM chat_messages cm 
               WHERE cm.room_id = cr.id AND cm.sender_id != $1 AND cm.read_at IS NULL) AS unread_count
       FROM chat_rooms cr
       JOIN users u1 ON u1.id = cr.participant_one
       JOIN users u2 ON u2.id = cr.participant_two
       LEFT JOIN user_profiles up1 ON up1.user_id = cr.participant_one
       LEFT JOIN user_profiles up2 ON up2.user_id = cr.participant_two
       LEFT JOIN job_postings jp ON jp.id = cr.job_id
       WHERE cr.participant_one = $1 OR cr.participant_two = $1
       ORDER BY last_message_at DESC NULLS LAST`,
      [userId]
    );

    return result.rows;
  }

  /**
   * Get messages for a specific chat room with pagination.
   */
  async getRoomMessages(roomId: string, userId: string, limit: number = 50, before?: string) {
    // Verify user is a participant
    const room = await query(
      `SELECT id FROM chat_rooms 
       WHERE id = $1 AND (participant_one = $2 OR participant_two = $2)`,
      [roomId, userId]
    );

    if (room.rows.length === 0) {
      throw new AppError(403, 'You don\'t have access to this conversation.', 'FORBIDDEN');
    }

    let whereClause = 'WHERE cm.room_id = $1';
    const params: any[] = [roomId];

    if (before) {
      whereClause += ` AND cm.created_at < $${params.length + 1}`;
      params.push(before);
    }

    params.push(limit);

    const result = await query(
      `SELECT cm.id, cm.sender_id, cm.message_text, cm.read_at, cm.created_at,
              u.full_name AS sender_name
       FROM chat_messages cm
       JOIN users u ON u.id = cm.sender_id
       ${whereClause}
       ORDER BY cm.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    return result.rows.reverse(); // Return in chronological order
  }
}

export const chatService = new ChatService();

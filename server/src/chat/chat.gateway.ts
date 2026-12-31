import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { ChatService } from './chat.service';
import { WEBSOCKET_EVENTS } from 'src/common/websocket-events.enum';
import { createGatewayCorsOrigin } from 'src/common/cors.config';
import { WsAuthService } from 'src/auth/ws-auth.service';

interface SendMessagePayload {
  roomId: string;
  content: string;
  mentionedUserId?: string;
}

@WebSocketGateway({
  cors: {
    origin: createGatewayCorsOrigin(),
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly chatService: ChatService,
    private readonly wsAuthService: WsAuthService,
  ) { }

  async handleConnection(socket: Socket) {
    try {
      const verified = await this.wsAuthService.authenticateSocket(socket);
      if (!verified) {
        this.logger.warn('Rejected unauthorized chat socket connection');
        socket.disconnect(true);
        return;
      }

      socket.data.user = verified.payload;
      this.logger.debug(`Chat socket connected for userId=${verified.user.id}`);
    } catch {
      this.logger.warn('Unauthorized chat socket connection');
      socket.disconnect(true);
    }
  }

  handleDisconnect(socket: Socket) {
    this.logger.log(`Socket disconnected: ${socket.id}`);
  }

  private getRoomName(roomId: string): string {
    return `room_${roomId}`;
  }

  emitMessageToRoom(roomId: string, message: any) {
    this.server
      .to(this.getRoomName(roomId))
      .emit(WEBSOCKET_EVENTS.RECEIVE_MESSAGE, message);
    this.server
      .to(this.getRoomName(roomId))
      .emit(WEBSOCKET_EVENTS.NEW_MESSAGE, message);
  }

  async notifyStudentRemovedFromClassroom(classroomId: string, studentId: string): Promise<void> {
    const room = await this.chatService.getClassroomChatRooms(classroomId);
    if (!room) return;

    const roomName = this.getRoomName(room.id);
    const sockets = await this.server.in(roomName).fetchSockets();

    for (const socket of sockets) {
      if (socket.data.user?.sub === studentId) {
        socket.emit(WEBSOCKET_EVENTS.REMOVED_FROM_CLASSROOM, {
          classroomId,
          roomId: room.id,
        });
        socket.leave(roomName);
        socket.disconnect(true);
      }
    }
  }

  @SubscribeMessage(WEBSOCKET_EVENTS.JOIN_ROOM)
  async joinRoom(
    @ConnectedSocket() socket: Socket,
    @MessageBody() roomId: string,
  ) {
    this.logger.log(`joinRoom event received: ${roomId}`);
    const user = socket.data.user;

    if (!user) {
      socket.disconnect();
      return;
    }

    try {
      await this.chatService.assertUserIsChatParticipant(user.sub, roomId);
    } catch (error) {
      socket.emit(WEBSOCKET_EVENTS.REMOVED_FROM_CLASSROOM, { roomId });
      return;
    }

    const room = this.getRoomName(roomId);
    socket.join(room);
    this.logger.log(`User ${user.sub} joined ${room}`);
    socket.emit(WEBSOCKET_EVENTS.ROOM_JOINED, { roomId });
  }

  @SubscribeMessage(WEBSOCKET_EVENTS.GET_MESSAGES)
  async getMessages(
    @ConnectedSocket() socket: Socket,
    @MessageBody() payload: { roomId: string; before?: string; beforeMessageId?: string; limit?: number },
  ) {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect();
      return;
    }

    try {
      await this.chatService.assertUserIsChatParticipant(user.sub, payload.roomId);
      return await this.chatService.getChatMessagesPage(payload.roomId, {
        before: payload.before,
        beforeMessageId: payload.beforeMessageId,
        limit: payload.limit,
      });
    } catch (error) {
      socket.emit(WEBSOCKET_EVENTS.CHAT_ERROR, {
        message: error instanceof Error ? error.message : 'Unable to fetch messages.',
      });
      return { messages: [], hasMore: false, nextCursor: null };
    }
  }

  @SubscribeMessage(WEBSOCKET_EVENTS.SEND_MESSAGE)
  async sendMessage(
    @ConnectedSocket() socket: Socket,
    @MessageBody() payload: SendMessagePayload,
  ) {
    this.logger.log(`sendMessage event received: ${JSON.stringify(payload)}`);

    const user = socket.data.user;

    if (!user) {
      socket.disconnect();
      return;
    }

    try {
      await this.chatService.assertUserIsChatParticipant(user.sub, payload.roomId);
    } catch (error) {
      socket.emit(WEBSOCKET_EVENTS.REMOVED_FROM_CLASSROOM, { roomId: payload.roomId });
      return;
    }

    try {
      await this.chatService.assertMentionedUserIsParticipant(payload.roomId, payload.mentionedUserId);
    } catch (error) {
      socket.emit(WEBSOCKET_EVENTS.CHAT_ERROR, { message: 'Mentioned user is not in this room.' });
      return;
    }

    const savedMessage = await this.chatService.saveMessage({
      roomId: payload.roomId,
      senderId: user.sub,
      content: payload.content,
      mentionedUserId: payload.mentionedUserId,
    });

    this.emitMessageToRoom(payload.roomId, savedMessage);
    this.logger.log(`Emitted receive_message to room ${payload.roomId}: ${JSON.stringify(savedMessage)}`);
  }
}

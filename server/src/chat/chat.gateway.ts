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
import { UsersService } from 'src/users/users.service';
import { Role } from 'src/users/entities/role.enum';
import { InstitutionStatus } from 'src/institutions/entities/institution.entity';
import { createGatewayCorsOrigin } from 'src/common/cors.config';

interface JwtPayload {
  sub: string;
  email: string;
  tokenVersion?: number;
}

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
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) { }

  async handleConnection(socket: Socket) {
    try {
      const rawToken = socket.handshake.auth?.token;
      const token = typeof rawToken === 'string' && rawToken.startsWith('Bearer ')
        ? rawToken.slice(7)
        : rawToken;

      if (!token) {
        this.logger.warn('Unauthorized chat socket connection: missing token');
        socket.disconnect(true);
        return;
      }

      const payload = this.jwtService.verify<JwtPayload>(token);
      if (!payload?.sub) {
        this.logger.warn('Unauthorized chat socket connection: invalid payload');
        socket.disconnect(true);
        return;
      }

      const user = await this.usersService.findByIdWithInstitution(payload.sub);
      const currentVersion = user?.tokenVersion ?? 0;
      const tokenRevoked =
        (typeof payload.tokenVersion === 'number' && payload.tokenVersion !== currentVersion) ||
        (payload.tokenVersion === undefined && currentVersion > 0);
      const institutionSuspended =
        user?.role !== Role.SuperAdmin &&
        user?.institution?.status === InstitutionStatus.SUSPENDED;

      if (!user || user.isActive === false || tokenRevoked || institutionSuspended) {
        this.logger.warn(`Rejected chat socket connection for userId=${payload.sub}`);
        socket.disconnect(true);
        return;
      }

      socket.data.user = payload;
      this.logger.debug(`Chat socket connected for userId=${payload.sub}`);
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

    await this.chatService.assertUserIsChatParticipant(user.sub, payload.roomId);
    return this.chatService.getChatMessagesPage(payload.roomId, {
      before: payload.before,
      beforeMessageId: payload.beforeMessageId,
      limit: payload.limit,
    });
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

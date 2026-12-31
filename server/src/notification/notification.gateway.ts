import { Injectable, Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { createGatewayCorsOrigin } from 'src/common/cors.config';
import { WsAuthService } from 'src/auth/ws-auth.service';

@WebSocketGateway({
  namespace: '/notifications',
  cors: { origin: createGatewayCorsOrigin(), credentials: true },
})
@Injectable()
export class NotificationGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationGateway.name);

  constructor(private readonly wsAuthService: WsAuthService) {}

  async handleConnection(client: Socket) {
    try {
      const verified = await this.wsAuthService.authenticateSocket(client);
      if (!verified) {
        this.logger.warn('Rejected unauthorized notification socket connection');
        client.disconnect(true);
        return;
      }

      const userId = verified.user.id;
      client.join(userId);
      client.data.userId = userId;
    } catch (error) {
      this.logger.warn(`Notification socket auth failed: ${String(error)}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: Socket) {}

  emitToUser(userId: string, payload: any) {
    this.server.to(userId).emit('notification:new', payload);
  }
}

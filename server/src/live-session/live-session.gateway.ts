import {
    WebSocketGateway,
    WebSocketServer,
    ConnectedSocket,
    MessageBody,
    OnGatewayConnection,
    SubscribeMessage,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Server, Socket } from 'socket.io';
import { WEBSOCKET_EVENTS } from 'src/common/websocket-events.enum';
import { LiveSessionMessage } from './entities/live-session-message.entity';
import { LiveSession } from './entities/live-session.entity';
import { ParticipantSession } from './entities/participant-session.entity';
import { ParticipantStatus } from './live-session.types';
import { Classroom } from 'src/classrooms/entities/classroom.entity';
import { StudentClassroom } from 'src/classrooms/entities/student-classroom.entity';
import { createGatewayCorsOrigin } from 'src/common/cors.config';
import { WsAuthService } from 'src/auth/ws-auth.service';

@WebSocketGateway({
    namespace: '/live-session',
    cors: {
        origin: createGatewayCorsOrigin(),
        credentials: true,
    },
})
export class LiveSessionGateway implements OnGatewayConnection {
    private readonly logger = new Logger(LiveSessionGateway.name);

    @WebSocketServer()
    server: Server;

    constructor(
        private readonly wsAuthService: WsAuthService,
        @InjectRepository(LiveSession)
        private readonly liveSessionRepo: Repository<LiveSession>,
        @InjectRepository(ParticipantSession)
        private readonly participantSessionRepo: Repository<ParticipantSession>,
        @InjectRepository(Classroom)
        private readonly classroomRepo: Repository<Classroom>,
        @InjectRepository(StudentClassroom)
        private readonly studentClassroomRepo: Repository<StudentClassroom>,
    ) {}

    async handleConnection(socket: Socket) {
        try {
            const verified = await this.wsAuthService.authenticateSocket(socket);
            if (!verified) {
                socket.disconnect(true);
                return;
            }
            socket.data.user = verified.payload;
        } catch {
            socket.disconnect(true);
        }
    }

    @SubscribeMessage(WEBSOCKET_EVENTS.LIVE_SESSION_JOIN)
    async joinLiveSession(
        @ConnectedSocket() socket: Socket,
        @MessageBody() payload: { sessionId: string },
    ) {
        const userId = socket.data.user?.sub as string | undefined;
        if (!userId || !payload?.sessionId) {
            return;
        }

        const session = await this.liveSessionRepo.findOne({
            where: { id: payload.sessionId },
            select: ['id', 'classroomId', 'teacherId'],
        });
        if (!session) {
            socket.emit('error', { message: 'Live session not found.' });
            return;
        }

        let allowed = session.teacherId === userId;
        if (!allowed) {
            const classroom = await this.classroomRepo.findOne({
                where: { id: session.classroomId },
                select: ['id', 'teacherId'],
            });
            allowed = classroom?.teacherId === userId;
        }
        if (!allowed) {
            const membership = await this.studentClassroomRepo.findOne({
                where: { classroomId: session.classroomId, studentId: userId },
                select: ['id'],
            });
            allowed = Boolean(membership);
        }

        if (!allowed) {
            this.logger.warn(`Blocked unauthorized live session WS join: user=${userId} session=${payload.sessionId}`);
            socket.emit('error', { message: 'You are not authorized to join this live session.' });
            return;
        }

        if (session.teacherId !== userId) {
            const participant = await this.participantSessionRepo.findOne({
                where: { liveSessionId: payload.sessionId, userId },
                select: ['id', 'status'],
            });
            if (participant?.status === ParticipantStatus.REJECTED) {
                this.logger.warn(`Blocked rejected participant live session WS join: user=${userId} session=${payload.sessionId}`);
                socket.emit('error', { message: 'You have been removed from this live session.' });
                return;
            }
        }

        socket.join(payload.sessionId);
    }

    notifyWaitingRoomUpdated(sessionId: string, waitingParticipants: Array<{ userId: string }>) {
        this.server.to(sessionId).emit(WEBSOCKET_EVENTS.WAITING_ROOM_UPDATED, { waitingParticipants });
        this.server.to(sessionId).emit(WEBSOCKET_EVENTS.WAITING_LIST_UPDATED, { waitingParticipants });
    }

    notifyParticipantApproved(sessionId: string, userId: string) {
        const payload = { userId };
        this.server.to(sessionId).emit(WEBSOCKET_EVENTS.PARTICIPANT_APPROVED, payload);
    }

    notifyParticipantRemoved(sessionId: string, userId: string) {
        this.server.to(sessionId).emit(WEBSOCKET_EVENTS.PARTICIPANT_REMOVED, { userId });
    }

    notifyHandRaised(sessionId: string, userId: string) {
        this.server.to(sessionId).emit(WEBSOCKET_EVENTS.HAND_RAISED, { userId });
    }

    notifyModerationCommand(sessionId: string, userId: string, action: string) {
        this.server.to(sessionId).emit(WEBSOCKET_EVENTS.MODERATION_COMMAND, { userId, action });
    }

    notifySessionEnded(sessionId: string) {
        this.server.to(sessionId).emit(WEBSOCKET_EVENTS.SESSION_ENDED, { sessionId });
    }

    notifyLiveChatMessage(sessionId: string, message: LiveSessionMessage) {
        this.server.to(sessionId).emit(WEBSOCKET_EVENTS.LIVE_CHAT_MESSAGE, message);
    }
}

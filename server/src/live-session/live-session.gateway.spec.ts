import { LiveSessionGateway } from './live-session.gateway';
import { ParticipantStatus } from './live-session.types';

describe('LiveSessionGateway (authz & session revocation regressions)', () => {
  const build = () => {
    const wsAuthService = { authenticateSocket: jest.fn() };
    const liveSessionRepo = { findOne: jest.fn() };
    const participantSessionRepo = { findOne: jest.fn() };
    const classroomRepo = { findOne: jest.fn() };
    const studentClassroomRepo = { findOne: jest.fn() };

    const gateway = new LiveSessionGateway(
      wsAuthService as any,
      liveSessionRepo as any,
      participantSessionRepo as any,
      classroomRepo as any,
      studentClassroomRepo as any,
    );

    return {
      gateway,
      wsAuthService,
      liveSessionRepo,
      participantSessionRepo,
      classroomRepo,
      studentClassroomRepo,
    };
  };

  it('disconnects socket when WsAuthService rejects token/session/institution', async () => {
    const { gateway, wsAuthService } = build();
    const socket = {
      handshake: { auth: { token: 'Bearer abc' } },
      data: {},
      disconnect: jest.fn(),
    };

    wsAuthService.authenticateSocket.mockResolvedValue(null);
    await gateway.handleConnection(socket as any);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('stores verified payload on socket when WsAuthService succeeds', async () => {
    const { gateway, wsAuthService } = build();
    const socket = {
      handshake: { auth: { token: 'Bearer good' } },
      data: {} as any,
      disconnect: jest.fn(),
    };

    wsAuthService.authenticateSocket.mockResolvedValue({
      payload: { sub: 'u1', role: 'Student' },
      user: { id: 'u1' },
    });
    await gateway.handleConnection(socket as any);
    expect(socket.disconnect).not.toHaveBeenCalled();
    expect(socket.data.user).toEqual({ sub: 'u1', role: 'Student' });
  });

  it('blocks non-enrolled user and REJECTED participant from joining WS room', async () => {
    const { gateway, liveSessionRepo, classroomRepo, studentClassroomRepo, participantSessionRepo } = build();
    const socket = {
      data: { user: { sub: 'student-1' } },
      emit: jest.fn(),
      join: jest.fn(),
    };

    liveSessionRepo.findOne.mockResolvedValue({
      id: 'sess-1',
      classroomId: 'cls-1',
      teacherId: 'teacher-1',
    });
    classroomRepo.findOne.mockResolvedValue({ id: 'cls-1', teacherId: 'teacher-1' });
    studentClassroomRepo.findOne.mockResolvedValue(null);

    await gateway.joinLiveSession(socket as any, { sessionId: 'sess-1' });
    expect(socket.join).not.toHaveBeenCalled();

    studentClassroomRepo.findOne.mockResolvedValue({ id: 'mem-1' });
    participantSessionRepo.findOne.mockResolvedValue({
      id: 'part-1',
      status: ParticipantStatus.REJECTED,
    });

    await gateway.joinLiveSession(socket as any, { sessionId: 'sess-1' });
    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith('error', {
      message: 'You have been removed from this live session.',
    });
  });
});

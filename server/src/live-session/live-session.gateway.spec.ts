import { LiveSessionGateway } from './live-session.gateway';
import { ParticipantStatus } from './live-session.types';
import { Role } from '../users/entities/role.enum';
import { InstitutionStatus } from '../institutions/entities/institution.entity';

describe('LiveSessionGateway (authz & session revocation regressions)', () => {
  const build = () => {
    const jwtService = { verify: jest.fn() };
    const liveSessionRepo = { findOne: jest.fn() };
    const participantSessionRepo = { findOne: jest.fn() };
    const classroomRepo = { findOne: jest.fn() };
    const studentClassroomRepo = { findOne: jest.fn() };
    const usersService = { findByIdWithInstitution: jest.fn() };

    const gateway = new LiveSessionGateway(
      jwtService as any,
      liveSessionRepo as any,
      participantSessionRepo as any,
      classroomRepo as any,
      studentClassroomRepo as any,
      usersService as any,
    );

    return {
      gateway,
      jwtService,
      liveSessionRepo,
      participantSessionRepo,
      classroomRepo,
      studentClassroomRepo,
      usersService,
    };
  };

  it('disconnects socket with revoked tokenVersion or suspended institution', async () => {
    const { gateway, jwtService, usersService } = build();
    const socket = {
      handshake: { auth: { token: 'Bearer abc' } },
      data: {},
      disconnect: jest.fn(),
    };

    jwtService.verify.mockReturnValue({ sub: 'u1', tokenVersion: 0 });
    usersService.findByIdWithInstitution.mockResolvedValue({
      id: 'u1',
      isActive: true,
      tokenVersion: 1,
      role: Role.Student,
      institution: { status: InstitutionStatus.ACTIVE },
    });

    await gateway.handleConnection(socket as any);
    expect(socket.disconnect).toHaveBeenCalledWith(true);

    socket.disconnect.mockClear();
    usersService.findByIdWithInstitution.mockResolvedValue({
      id: 'u1',
      isActive: true,
      tokenVersion: 0,
      role: Role.Student,
      institution: { status: InstitutionStatus.SUSPENDED },
    });

    await gateway.handleConnection(socket as any);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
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

    // Enrolled, but previously REJECTED/removed from session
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

  it('allows approved enrolled student to join WS room', async () => {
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
    studentClassroomRepo.findOne.mockResolvedValue({ id: 'mem-1' });
    participantSessionRepo.findOne.mockResolvedValue({
      id: 'part-1',
      status: ParticipantStatus.APPROVED,
    });

    await gateway.joinLiveSession(socket as any, { sessionId: 'sess-1' });
    expect(socket.join).toHaveBeenCalledWith('sess-1');
  });
});

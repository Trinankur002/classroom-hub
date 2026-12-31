import { ForbiddenException } from '@nestjs/common';
import { LiveSessionService } from './services/live-session.service';
import { ParticipantStatus } from './live-session.types';

jest.mock('src/fileServices/gcs.config', () => ({ getBucket: jest.fn() }), { virtual: true });

describe('LiveSessionService (SEC-08 removed-participant regressions)', () => {
  const build = () => {
    const liveSessionRepo = { findOne: jest.fn(), save: jest.fn() };
    const participantRepo = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => x),
    };
    const messageRepo = {};
    const classroomRepo = { findOne: jest.fn() };
    const studentClassroomRepo = { findOne: jest.fn() };
    const livekitService = {
      generateToken: jest.fn(),
      removeParticipant: jest.fn().mockResolvedValue(undefined),
    };
    const liveSessionGateway = {
      notifyWaitingRoomUpdated: jest.fn(),
      notifyParticipantRemoved: jest.fn(),
      emitParticipantStatusUpdated: jest.fn(),
      emitSessionUpdate: jest.fn(),
    };

    const service = new LiveSessionService(
      liveSessionRepo as any,
      participantRepo as any,
      messageRepo as any,
      classroomRepo as any,
      studentClassroomRepo as any,
      livekitService as any,
      liveSessionGateway as any,
    );

    return {
      service,
      liveSessionRepo,
      participantRepo,
      classroomRepo,
      studentClassroomRepo,
      livekitService,
      liveSessionGateway,
    };
  };

  it('throws 403 Forbidden when a REJECTED participant attempts to rejoin (SEC-08)', async () => {
    const { service, liveSessionRepo, participantRepo, classroomRepo, studentClassroomRepo } = build();
    liveSessionRepo.findOne.mockResolvedValue({
      id: 'sess-1',
      classroomId: 'cls-1',
      teacherId: 't1',
      roomName: 'room-1',
      isActive: true,
    });
    classroomRepo.findOne.mockResolvedValue({ id: 'cls-1', teacherId: 't1' });
    studentClassroomRepo.findOne.mockResolvedValue({ id: 'sc-1' });
    participantRepo.findOne.mockResolvedValue({
      id: 'part-1',
      liveSessionId: 'sess-1',
      userId: 's1',
      status: ParticipantStatus.REJECTED,
    });

    await expect(service.requestJoin('sess-1', 's1')).rejects.toThrow(ForbiddenException);
  });

  it('marks participant REJECTED and kicks them from LiveKit room on removeParticipant', async () => {
    const { service, liveSessionRepo, participantRepo, livekitService } = build();
    liveSessionRepo.findOne.mockResolvedValue({
      id: 'sess-1',
      classroomId: 'cls-1',
      teacherId: 't1',
      roomName: 'room-1',
      isActive: true,
    });
    participantRepo.findOne.mockResolvedValue({
      id: 'part-1',
      liveSessionId: 'sess-1',
      userId: 's1',
      status: ParticipantStatus.APPROVED,
    });

    const result = await service.removeParticipant('sess-1', 't1', 's1');
    expect(result.status).toBe(ParticipantStatus.REJECTED);
    expect(livekitService.removeParticipant).toHaveBeenCalledWith('room-1', 's1');
  });
});

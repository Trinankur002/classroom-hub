import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ClassroomsService } from './classrooms.service';
import { Role } from '../users/entities/role.enum';

jest.mock('nanoid', () => ({ nanoid: () => 'MOCKCODE12' }));

describe('ClassroomsService (IDOR & comment sanitization regressions)', () => {
  const build = () => {
    const classroomsRepo = {
      findOne: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: 'cls-new', ...x })),
      delete: jest.fn(),
      count: jest.fn(),
      query: jest.fn(),
      createQueryBuilder: jest.fn(() => ({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'cls-1',
          name: 'Physics',
          description: 'Desc',
          joinCode: 'PHY1',
          teacherId: 'teacher-1',
          teacher: { id: 'teacher-1', name: 'Prof' },
          studentCount: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      })),
      manager: undefined as any,
    };
    const studentClassroomsRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: 'sc-1', ...x })),
      delete: jest.fn(),
    };
    const announcementsRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      save: jest.fn(async (a) => a),
      delete: jest.fn(),
      manager: { transaction: jest.fn() },
    };
    const assignmentRepo = { find: jest.fn().mockResolvedValue([]) };
    const doubtsRepo = { find: jest.fn(), count: jest.fn().mockResolvedValue(0) };
    const liveSessionRepo = { findOne: jest.fn() };
    const chatRoomRepo = { findOne: jest.fn() };
    const chatParticipantRepo = { count: jest.fn().mockResolvedValue(0) };
    const fileService = { deleteFiles: jest.fn(), deleteKeysBestEffort: jest.fn() };
    const userService = { findById: jest.fn() };
    const eventService = {
      createEvent: jest.fn().mockResolvedValue(undefined),
      deleteEventsForAnnouncement: jest.fn(),
      deleteEventsForClassroom: jest.fn(),
    };
    const chatService = {
      createClassroomChat: jest.fn(),
      addParticipantToClassroomChat: jest.fn(),
      removeParticipantFromClassroomChat: jest.fn(),
    };
    const chatGateway = { notifyStudentRemovedFromClassroom: jest.fn() };
    const institutionRepo = { findOne: jest.fn() };

    const service = new ClassroomsService(
      classroomsRepo as any,
      studentClassroomsRepo as any,
      announcementsRepo as any,
      assignmentRepo as any,
      doubtsRepo as any,
      liveSessionRepo as any,
      chatRoomRepo as any,
      chatParticipantRepo as any,
      fileService as any,
      userService as any,
      eventService as any,
      chatService as any,
      chatGateway as any,
      institutionRepo as any,
    );

    return {
      service,
      classroomsRepo,
      studentClassroomsRepo,
      announcementsRepo,
      doubtsRepo,
      liveSessionRepo,
      chatRoomRepo,
      fileService,
      userService,
      eventService,
      institutionRepo,
    };
  };

  it('prevents Teacher B from deleting Teacher A announcement', async () => {
    const { service, announcementsRepo } = build();
    announcementsRepo.findOne.mockResolvedValue({
      id: 'ann-1',
      teacherId: 'teacher-a',
      files: [],
    });

    await expect(
      service.deleteAnnouncement('ann-1', { id: 'teacher-b', role: Role.Teacher } as any),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents Teacher B from removing a student from Teacher A classroom', async () => {
    const { service, classroomsRepo } = build();
    classroomsRepo.findOne.mockResolvedValue({
      id: 'cls-a',
      teacherId: 'teacher-a',
      studentCount: 1,
    });

    await expect(
      service.removeStudentFromClassroom('cls-a', 'student-1', {
        id: 'teacher-b',
        role: Role.Teacher,
      } as any),
    ).rejects.toThrow(ForbiddenException);
  });

  it('strips password hashes from legacy JSONB comments on getAnnouncement and addComment', async () => {
    const { service, announcementsRepo, classroomsRepo, studentClassroomsRepo, userService } = build();

    classroomsRepo.findOne.mockResolvedValue({ id: 'cls-1', teacherId: 'teacher-1' });
    studentClassroomsRepo.findOne.mockResolvedValue({
      id: 'mem-1',
      classroom: {
        id: 'cls-1',
        name: 'Physics',
        description: 'Desc',
        joinCode: 'PHY1',
        teacherId: 'teacher-1',
        teacher: { id: 'teacher-1', name: 'Prof' },
        studentCount: 1,
        institutionId: 'inst-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    userService.findById.mockResolvedValue({
      id: 'student-2',
      name: 'Sam',
      email: 'sam@example.com',
      password: 'SECRET_HASH_MUST_NOT_LEAK',
      role: Role.Student,
    });

    const announcement = {
      id: 'ann-1',
      classroomId: 'cls-1',
      classroom: { id: 'cls-1', teacherId: 'teacher-1' },
      comments: [
        {
          content: 'old comment',
          time: new Date(),
          sender: {
            id: 'student-1',
            name: 'Old',
            email: 'old@example.com',
            password: 'LEGACY_HASH_MUST_NOT_LEAK',
            role: Role.Student,
          },
        },
      ],
    };

    announcementsRepo.findOne.mockResolvedValue(announcement);

    const saved = await service.addCommentToAnouncement(
      {
        announcementId: 'ann-1',
        content: 'hello',
        time: new Date(),
        mentionedUserId: 'student-2',
      },
      { id: 'student-1', name: 'Old', email: 'old@example.com', role: Role.Student } as any,
    );

    expect((saved.comments[0].sender as any).password).toBeUndefined();
    expect((saved.comments[1].mentionedUser as any).password).toBeUndefined();
  });

  it('deduplicates filesIds and rejects unowned files in createAnnouncement', async () => {
    const { service, announcementsRepo } = build();
    const manager = {
      findOne: jest.fn().mockResolvedValue({ id: 'cls-1', teacherId: 't1' }),
      create: jest.fn((_e, x) => x),
      save: jest.fn(async (x) => ({ id: 'ann-1', ...x })),
      find: jest.fn().mockResolvedValue([{ id: 'f1' }]),
      update: jest.fn(),
    };
    announcementsRepo.manager.transaction.mockImplementation(async (fn) => fn(manager));
    // Reload returns created announcement
    manager.findOne
      .mockResolvedValueOnce({ id: 'cls-1', teacherId: 't1' })
      .mockResolvedValueOnce({ id: 'ann-1', files: [], teacher: { id: 't1' } });

    await service.createAnnouncement(
      {
        name: 'Test',
        classroomId: 'cls-1',
        filesIds: ['f1', 'f1'],
        dueDate: new Date(),
      },
      { id: 't1', role: Role.Teacher } as any,
    );
    expect(manager.update).toHaveBeenCalled();

    // Now test unowned file rejection
    manager.findOne.mockReset();
    manager.findOne.mockResolvedValueOnce({ id: 'cls-1', teacherId: 't1' });
    manager.find.mockResolvedValueOnce([{ id: 'f1' }]); // missing f2

    await expect(
      service.createAnnouncement(
        {
          name: 'Test',
          classroomId: 'cls-1',
          filesIds: ['f1', 'f2'],
          dueDate: new Date(),
        },
        { id: 't1', role: Role.Teacher } as any,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rethrows errors from deleteClassroom instead of swallowing them', async () => {
    const { service, classroomsRepo, announcementsRepo } = build();
    classroomsRepo.findOne.mockResolvedValue({ id: 'cls-1', teacherId: 't1' });
    announcementsRepo.find.mockRejectedValue(new Error('DB failure'));

    await expect(
      service.deleteClassroom('cls-1', { id: 't1', role: Role.Teacher } as any),
    ).rejects.toThrow('DB failure');
  });

  it('scopes recentDoubts in getClassroomOverview to the requesting student (SEC-02)', async () => {
    const { service, classroomsRepo, studentClassroomsRepo, announcementsRepo, doubtsRepo, liveSessionRepo, chatRoomRepo } = build();
    classroomsRepo.findOne.mockResolvedValue({
      id: 'cls-1',
      name: 'Physics',
      teacherId: 'teacher-1',
      teacher: { id: 'teacher-1', name: 'Prof' },
      institutionId: 'inst-1',
    });
    studentClassroomsRepo.findOne.mockResolvedValue({
      id: 'mem-1',
      classroom: {
        id: 'cls-1',
        name: 'Physics',
        description: 'Desc',
        joinCode: 'PHY1',
        teacherId: 'teacher-1',
        teacher: { id: 'teacher-1', name: 'Prof' },
        studentCount: 1,
        institutionId: 'inst-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    announcementsRepo.find.mockResolvedValue([]);
    doubtsRepo.find.mockResolvedValue([]);
    liveSessionRepo.findOne.mockResolvedValue(null);
    chatRoomRepo.findOne.mockResolvedValue(null);

    await service.getClassroomOverview('cls-1', {
      id: 'student-a',
      role: Role.Student,
      institutionId: 'inst-1',
    } as any);

    expect(doubtsRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { classroomId: 'cls-1', studentId: 'student-a' },
      }),
    );

    await service.getClassroomOverview('cls-1', {
      id: 'teacher-1',
      role: Role.Teacher,
      institutionId: 'inst-1',
    } as any);

    expect(doubtsRepo.find).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { classroomId: 'cls-1' },
      }),
    );
  });

  it('sets institutionId on create and enforces maxClassrooms cap (SEC-04)', async () => {
    const { service, classroomsRepo, institutionRepo } = build();
    institutionRepo.findOne.mockResolvedValue({ id: 'inst-1', maxClassrooms: 2 });
    classroomsRepo.count.mockResolvedValueOnce(1);

    await service.create(
      { name: 'Math 101', description: 'Intro' } as any,
      { id: 't1', role: Role.Teacher, institutionId: 'inst-1' } as any,
    );

    expect(classroomsRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        teacherId: 't1',
        institutionId: 'inst-1',
      }),
    );

    classroomsRepo.count.mockResolvedValueOnce(2);
    await expect(
      service.create(
        { name: 'Math 102', description: 'Overflow' } as any,
        { id: 't1', role: Role.Teacher, institutionId: 'inst-1' } as any,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks cross-institution joins and allows standalone-to-standalone joins (SEC-04)', async () => {
    const { service, classroomsRepo, studentClassroomsRepo } = build();
    classroomsRepo.findOne.mockResolvedValueOnce({
      id: 'cls-inst-a',
      joinCode: 'CODEA',
      institutionId: 'inst-a',
    });

    await expect(
      service.join('CODEA', { id: 's-b', role: Role.Student, institutionId: 'inst-b' } as any),
    ).rejects.toThrow(ForbiddenException);

    // Standalone student joining institution classroom is blocked
    classroomsRepo.findOne.mockResolvedValueOnce({
      id: 'cls-inst-a',
      joinCode: 'CODEA',
      institutionId: 'inst-a',
    });
    await expect(
      service.join('CODEA', { id: 's-free', role: Role.Student, institutionId: null } as any),
    ).rejects.toThrow(ForbiddenException);

    // Standalone student joining standalone classroom succeeds
    classroomsRepo.findOne.mockResolvedValueOnce({
      id: 'cls-free',
      joinCode: 'FREE1',
      institutionId: null,
    });
    studentClassroomsRepo.findOne.mockResolvedValueOnce(null);
    classroomsRepo.query.mockResolvedValueOnce(undefined);

    await expect(
      service.join('FREE1', { id: 's-free', role: Role.Student, institutionId: null } as any),
    ).resolves.toBeDefined();
  });

  it('runs deleteClassroomWithCleanup inside a transaction and cleans GCS keys post-commit', async () => {
    const { service, classroomsRepo, fileService } = build();
    const tx = {
      query: jest.fn().mockResolvedValueOnce([{ key: 'k1' }, { key: 'k2' }]),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    classroomsRepo.manager = {
      transaction: jest.fn(async (fn) => fn(tx)),
    };

    await service.deleteClassroomWithCleanup('cls-1');

    expect(classroomsRepo.manager.transaction).toHaveBeenCalledTimes(1);
    expect(tx.delete).toHaveBeenCalledTimes(3);
    expect(fileService.deleteKeysBestEffort).toHaveBeenCalledWith(['k1', 'k2']);

    // Transaction rollback must prevent GCS cleanup
    fileService.deleteKeysBestEffort.mockClear();
    classroomsRepo.manager.transaction.mockRejectedValueOnce(new Error('TX rollback'));
    await expect(service.deleteClassroomWithCleanup('cls-1')).rejects.toThrow('TX rollback');
    expect(fileService.deleteKeysBestEffort).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when joining non-existent classroom code', async () => {
    const { service, classroomsRepo } = build();
    classroomsRepo.findOne.mockResolvedValue(null);
    await expect(
      service.join('MISSING', { id: 's1', role: Role.Student } as any),
    ).rejects.toThrow(NotFoundException);
  });
});

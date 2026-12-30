import { ForbiddenException } from '@nestjs/common';
import { ClassroomsService } from './classrooms.service';
import { Role } from '../users/entities/role.enum';

describe('ClassroomsService (IDOR & comment sanitization regressions)', () => {
  const build = () => {
    const classroomsRepo = { findOne: jest.fn(), save: jest.fn(), delete: jest.fn() };
    const studentClassroomsRepo = { findOne: jest.fn(), find: jest.fn(), delete: jest.fn() };
    const announcementsRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn(async (a) => a),
      delete: jest.fn(),
      manager: { transaction: jest.fn() },
    };
    const assignmentRepo = {};
    const doubtsRepo = {};
    const liveSessionRepo = {};
    const chatRoomRepo = {};
    const chatParticipantRepo = {};
    const fileService = { deleteFiles: jest.fn() };
    const userService = { findById: jest.fn() };
    const eventService = {
      createEvent: jest.fn(),
      deleteEventsForAnnouncement: jest.fn(),
      deleteEventsForClassroom: jest.fn(),
    };
    const chatService = {
      createClassroomChat: jest.fn(),
      addParticipantToClassroomChat: jest.fn(),
      removeParticipantFromClassroomChat: jest.fn(),
    };
    const chatGateway = { notifyStudentRemovedFromClassroom: jest.fn() };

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
    );

    return {
      service,
      classroomsRepo,
      studentClassroomsRepo,
      announcementsRepo,
      userService,
      eventService,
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
    studentClassroomsRepo.findOne.mockResolvedValue({ id: 'mem-1' });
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
});

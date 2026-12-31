import { ForbiddenException } from '@nestjs/common';
import { FileService } from './file.service';
import { Role } from '../users/entities/role.enum';

describe('FileService (authorization regressions)', () => {
  const build = () => {
    const fileRepo = { findOne: jest.fn(), findBy: jest.fn(), delete: jest.fn() };
    const classroomRepo = { findOne: jest.fn() };
    const studentClassroomRepo = { findOne: jest.fn() };
    const announcementRepo = { findOne: jest.fn() };
    const assignmentRepo = { findOne: jest.fn() };
    const chatParticipantRepo = { findOne: jest.fn() };

    const service = new FileService(
      fileRepo as any,
      classroomRepo as any,
      studentClassroomRepo as any,
      announcementRepo as any,
      assignmentRepo as any,
      chatParticipantRepo as any,
    );

    return { service, fileRepo, classroomRepo, studentClassroomRepo, assignmentRepo };
  };

  it('blocks Teacher B from reading Teacher A private unlinked file', async () => {
    const { service, fileRepo } = build();
    fileRepo.findOne.mockResolvedValue({
      id: 'f1',
      userId: 'teacher-a',
      key: 'k1',
    });

    await expect(
      service.getFile('f1', { id: 'teacher-b', role: Role.Teacher } as any),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks Student B from reading Student A assignment submission file', async () => {
    const { service, fileRepo, assignmentRepo } = build();
    fileRepo.findOne.mockResolvedValue({
      id: 'f1',
      userId: 'student-a',
      assignmentId: 'asg-1',
      key: 'k1',
    });
    assignmentRepo.findOne.mockResolvedValue({
      id: 'asg-1',
      studentId: 'student-a',
      announcement: { teacherId: 'teacher-a', classroom: { teacherId: 'teacher-a' } },
    });

    await expect(
      service.getFile('f1', { id: 'student-b', role: Role.Student } as any),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks Teacher B from deleting Teacher A files', async () => {
    const { service, fileRepo } = build();
    fileRepo.findBy.mockResolvedValue([{ id: 'f1', userId: 'teacher-a', key: 'k1' }]);

    await expect(
      service.deleteFiles(['f1'], { id: 'teacher-b', role: Role.Teacher } as any),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks students from deleting submitted/graded assignment files while allowing owning teacher (SEC-12)', async () => {
    const { service, fileRepo, assignmentRepo } = build();
    fileRepo.findBy.mockResolvedValue([
      { id: 'f-sub', userId: 'student-a', assignmentId: 'asg-1', key: 'k-sub' },
    ]);
    assignmentRepo.findOne.mockResolvedValue({
      id: 'asg-1',
      studentId: 'student-a',
      announcement: { teacherId: 'teacher-a', classroom: { teacherId: 'teacher-a' } },
    });

    await expect(
      service.deleteFiles(['f-sub'], { id: 'student-a', role: Role.Student } as any),
    ).rejects.toThrow(ForbiddenException);

    const gcsConfig = require('./gcs.config');
    jest.spyOn(gcsConfig, 'getBucket').mockReturnValue({
      file: () => ({ delete: jest.fn().mockResolvedValue(undefined) }),
    });
    fileRepo.delete.mockResolvedValue({ affected: 1 });

    await expect(
      service.deleteFiles(['f-sub'], { id: 'teacher-a', role: Role.Teacher } as any),
    ).resolves.toBeUndefined();
  });
});

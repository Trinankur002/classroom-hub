import { HttpException } from '@nestjs/common';
import { AssignmentService } from './assignment.service';
import { Role } from '../users/entities/role.enum';

describe('AssignmentService (enrollment & grading regressions)', () => {
  const build = () => {
    const assignmentRepo = {
      findOne: jest.fn(),
      manager: { transaction: jest.fn((fn) => fn({ count: jest.fn(), create: jest.fn(), save: jest.fn() })) },
    };
    const announcementRepo = { findOne: jest.fn() };
    const studentClassroomRepo = { findOne: jest.fn() };
    const userRepo = { findOne: jest.fn() };
    const fileService = {};
    const eventService = { createEvent: jest.fn() };

    const service = new AssignmentService(
      assignmentRepo as any,
      announcementRepo as any,
      studentClassroomRepo as any,
      userRepo as any,
      fileService as any,
      eventService as any,
    );

    return { service, assignmentRepo, announcementRepo, studentClassroomRepo, userRepo };
  };

  it('rejects submitting to a non-assignment announcement', async () => {
    const { service, userRepo, announcementRepo } = build();
    userRepo.findOne.mockResolvedValue({ id: 's1', role: Role.Student });
    announcementRepo.findOne.mockResolvedValue({ id: 'a1', isAssignment: false, classroomId: 'c1' });

    await expect(
      service.submitAssignment('a1', { id: 's1', role: Role.Student } as any, []),
    ).rejects.toThrow(HttpException);
  });

  it('rejects submitting or listing assignments for a non-enrolled classroom', async () => {
    const { service, userRepo, announcementRepo, studentClassroomRepo } = build();
    userRepo.findOne.mockResolvedValue({ id: 's1', role: Role.Student });
    announcementRepo.findOne.mockResolvedValue({ id: 'a1', isAssignment: true, classroomId: 'c-other' });
    studentClassroomRepo.findOne.mockResolvedValue(null);

    await expect(
      service.submitAssignment('a1', { id: 's1', role: Role.Student } as any, []),
    ).rejects.toThrow('You are not enrolled in this classroom.');

    await expect(
      service.getPendingForClassroomForStudent('c-other', { id: 's1', role: Role.Student } as any),
    ).rejects.toThrow('You are not enrolled in this classroom.');
  });

  it('rejects negative grades in gradeSubmission', async () => {
    const { service, assignmentRepo, announcementRepo } = build();
    assignmentRepo.findOne.mockResolvedValue({ id: 'sub-1', announcementId: 'a1', createdAt: new Date() });
    announcementRepo.findOne.mockResolvedValue({ id: 'a1', teacherId: 't1', totalMarks: 100 });

    await expect(
      service.gradeSubmission('sub-1', { id: 't1', role: Role.Teacher } as any, { grade: -5 }),
    ).rejects.toThrow('Grade cannot be negative.');
  });
});

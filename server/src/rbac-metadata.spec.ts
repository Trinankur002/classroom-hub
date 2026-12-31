import { ROLES_KEY } from './auth/roles.decorator';
import { Role } from './users/entities/role.enum';
import { EventsController } from './event/event.controller';
import { AssignmentsController } from './assignments/assignments.controller';
import { ClassroomsController } from './classrooms/classrooms.controller';
import { LiveSessionController } from './live-session/live-session.controller';
import { DoubtsController } from './doubts/doubts.controller';

describe('Controller RBAC metadata regressions', () => {
  it('restricts GET /events/new-doubts strictly to Role.Teacher (SEC-01)', () => {
    expect(Reflect.getMetadata(ROLES_KEY, EventsController.prototype.getNewDoubtsEventsForTeacher)).toEqual([
      Role.Teacher,
    ]);
  });

  it('restricts teacher-only Classroom mutation routes', () => {
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.create)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.createAnnouncement)).toEqual([
      Role.Teacher,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.createAnnouncementWithFiles)).toEqual([
      Role.Teacher,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.deleteFiles)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.deleteClassRoom)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.removeStudentFromClassroom)).toEqual([
      Role.Teacher,
    ]);
  });

  it('restricts Assignment routes to appropriate roles', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.submitAssignment)).toEqual([
      Role.Student,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.getPendingForClassroomForStudent)).toEqual([
      Role.Student,
    ]);
    expect(
      Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.getSubmittedForClassroomForStudent),
    ).toEqual([Role.Student]);
    expect(
      Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.getAllPendingAssignmentsForStudent),
    ).toEqual([Role.Student]);
    expect(Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.getMissedForClassroomForStudent)).toEqual([
      Role.Student,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.getAllMissedForStudent)).toEqual([
      Role.Student,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.getAllSubmitedAssignments)).toEqual([
      Role.Teacher,
      Role.Student,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.getPendingStudentsForAnnouncement)).toEqual([
      Role.Teacher,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.gradeSubmission)).toEqual([Role.Teacher]);
  });

  it('restricts teacher-only LiveSession management routes', () => {
    expect(Reflect.getMetadata(ROLES_KEY, LiveSessionController.prototype.getTeacherActiveSession)).toEqual([
      Role.Teacher,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, LiveSessionController.prototype.startSession)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, LiveSessionController.prototype.approveParticipant)).toEqual([
      Role.Teacher,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, LiveSessionController.prototype.endSession)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, LiveSessionController.prototype.removeParticipant)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, LiveSessionController.prototype.moderateParticipant)).toEqual([
      Role.Teacher,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, LiveSessionController.prototype.getWaitingRoom)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, LiveSessionController.prototype.getRaisedHands)).toEqual([Role.Teacher]);
  });

  it('restricts doubt creation strictly to Role.Student', () => {
    expect(Reflect.getMetadata(ROLES_KEY, DoubtsController.prototype.createDoubtWithFiles)).toEqual([Role.Student]);
  });
});

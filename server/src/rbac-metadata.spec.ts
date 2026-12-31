import { ROLES_KEY } from './auth/roles.decorator';
import { Role } from './users/entities/role.enum';
import { EventsController } from './event/event.controller';
import { AssignmentsController } from './assignments/assignments.controller';
import { ClassroomsController } from './classrooms/classrooms.controller';

describe('Controller RBAC metadata regressions', () => {
  it('restricts GET /events/new-doubts strictly to Role.Teacher (SEC-01)', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, EventsController.prototype.getNewDoubtsEventsForTeacher);
    expect(roles).toEqual([Role.Teacher]);
  });

  it('restricts teacher-only Classroom and Assignment mutation routes', () => {
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.create)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.deleteClassRoom)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, ClassroomsController.prototype.removeStudentFromClassroom)).toEqual([Role.Teacher]);
    expect(Reflect.getMetadata(ROLES_KEY, AssignmentsController.prototype.gradeSubmission)).toEqual([Role.Teacher]);
  });
});

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Institution } from 'src/institutions/entities/institution.entity';
import { User } from 'src/users/entities/user.entity';
import { Classroom } from 'src/classrooms/entities/classroom.entity';
import { StudentClassroom } from 'src/classrooms/entities/student-classroom.entity';
import { Assignment } from 'src/assignments/assignment.entity';
import { Doubts } from 'src/doubts/doubts.entity';
import { LiveSession } from 'src/live-session/entities/live-session.entity';
import { AuditLog } from 'src/audit/entities/audit-log.entity';
import { UsersModule } from 'src/users/users.module';
import { AuthModule } from 'src/auth/auth.module';
import { EmailModule } from 'src/email/email.module';
import { ClassroomsModule } from 'src/classrooms/classrooms.module';
import { LiveSessionModule } from 'src/live-session/live-session.module';
import { AppService } from 'src/app.service';
import { AdminController, AdminPublicSettingsController } from './admin.controller';
import { InstitutionScopeController } from './institution-scope.controller';
import { AdminDashboardService } from './admin-dashboard.service';
import { AdminInstitutionsService } from './admin-institutions.service';
import { AdminUsersService } from './admin-users.service';
import { AdminAuditService } from './admin-audit.service';
import { AdminAuthLogsService } from './admin-auth-logs.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Institution,
      User,
      Classroom,
      StudentClassroom,
      Assignment,
      Doubts,
      LiveSession,
      AuditLog,
    ]),
    UsersModule,
    AuthModule,
    EmailModule,
    ClassroomsModule,
    LiveSessionModule,
  ],
  controllers: [
    AdminPublicSettingsController,
    AdminController,
    InstitutionScopeController,
  ],
  providers: [
    AdminDashboardService,
    AdminInstitutionsService,
    AdminUsersService,
    AdminAuditService,
    AdminAuthLogsService,
    AppService,
  ],
})
export class AdminModule {}

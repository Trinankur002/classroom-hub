import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Request,
  UploadedFiles,
  UseGuards,
  UseInterceptors
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiParam } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { Role } from 'src/users/entities/role.enum';
import { AssignmentService } from './assignment.service';
import { AssignmentSubmissionStatus } from './assignment.entity';
import { GradeSubmissionDto } from './dto/grade-submission.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentService) { }

  @Post(':announcementid/submit')
  @Roles(Role.Student)
  @ApiParam({ name: 'announcementid' })
  @UseInterceptors(FilesInterceptor("files", 10, {
    limits: { fileSize: 100 * 1024 * 1024 },
  }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        files: {
          type: "array",
          items: { type: "string", format: "binary" },
        },
      },
    },
  })
  submitAssignment(
    @Param('announcementid', new ParseUUIDPipe()) announcementid: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Request() req,
  ) {
    return this.assignmentsService.submitAssignment(announcementid, (req as any).user, files);
  }

  @Get('allsubmited/:announcementid')
  @Roles(Role.Teacher, Role.Student)
  @ApiParam({ name: 'announcementid' })
  getAllSubmitedAssignments(@Request() req, @Param('announcementid', new ParseUUIDPipe()) announcementid: string) {
    if (req.user.role !== Role.Student) {
      return this.assignmentsService.getAllSubmitedAssignmentsForAnnouncement(announcementid, (req as any).user);
    }
    else {
      return this.assignmentsService.getAssignmentSubmissionForStudentForAnnouncement(announcementid, (req as any).user);
    }
  }

  @Get('pending/student/:classroomid')
  @Roles(Role.Student)
  @ApiParam({ name: 'classroomid' })
  getPendingForClassroomForStudent(@Request() req, @Param('classroomid', new ParseUUIDPipe()) classroomid: string) {
    return this.assignmentsService.getPendingForClassroomForStudent(classroomid, (req as any).user);
  }

  @Get('submitted/student/:classroomid')
  @Roles(Role.Student)
  @ApiParam({ name: 'classroomid' })
  getSubmittedForClassroomForStudent(@Request() req, @Param('classroomid', new ParseUUIDPipe()) classroomid: string) {
    return this.assignmentsService.getSubmittedForClassroomForStudent(classroomid, (req as any).user);
  }

  @Get('all/pending/student')
  @Roles(Role.Student)
  getAllPendingAssignmentsForStudent(@Request() req) {
    return this.assignmentsService.getAllPendingAssignmentsForStudent((req as any).user);
  }

  @Get('missed/student/:classroomid')
  @Roles(Role.Student)
  @ApiParam({ name: 'classroomid' })
  getMissedForClassroomForStudent(@Request() req, @Param('classroomid', new ParseUUIDPipe()) classroomid: string) {
    return this.assignmentsService.getMissedForClassroomForStudent(classroomid, (req as any).user)
  }

  @Get('all/missed/student')
  @Roles(Role.Student)
  getAllMissedForStudent(@Request() req) {
    return this.assignmentsService.getAllMissedForStudent((req as any).user)
  }

  @Get('all/studentlist/pending/:announcementid')
  @Roles(Role.Teacher)
  @ApiParam({ name: 'announcementid' })
  getPendingStudentsForAnnouncement(@Request() req, @Param('announcementid', new ParseUUIDPipe()) announcementid: string) {
    return this.assignmentsService.getPendingStudentsForAnnouncement(announcementid, (req as any).user);
  }

  @Patch('submission/:submissionId/grade')
  @Roles(Role.Teacher)
  @ApiParam({ name: 'submissionId' })
  @ApiBody({ type: GradeSubmissionDto })
  gradeSubmission(
    @Request() req,
    @Param('submissionId', new ParseUUIDPipe()) submissionId: string,
    @Body() body: GradeSubmissionDto,
  ) {
    return this.assignmentsService.gradeSubmission(submissionId, (req as any).user, body);
  }
}

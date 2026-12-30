import { Module } from "@nestjs/common";
import { FileEntity } from "./file.entity";
import { TypeOrmModule } from "@nestjs/typeorm";
import { FileService } from "./file.service";
import { FileController } from "./file.controller";
import { Classroom } from "src/classrooms/entities/classroom.entity";
import { StudentClassroom } from "src/classrooms/entities/student-classroom.entity";
import { ClassroomAnnouncement } from "src/classrooms/entities/classroom-announcement.entity";
import { Assignment } from "src/assignments/assignment.entity";
import { ChatParticipant } from "src/chat/entities/chat-participant.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      FileEntity,
      Classroom,
      StudentClassroom,
      ClassroomAnnouncement,
      Assignment,
      ChatParticipant,
    ]),
  ],
  providers: [FileService],
  controllers: [FileController],
  exports: [FileService],
})
export class FileModule {}
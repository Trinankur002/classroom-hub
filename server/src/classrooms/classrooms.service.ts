import { Injectable, NotFoundException, ConflictException, ForbiddenException, forwardRef, Inject, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Classroom } from './entities/classroom.entity';
import { CreateClassroomDto } from './dto/create-classroom.dto';
import { User } from '../users/entities/user.entity';
import { StudentClassroom } from './entities/student-classroom.entity';
import { Role } from '../users/entities/role.enum';
import { IClassroom, IClassroomComment, IClassroomUser } from './classrooms.interface';
import { ClassroomAnnouncement } from './entities/classroom-announcement.entity';
import { CreateAnnouncementDto } from './dto/create-announcement.dto'; // Import CreateAnnouncementDto
import { FileEntity } from '../fileServices/file.entity'; // Import FileEntity
import { FileService } from '../fileServices/file.service'; // Import FileService
import { assertValidEducationalFiles, sanitizeFilename } from '../fileServices/file-validation';
import { getBucket } from 'src/fileServices/gcs.config';
import { v4 as uuid } from 'uuid';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UsersService } from 'src/users/users.service';
import { EventService } from 'src/event/event.service';
import { EventType } from 'src/event/event.interface';
import { ChatService } from 'src/chat/chat.service';
import { ChatGateway } from 'src/chat/chat.gateway';
import { Assignment } from 'src/assignments/assignment.entity';
import { Doubts } from 'src/doubts/doubts.entity';
import { LiveSession } from 'src/live-session/entities/live-session.entity';
import { ChatRoom } from 'src/chat/entities/chat-room.entity';
import { ChatParticipant } from 'src/chat/entities/chat-participant.entity';
import { Institution } from 'src/institutions/entities/institution.entity';

@Injectable()
export class ClassroomsService {
  private readonly logger = new Logger(ClassroomsService.name);

  constructor(
    @InjectRepository(Classroom)
    private classroomsRepository: Repository<Classroom>,
    @InjectRepository(StudentClassroom)
    private studentClassroomsRepository: Repository<StudentClassroom>,
    @InjectRepository(ClassroomAnnouncement)
    private classroomAnnouncementsRepository: Repository<ClassroomAnnouncement>,
    @InjectRepository(Assignment)
    private assignmentRepository: Repository<Assignment>,
    @InjectRepository(Doubts)
    private doubtsRepository: Repository<Doubts>,
    @InjectRepository(LiveSession)
    private liveSessionRepository: Repository<LiveSession>,
    @InjectRepository(ChatRoom)
    private chatRoomRepository: Repository<ChatRoom>,
    @InjectRepository(ChatParticipant)
    private chatParticipantRepository: Repository<ChatParticipant>,
    private fileService: FileService,
    private userService: UsersService,
    @Inject(forwardRef(() => EventService))
    private readonly eventService: EventService,
    private readonly chatService: ChatService,
    @Inject(forwardRef(() => ChatGateway))
    private readonly chatGateway: ChatGateway,
    @Optional()
    @InjectRepository(Institution)
    private readonly institutionRepository?: Repository<Institution>,
  ) { }

  async create(
    createClassroomDto: CreateClassroomDto,
    teacher: User,
  ): Promise<Classroom> {
    const institutionId = teacher.institutionId ?? null;

    if (institutionId && this.institutionRepository) {
      const institution = await this.institutionRepository.findOne({
        where: { id: institutionId },
        select: ['id', 'maxClassrooms'],
      });
      if (institution?.maxClassrooms) {
        const currentCount = await this.classroomsRepository.count({
          where: { institutionId },
        });
        if (currentCount >= institution.maxClassrooms) {
          throw new ForbiddenException(
            `Institution classroom limit (${institution.maxClassrooms}) has been reached.`,
          );
        }
      }
    }

    const { nanoid } = await import('nanoid');
    const joinCode = nanoid(10);
    const classroom = this.classroomsRepository.create({
      ...createClassroomDto,
      teacherId: teacher.id,
      institutionId,
      joinCode,
    });
    const savedClassroom = await this.classroomsRepository.save(classroom);

    await this.chatService.createClassroomChat(
      savedClassroom.id,
      teacher.id
    );

    return savedClassroom;
  }

  async findByJoinCode(joinCode: string): Promise<Classroom | null> {
    return this.classroomsRepository.findOne({ where: { joinCode } });
  }

  async join(joinCode: string, student: User): Promise<StudentClassroom> {

    const classroom = await this.classroomsRepository.findOne({ where: { joinCode } });
    if (!classroom) {
      throw new NotFoundException('Classroom not found.');
    }

    if (student.role !== Role.Student) {
      throw new ConflictException('Only students can join a classroom.');
    }

    // Strict tenant isolation: students can only join classrooms within the same institution scope
    const studentInst = student.institutionId ?? null;
    const classroomInst = classroom.institutionId ?? null;
    if (studentInst !== classroomInst) {
      throw new ForbiddenException(
        'You cannot join a classroom belonging to a different institution.',
      );
    }

    const existing = await this.studentClassroomsRepository.findOne({
      where: { classroomId: classroom.id, studentId: student.id },
    });

    if (existing) {
      throw new ConflictException('Student is already in this classroom.');
    }

    const studentClassroom = this.studentClassroomsRepository.create({
      classroomId: classroom.id,
      studentId: student.id,
    });

    const classroomEntity = await this.studentClassroomsRepository.save(studentClassroom);
    await this.classroomsRepository.query(
      `UPDATE classrooms SET "studentCount" = "studentCount" + 1 WHERE id = $1`,
      [classroom.id],
    );

    await this.chatService.addParticipantToClassroomChat(
      classroom.id,
      student.id
    );

    this.eventService.createEvent({
      type: EventType.STUDENT_JOINED,
      actorId: student.id,
      classroomId: classroom.id,
      targetUserId: student.id,
    }).catch((err) => this.logger.warn(`Failed to emit STUDENT_JOINED event: ${err?.message || err}`));

    return classroomEntity;

  }

  async findAllForUser(user: User): Promise<IClassroom[]> {
    if (user.role === Role.Teacher) {
      return this.classroomsRepository
        .createQueryBuilder('classroom')
        .leftJoinAndSelect('classroom.teacher', 'teacher')
        .select([
          'classroom.id',
          'classroom.name',
          'classroom.joinCode',
          'classroom.createdAt',
          'classroom.updatedAt',
          'classroom.description',
          'classroom.studentCount',
          'teacher.id',
          'teacher.name',
        ])
        .where('classroom.teacherId = :teacherId', { teacherId: user.id })
        .getMany();
    }

    if (user.role === Role.Student) {
      const studentClassrooms = await this.studentClassroomsRepository.find({
        where: { studentId: user.id },
        relations: ['classroom', 'classroom.teacher'],
      });

      // Map the results to the IClassroom interface
      return studentClassrooms.map((sc) => {
        const classroom = sc.classroom;
        return {
          id: classroom.id,
          name: classroom.name,
          description: classroom.description,
          joinCode: classroom.joinCode,
          teacherId: classroom.teacherId,
          teacher: {
            id: classroom.teacher.id,
            name: classroom.teacher.name,
          },
          createdAt: classroom.createdAt,
          updatedAt: classroom.updatedAt,
        };
      });
    }

    return [];
  }

  async getClassRoomdetails(classroomId: string, user: User): Promise<IClassroom> {
    if (user.role === Role.Teacher) {
      const classroom = await this.classroomsRepository
        .createQueryBuilder('classroom')
        .leftJoinAndSelect('classroom.teacher', 'teacher')
        .select([
          'classroom.id',
          'classroom.name',
          'classroom.joinCode',
          'classroom.createdAt',
          'classroom.updatedAt',
          'classroom.description',
          'classroom.studentCount',
          'classroom.teacherId',
          'teacher.id',
          'teacher.name',
        ])
        .where('classroom.id = :classroomId', { classroomId })
        .andWhere('classroom.teacherId = :teacherId', { teacherId: user.id })
        .getOne();

      if (!classroom) {
        throw new NotFoundException(`Classroom with id ${classroomId} not found`);
      }

      return {
        id: classroom.id,
        name: classroom.name,
        description: classroom.description,
        joinCode: classroom.joinCode,
        teacherId: classroom.teacherId,
        teacher: {
          id: classroom.teacher.id,
          name: classroom.teacher.name,
        },
        studentCount: classroom.studentCount,
        createdAt: classroom.createdAt,
        updatedAt: classroom.updatedAt,
      };
    }

    if (user.role === Role.Student) {
      const studentClassroom = await this.studentClassroomsRepository.findOne({
        where: { classroomId, studentId: user.id },
        relations: ['classroom', 'classroom.teacher'],
      });

      if (!studentClassroom) {
        throw new NotFoundException(
          `Classroom with id ${classroomId} not found for this student`,
        );
      }

      const classroom = studentClassroom.classroom;

      return {
        id: classroom.id,
        name: classroom.name,
        description: classroom.description,
        joinCode: classroom.joinCode,
        teacherId: classroom.teacherId,
        teacher: {
          id: classroom.teacher.id,
          name: classroom.teacher.name,
        },
        studentCount: classroom.studentCount,
        createdAt: classroom.createdAt,
        updatedAt: classroom.updatedAt,
      };
    }

    throw new NotFoundException(`Classroom with id ${classroomId} not found`);
  }

  async createAnnouncement(
    data: CreateAnnouncementDto,
    user: User,
  ): Promise<ClassroomAnnouncement> {
    return this.classroomAnnouncementsRepository.manager.transaction(
      async (manager) => {
        // 1. Validate classroom existence and teacher ownership
        const classroom = await manager.findOne(Classroom, {
          where: { id: data.classroomId, teacherId: user.id },
        });

        if (!classroom) {
          throw new NotFoundException(
            `Classroom with ID "${data.classroomId}" not found or you are not the teacher.`,
          );
        }

        // Ensure only teachers can create announcements
        if (user.role !== Role.Teacher) {
          throw new ForbiddenException('Only teachers can create announcements.');
        }

        // 2. Create and save the announcement shell to get an ID
        const announcement = manager.create(ClassroomAnnouncement, {
          name: data.name,
          description: data.description,
          classroomId: data.classroomId,
          teacherId: user.id,
        });
        if (data.isAssignment) {
          announcement.isAssignment = true;
          announcement.dueDate = data.dueDate;
          announcement.totalMarks = data.totalMarks;
        }
        const savedAnnouncement = await manager.save(announcement);

        // 3. Associate files if provided (only unique files owned by the current user)
        if (data.filesIds?.length) {
          const uniqueFileIds = Array.from(new Set(data.filesIds));
          const ownedFiles = await manager.find(FileEntity, {
            where: { id: In(uniqueFileIds), userId: user.id },
            select: ['id'],
          });
          if (ownedFiles.length !== uniqueFileIds.length) {
            throw new ForbiddenException('You can only attach files that you uploaded.');
          }
          await manager.update(
            FileEntity,
            { id: In(uniqueFileIds), userId: user.id },
            { announcementId: savedAnnouncement.id },
          );
        }

        if (savedAnnouncement.isAssignment) {
          this.eventService.createEvent({
            type: EventType.ASSIGNMENT_CREATED,
            actorId: user.id,
            classroomId: data.classroomId,
            announcementId: savedAnnouncement.id,
          }).catch((err) => this.logger.warn(`Failed to emit ASSIGNMENT_CREATED event: ${err?.message || err}`));
        } else if (!savedAnnouncement.isAssignment) {
          this.eventService.createEvent({
            type: EventType.ANNOUNCEMENT_POSTED,
            actorId: user.id,
            classroomId: data.classroomId,
            announcementId: savedAnnouncement.id,
          }).catch((err) => this.logger.warn(`Failed to emit ANNOUNCEMENT_POSTED event: ${err?.message || err}`));
        }

        // 4. Reload the announcement with relations
        const finalAnnouncement = await manager.findOne(ClassroomAnnouncement, {
          where: { id: savedAnnouncement.id },
          relations: ['files', 'teacher'],
        });

        if (!finalAnnouncement) {
          throw new NotFoundException(
            `Announcement with ID "${savedAnnouncement.id}" could not be found after creation.`,
          );
        }

        return finalAnnouncement;
      },
    );
  }

  async createAnnouncementWithFiles(
    data: CreateAnnouncementDto,
    files: Express.Multer.File[],
    user: User,
  ): Promise<ClassroomAnnouncement> {
    assertValidEducationalFiles(files);

    return this.classroomAnnouncementsRepository.manager.transaction(async (manager) => {
      // 1. Validate classroom ownership
      const classroom = await manager.findOne(Classroom, {
        where: { id: data.classroomId, teacherId: user.id },
      });

      if (!classroom) {
        throw new NotFoundException(`Classroom not found or unauthorized`);
      }

      if (user.role !== Role.Teacher) {
        throw new ForbiddenException('Only teachers can create announcements.');
      }

      // --- 2. Save announcement (FIXED LOGIC) ---

      // Use local variables to explicitly determine final boolean values.
      let isAssignment = data.isAssignment === true;
      let isNote = data.isNote === true;

      // Backend Safety Check: Enforce exclusivity, prioritizing assignment.
      if (isAssignment && isNote) {
        isNote = false;
      }

      const announcement = manager.create(ClassroomAnnouncement, {
        name: data.name,
        description: data.description,
        classroomId: data.classroomId,
        teacherId: user.id,

        // FIX: Explicitly set boolean fields to ensure FALSE values are saved correctly.
        isAssignment: isAssignment,
        isNote: isNote,

        // Due date only applies if it is an assignment
        dueDate: isAssignment ? data.dueDate : undefined,
        totalMarks: isAssignment ? data.totalMarks : undefined,
      });

      const savedAnnouncement = await manager.save(announcement);

      // 3. Upload files + save metadata (parallelized)
      if (files?.length) {
        await Promise.all(
          files.map(async (file) => {
            const safeName = sanitizeFilename(file.originalname);
            const fileKey = `${uuid()}-${safeName}`;
            const gcsBucket = getBucket();
            const blob = gcsBucket.file(fileKey);

            await blob.save(file.buffer, {
              contentType: file.mimetype,
              resumable: false,
            });

            const [url] = await blob.getSignedUrl({
              action: "read",
              expires: Date.now() + 365 * 24 * 60 * 60 * 1000, // 1 year
            });

            await manager.save(FileEntity, {
              name: safeName,
              role: user.role,
              userId: user.id,
              key: fileKey,
              url,
              size: file.size,
              mimetype: file.mimetype,
              announcementId: savedAnnouncement.id,
            });
          }),
        );
      }

      // 4. Reload announcement with relations
      const finalAnnouncement = await manager.findOne(ClassroomAnnouncement, {
        where: { id: savedAnnouncement.id },
        relations: ["files", "teacher"],
        select: {
          id: true,
          name: true,
          description: true,
          classroomId: true,
          teacherId: true,
          isAssignment: true,
          isNote: true,
          dueDate: true,
          totalMarks: true,
          createdAt: true,
          updatedAt: true,
          teacher: {
            id: true,
            name: true,
            email: true,
            role: true,
            avatarUrl: true,
            createdAt: true,
          },
          files: {
            id: true,
            name: true,
            key: true,
            url: true,
            size: true,
            mimetype: true,
            createdAt: true,
          },
        },
      });

      // 5. Event Logging
      if (savedAnnouncement.isAssignment) {
        this.eventService.createEvent({
          type: EventType.ASSIGNMENT_CREATED,
          actorId: user.id,
          classroomId: data.classroomId,
          announcementId: savedAnnouncement.id,
        }).catch((err) => this.logger.warn(`Failed to emit ASSIGNMENT_CREATED event: ${err?.message || err}`));
      } else {
        // Covers both Note and General Announcement (when neither isAssignment nor isNote is true)
        this.eventService.createEvent({
          type: EventType.ANNOUNCEMENT_POSTED,
          actorId: user.id,
          classroomId: data.classroomId,
          announcementId: savedAnnouncement.id,
        }).catch((err) => this.logger.warn(`Failed to emit ANNOUNCEMENT_POSTED event: ${err?.message || err}`));
      }

      if (!finalAnnouncement) {
        throw new NotFoundException(
          `Announcement with ID "${savedAnnouncement.id}" could not be found after creation.`,
        );
      }
      return finalAnnouncement;
    });
  }

  async getAnnouncements(
    classroomId: string | string[],
    conditions: Record<string, any> = {},
    page?: number,
    count?: number
  ): Promise<ClassroomAnnouncement[]> {

    const whereClause: any = { ...conditions };

    // Handle single or multiple classroom IDs
    if (Array.isArray(classroomId)) {
      whereClause.classroomId = In(classroomId);
    } else {
      whereClause.classroomId = classroomId;
    }

    const paginationOptions =
      page && count
        ? {
          skip: (page - 1) * count,
          take: count,
        }
        : {};

    try {
      const announcements = await this.classroomAnnouncementsRepository.find({
        where: whereClause,
        relations: ["files", "teacher"],
        order: { createdAt: "DESC" },
        ...paginationOptions,
        select: {
          id: true,
          name: true,
          description: true,
          classroomId: true,
          teacherId: true,
          isAssignment: true,
          dueDate: true,
          totalMarks: true,
          isNote: true,
          createdAt: true,
          updatedAt: true,
          teacher: {
            id: true,
            name: true,
            email: true,
            role: true,
            avatarUrl: true,
            createdAt: true,
          },
          files: {
            id: true,
            name: true,
            key: true,
            url: true,
            size: true,
            mimetype: true,
            createdAt: true,
          },
        },
      });

      return announcements;
    } catch (error) {
      throw new Error("Failed to fetch announcements: " + error);
    }
  }

  async getAssignmentAnnouncementsForUser(
    user: User,
    classroomId?: string,
  ): Promise<ClassroomAnnouncement[]> {
    if (user.role === Role.Teacher) {
      if (classroomId) {
        const classroom = await this.classroomsRepository.findOne({
          where: { id: classroomId, teacherId: user.id },
        });
        if (!classroom) {
          throw new ForbiddenException('You are not authorized to view assignments for this classroom.');
        }
        return this.getAnnouncements(classroomId, { isAssignment: true });
      }

      const classrooms = await this.classroomsRepository.find({
        where: { teacherId: user.id },
        select: ['id'],
      });
      const classroomIds = classrooms.map((c) => c.id);
      if (!classroomIds.length) {
        return [];
      }
      return this.getAnnouncements(classroomIds, { isAssignment: true });
    }

    if (user.role === Role.Student) {
      if (classroomId) {
        const membership = await this.studentClassroomsRepository.findOne({
          where: { classroomId, studentId: user.id },
        });
        if (!membership) {
          throw new ForbiddenException('You are not authorized to view assignments for this classroom.');
        }
        return this.getAnnouncements(classroomId, { isAssignment: true });
      }

      const memberships = await this.studentClassroomsRepository.find({
        where: { studentId: user.id },
        select: ['classroomId'],
      });
      const classroomIds = memberships.map((m) => m.classroomId);
      if (!classroomIds.length) {
        return [];
      }
      return this.getAnnouncements(classroomIds, { isAssignment: true });
    }

    return [];
  }

  async getNotesForStudent(
    {
      user,
      classroomId,
      page,
      count,
    }: {
      user: User;
      classroomId?: string;
      page?: number;
      count?: number;
    }
  ): Promise<ClassroomAnnouncement[]> {
    let classrooms: IClassroom[] = [];
    let announcements: ClassroomAnnouncement[] = [];

    if (!classroomId) {
      classrooms = await this.findAllForUser(user);

      const classroomIds = classrooms.map(classroom => classroom.id);
      if (!classroomIds.length) {
        return [];
      }
      announcements = await this.getAnnouncements(classroomIds, { isNote: true }, page, count);
    }
    else if (classroomId) {
      await this.assertUserBelongsToClassroom(user.id, classroomId);
      announcements = await this.getAnnouncements(classroomId, { isNote: true }, page, count);
    }
    return announcements;
  }

  async getAnnouncement(announcementId: string, user: User): Promise<ClassroomAnnouncement> {
    const announcement = await this.classroomAnnouncementsRepository.findOne({
      where: { id: announcementId },
      relations: ['files', 'teacher'],
      select: {
        id: true,
        name: true,
        description: true,
        classroomId: true,
        teacherId: true,
        isAssignment: true,
        dueDate: true,
        totalMarks: true,
        isNote: true,
        comments: true,
        createdAt: true,
        updatedAt: true,
        teacher: {
          id: true,
          name: true,
          email: true,
          role: true,
          avatarUrl: true,
          createdAt: true,
        },
        files: {
          id: true,
          name: true,
          key: true,
          url: true,
          size: true,
          mimetype: true,
          createdAt: true,
        },
      },
    });

    if (!announcement) {
      throw new NotFoundException(`Announcement with id ${announcementId} not found`);
    }

    await this.assertUserBelongsToClassroom(user.id, announcement.classroomId);

    // Defense-in-depth: strip any legacy password hash from stored JSONB comments before returning
    if (Array.isArray(announcement.comments)) {
      announcement.comments = announcement.comments.map((comment: any) => ({
        ...comment,
        sender: this.sanitizeUserSnapshot(comment.sender),
        ...(comment.mentionedUser
          ? { mentionedUser: this.sanitizeUserSnapshot(comment.mentionedUser) }
          : {}),
      }));
    }

    return announcement;
  }

  private sanitizeUserSnapshot(user: any): any {
    if (!user || typeof user !== 'object') return user;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl ?? null,
      createdAt: user.createdAt,
    };
  }

  async addCommentToAnouncement(data: CreateCommentDto, user: User): Promise<ClassroomAnnouncement> {
    // 1. Authorization: Fetch announcement and classroom to ensure user access
    const announcement = await this.classroomAnnouncementsRepository.findOne({
      where: { id: data.announcementId },
      relations: ['classroom'],
    });
    if (!announcement) {
      throw new NotFoundException(`Announcement with id ${data.announcementId} not found`);
    }

    // Check if the user is the teacher or a student in the classroom
    if (user.role === Role.Student) {
      // For a student, check if they are enrolled in the classroom
      const isStudentInClass = await this.studentClassroomsRepository.findOne({
        where: {
          classroomId: announcement.classroomId,
          studentId: user.id,
        },
      });

      if (!isStudentInClass) {
        throw new ForbiddenException(`You are not authorized to comment on this announcement.`);
      }
    } else if (user.role === Role.Teacher) {
      if (announcement.classroom.teacherId !== user.id) {
        throw new ForbiddenException(`You are not authorized to comment on this announcement.`);
      }
    } else {
      throw new ForbiddenException(`You are not authorized to comment on this announcement.`);
    }

    // 2. Retrieve mentioned user if applicable and verify they belong to this classroom
    let mentionedUser: User | null = null;
    if (data.mentionedUserId) {
      mentionedUser = await this.userService.findById(data.mentionedUserId);
      if (!mentionedUser) {
        throw new NotFoundException(`User with id ${data.mentionedUserId} not found`);
      }
      await this.assertUserBelongsToClassroom(mentionedUser.id, announcement.classroomId);
    }
    const newComment: IClassroomComment = {
      content: data.content,
      sender: this.sanitizeUserSnapshot(user),
      time: new Date(data.time),
    };

    if (mentionedUser) {
      newComment.mentionedUser = this.sanitizeUserSnapshot(mentionedUser);

      this.eventService.createEvent({
        type: EventType.MENTION,
        actorId: user.id,
        targetUserId: mentionedUser.id,
        classroomId: announcement.classroomId,
        announcementId: announcement.id,
        metadata: { newComment }
      }).catch((err) => this.logger.warn(`Failed to emit MENTION event: ${err?.message || err}`));
    }
    if (!announcement.comments) {
      announcement.comments = [];
    }

    announcement.comments.push(newComment);
    const savedAnnouncement = await this.classroomAnnouncementsRepository.save(announcement);

    // Ensure any pre-existing legacy JSONB comments are also stripped before returning
    if (Array.isArray(savedAnnouncement.comments)) {
      savedAnnouncement.comments = savedAnnouncement.comments.map((comment: any) => ({
        ...comment,
        sender: this.sanitizeUserSnapshot(comment.sender),
        ...(comment.mentionedUser
          ? { mentionedUser: this.sanitizeUserSnapshot(comment.mentionedUser) }
          : {}),
      }));
    }

    return savedAnnouncement;
  }

  async getAllClassroomUsers(
    classroomId: string,
    currentUser: User,
  ): Promise<IClassroomUser[]> {
    // Find the classroom and its teacher
    const classroom = await this.classroomsRepository.findOne({
      where: { id: classroomId },
      relations: ['teacher'],
    });

    if (!classroom) {
      throw new NotFoundException(`Classroom with id ${classroomId} not found`);
    }

    // Authorization: Only allow the teacher or an enrolled student to see the list of users.
    const isTeacher = classroom.teacherId === currentUser.id;
    const isStudentInClass = await this.studentClassroomsRepository.findOne({
      where: { classroomId, studentId: currentUser.id },
    });

    if (!isTeacher && !isStudentInClass) {
      throw new ForbiddenException(
        'You are not authorized to view the users of this classroom.',
      );
    }

    const teacher = classroom.teacher;

    // Find all students in the classroom
    const studentClassrooms = await this.studentClassroomsRepository.find({
      where: { classroomId },
      relations: ['student'],
    });

    const students = studentClassrooms.map((sc) => sc.student);

    const users: IClassroomUser[] = [];

    // Add the teacher to the list
    if (teacher) {
      users.push({
        id: teacher.id,
        name: teacher.name,
        email: teacher.email,
        role: 'Teacher',
        avatarUrl: teacher.avatarUrl,
        createdAt: teacher.createdAt,
      });
    }

    // Add all students to the list
    students.forEach((student) => {
      if (student) {
        users.push({
          id: student.id,
          name: student.name,
          email: student.email,
          role: 'Student',
          avatarUrl: student.avatarUrl,
          createdAt: student.createdAt,
        });
      }
    });

    return users;
  }

  async deleteAnnouncement(announcementId: string, user: User): Promise<void> {
    const announcement = await this.classroomAnnouncementsRepository.findOne({
      where: { id: announcementId },
      relations: ['files'],
    });

    if (!announcement) {
      throw new NotFoundException('Announcement not found.');
    }

    if (announcement.teacherId !== user.id || user.role !== Role.Teacher) {
      throw new ForbiddenException('You do not have permission to delete this announcement.');
    }

    const fileIds = announcement.files.map(file => file.id);
    if (fileIds.length > 0) {
      await this.fileService.deleteFiles(fileIds, user);
    }

    await this.eventService.deleteEventsForAnnouncement(announcement.id);
    await this.classroomAnnouncementsRepository.delete(announcement.id);
  }

  async removeStudentFromClassroom(
    classroomId: string,
    studentId: string,
    user: User,
  ): Promise<void> {
    const classroom = await this.classroomsRepository.findOne({ where: { id: classroomId } });
    if (!classroom) {
      throw new NotFoundException('Classroom not found.');
    }

    const isOwnerTeacher = user.role === Role.Teacher && classroom.teacherId === user.id;
    const isSelfLeave = user.role === Role.Student && user.id === studentId;
    if (!isOwnerTeacher && !isSelfLeave) {
      throw new ForbiddenException('You are not authorized to remove this student from the classroom.');
    }

    const existing = await this.studentClassroomsRepository.findOne({
      where: { classroomId: classroom.id, studentId: studentId },
    });

    if (!existing) {
      throw new ConflictException('Student is not in this classroom.');
    }

    await this.studentClassroomsRepository.delete({
      classroomId: classroom.id,
      studentId: studentId,
    });

    // Atomic non-negative decrement after deletion
    await this.classroomsRepository.query(
      `UPDATE classrooms SET "studentCount" = GREATEST("studentCount" - 1, 0) WHERE id = $1`,
      [classroom.id],
    );
    this.eventService.createEvent({
      type: EventType.STUDENT_REMOVED,
      actorId: user.id,
      classroomId: classroom.id,
      targetUserId: studentId,
    }).catch((err) => this.logger.warn(`Failed to emit STUDENT_REMOVED event: ${err?.message || err}`));

    await this.chatService.removeParticipantFromClassroomChat(
      classroom.id,
      studentId
    );

    await this.chatGateway.notifyStudentRemovedFromClassroom(
      classroom.id,
      studentId,
    );

    return;
  }

  async leaveClassroom(classroomId: string, user: User): Promise<void> {
    if (user.role !== Role.Student) {
      throw new ForbiddenException('You are not a Student');
    }
    await this.removeStudentFromClassroom(classroomId, user.id, user)
    this.eventService.createEvent({
      type: EventType.STUDENT_LEFT,
      actorId: user.id,
      classroomId: classroomId,
    }).catch((err) => this.logger.warn(`Failed to emit STUDENT_LEFT event: ${err?.message || err}`));
    return;
  }

  async deleteClassroom(classroomId: string, user: User): Promise<void> {
    if (user.role !== Role.Teacher) {
      throw new ForbiddenException('You are not a Teacher');
    }
    const classroom = await this.classroomsRepository.findOne({
      where: { id: classroomId, teacherId: user.id },
    });

    if (!classroom) {
      throw new NotFoundException('Classroom not found or you are not the teacher.');
    }

    await this.deleteClassroomWithCleanup(classroomId);
  }

  /**
   * Transactional classroom deletion that collects linked GCS object keys before
   * deleting database rows, then removes GCS objects best-effort after commit.
   */
  async deleteClassroomWithCleanup(classroomId: string): Promise<void> {
    let gcsKeys: string[] = [];

    try {
      const manager = this.classroomsRepository.manager;
      if (manager?.transaction) {
        gcsKeys = await manager.transaction(async (tx) => {
          const rows = (await tx.query(
            `SELECT DISTINCT f.key
             FROM files f
             LEFT JOIN classroom_announcements ca ON ca.id = f."announcementId"
             LEFT JOIN assignments a ON a.id = f."assignmentId"
             LEFT JOIN classroom_announcements aca ON aca.id = a."announcementId"
             LEFT JOIN doubts d ON d.id = f."doubtId"
             LEFT JOIN messages m ON m.id = f."messageId"
             LEFT JOIN chat_rooms cr ON cr.id = m."roomId"
             WHERE f."classroomId" = $1
                OR ca."classroomId" = $1
                OR aca."classroomId" = $1
                OR d."classroomId" = $1
                OR cr."classroomId" = $1`,
            [classroomId],
          )) as Array<{ key?: string }>;

          const keys = (Array.isArray(rows) ? rows : [])
            .map((row) => row?.key)
            .filter((k): k is string => Boolean(k));

          // Clean up explicit references before deleting classroom (remaining child tables cascade)
          await tx.query(
            `DELETE FROM events
             WHERE "classroomId" = $1
                OR "announcementId" IN (SELECT id FROM classroom_announcements WHERE "classroomId" = $1)`,
            [classroomId],
          );
          await tx.query(
            `DELETE FROM files
             WHERE "classroomId" = $1
                OR "announcementId" IN (SELECT id FROM classroom_announcements WHERE "classroomId" = $1)`,
            [classroomId],
          );
          await tx.delete(ClassroomAnnouncement, { classroomId });
          await tx.delete(StudentClassroom, { classroomId });
          await tx.delete(Classroom, { id: classroomId });

          return keys;
        });
      } else {
        // Fallback path for lightweight unit-test mocks without EntityManager.transaction
        const announcements = await this.classroomAnnouncementsRepository.find({
          where: { classroomId },
          select: ['id'],
        });

        for (const announcement of announcements) {
          await this.eventService.deleteEventsForAnnouncement(announcement.id);
        }

        await this.eventService.deleteEventsForClassroom(classroomId);
        await this.classroomAnnouncementsRepository.delete({ classroomId });
        await this.studentClassroomsRepository.delete({ classroomId });
        await this.classroomsRepository.delete(classroomId);
      }
    } catch (error) {
      this.logger.error(
        `Failed to delete classroom ${classroomId}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }

    if (gcsKeys.length > 0 && this.fileService.deleteKeysBestEffort) {
      await this.fileService.deleteKeysBestEffort(gcsKeys);
    }
  }

  async getStudentIds(classroomId: string): Promise<string[]> {
    const studentClassrooms = await this.studentClassroomsRepository.find({
      where: { classroomId },
      relations: ['student'],
    });

    const studentIds = studentClassrooms
      .filter((sc) => sc.student)
      .map((sc) => sc.student.id);

    return studentIds;
  }

  async assertUserBelongsToClassroom(userId: string, classroomId: string): Promise<void> {
    const classroom = await this.classroomsRepository.findOne({
      where: { id: classroomId },
      select: ['id', 'teacherId'],
    });

    if (!classroom) {
      throw new NotFoundException(`Classroom with id ${classroomId} not found`);
    }

    if (classroom.teacherId === userId) {
      return;
    }

    const membership = await this.studentClassroomsRepository.findOne({
      where: { classroomId, studentId: userId },
      select: ['id'],
    });

    if (!membership) {
      throw new ForbiddenException('You are not authorized to access this classroom chat.');
    }
  }

  async getClassroomOverview(classroomId: string, user: User) {
    const classroom = await this.getClassRoomdetails(classroomId, user);

    const [recentAnnouncements, recentDoubts, activeLiveSession, chatRoom] = await Promise.all([
      this.classroomAnnouncementsRepository.find({
        where: { classroomId },
        relations: ['files', 'teacher'],
        select: {
          id: true,
          name: true,
          description: true,
          classroomId: true,
          dueDate: true,
          isAssignment: true,
          isNote: true,
          updatedAt: true,
          createdAt: true,
          teacher: {
            id: true,
            name: true,
            avatarUrl: true,
          },
          files: {
            id: true,
          },
        },
        order: { createdAt: 'DESC' },
        take: 3,
      }),
      this.doubtsRepository.find({
        where:
          user.role === Role.Student
            ? { classroomId, studentId: user.id }
            : { classroomId },
        relations: ['student'],
        select: {
          id: true,
          classroomId: true,
          doubtDescribtion: true,
          messages: true,
          createdAt: true,
          updatedAt: true,
          student: {
            id: true,
            name: true,
            avatarUrl: true,
          },
        },
        order: { updatedAt: 'DESC' },
        take: 3,
      }),
      this.liveSessionRepository.findOne({
        where: {
          classroomId,
          isActive: true,
        },
        order: { createdAt: 'DESC' },
      }),
      this.chatRoomRepository.findOne({
        where: {
          classroomId,
        },
      }),
    ]);

    const announcementsCount = await this.classroomAnnouncementsRepository.count({
      where: { classroomId },
    });
    const assignments = await this.classroomAnnouncementsRepository.find({
      where: { classroomId, isAssignment: true },
      order: { createdAt: 'DESC' },
      take: 10,
    });
    const assignmentIds = assignments.map((assignment) => assignment.id);
    const assignmentCount = assignments.length
      ? await this.classroomAnnouncementsRepository.count({
          where: { classroomId, isAssignment: true },
        })
      : 0;
    const materialsCount = await this.classroomAnnouncementsRepository.count({
      where: { classroomId, isNote: true },
    });
    const doubtsCount = await this.doubtsRepository.count({
      where: { classroomId },
    });
    const submissions = assignmentIds.length
      ? await this.assignmentRepository.find({
          where: { announcementId: In(assignmentIds) },
          select: ['announcementId', 'studentId'],
        })
      : [];

    const chatParticipantCount = chatRoom
      ? await this.chatParticipantRepository.count({
          where: { roomId: chatRoom.id },
        })
      : 0;

    const submissionCountByAnnouncement = submissions.reduce((acc, submission) => {
      acc[submission.announcementId] = (acc[submission.announcementId] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const teacherPanel =
      user.role === Role.Teacher
        ? {
            pendingAssignments: assignments
              .map((assignment) => ({
                id: assignment.id,
                title: assignment.name,
                dueDate: assignment.dueDate,
                classroomId: assignment.classroomId,
                submissionCount: submissionCountByAnnouncement[assignment.id] || 0,
                pendingStudentsCount: Math.max(
                  (classroom.studentCount || 0) - (submissionCountByAnnouncement[assignment.id] || 0),
                  0,
                ),
                createdAt: assignment.createdAt,
              }))
              .filter((assignment) => assignment.pendingStudentsCount > 0)
              .sort((a, b) => b.pendingStudentsCount - a.pendingStudentsCount)
              .slice(0, 5),
          }
        : null;

    const studentPanel =
      user.role === Role.Student
        ? {
            pendingAssignments: await this.getStudentAssignmentsByStatus(classroomId, user, 'pending', 5),
            missedAssignments: await this.getStudentAssignmentsByStatus(classroomId, user, 'missed', 5),
            recentMaterials: (
              await this.classroomAnnouncementsRepository.find({
                where: { classroomId, isNote: true },
                relations: ['files', 'teacher'],
                order: { createdAt: 'DESC' },
                take: 5,
              })
            ).map((announcement) => this.toAnnouncementPreview(announcement)),
          }
        : null;

    return {
      classroom,
      counts: {
        students: classroom.studentCount || 0,
        announcements: announcementsCount,
        assignments: assignmentCount,
        doubts: doubtsCount,
        materials: materialsCount,
      },
      activeLiveSession: activeLiveSession
        ? {
            sessionId: activeLiveSession.id,
            classroomId: activeLiveSession.classroomId,
            roomName: activeLiveSession.roomName,
            isActive: activeLiveSession.isActive,
          }
        : null,
      chat: chatRoom
        ? {
            roomId: chatRoom.id,
            participantCount: chatParticipantCount,
          }
        : null,
      recentAnnouncements: recentAnnouncements.map((announcement) =>
        this.toAnnouncementPreview(announcement),
      ),
      recentAssignments: assignments.slice(0, 3).map((assignment) => ({
        id: assignment.id,
        title: assignment.name,
        dueDate: assignment.dueDate,
        createdAt: assignment.createdAt,
        pendingStudentsCount: Math.max(
          (classroom.studentCount || 0) - (submissionCountByAnnouncement[assignment.id] || 0),
          0,
        ),
        submissionCount: submissionCountByAnnouncement[assignment.id] || 0,
        isAssignment: true,
      })),
      recentDoubts: recentDoubts.map((doubt) => ({
        id: doubt.id,
        classroomId: doubt.classroomId,
        doubtDescribtion: doubt.doubtDescribtion,
        createdAt: doubt.createdAt,
        updatedAt: doubt.updatedAt,
        messageCount: doubt.messages?.length || 0,
        student: doubt.student
          ? {
              id: doubt.student.id,
              name: doubt.student.name,
              avatarUrl: doubt.student.avatarUrl,
            }
          : null,
      })),
      teacherPanel,
      studentPanel,
    };
  }

  private async getStudentAssignmentsByStatus(
    classroomId: string,
    user: User,
    status: 'pending' | 'missed',
    limit: number,
  ) {
    const now = new Date();
    const announcements = await this.classroomAnnouncementsRepository.find({
      where: {
        classroomId,
        isAssignment: true,
      },
      relations: ['files', 'teacher'],
      order: { dueDate: 'ASC', createdAt: 'DESC' },
      take: 30,
    });

    const submissions = await this.assignmentRepository.find({
      where: {
        studentId: user.id,
        announcementId: In(announcements.map((item) => item.id)),
      },
      select: ['announcementId'],
    });
    const submittedIds = new Set(submissions.map((item) => item.announcementId));

    return announcements
      .filter((announcement) => {
        if (submittedIds.has(announcement.id)) {
          return false;
        }
        if (!announcement.dueDate) {
          return status === 'pending';
        }
        return status === 'pending'
          ? new Date(announcement.dueDate) >= now
          : new Date(announcement.dueDate) < now;
      })
      .slice(0, limit)
      .map((announcement) => this.toAnnouncementPreview(announcement));
  }

  private toAnnouncementPreview(announcement: ClassroomAnnouncement) {
    return {
      id: announcement.id,
      title: announcement.name,
      description: announcement.description,
      classroomId: announcement.classroomId,
      dueDate: announcement.dueDate,
      isAssignment: announcement.isAssignment,
      isNote: announcement.isNote,
      updatedAt: announcement.updatedAt,
      createdAt: announcement.createdAt,
      fileCount: announcement.files?.length || 0,
    };
  }
}

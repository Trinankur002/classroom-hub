import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    Logger,
    NotFoundException,
} from "@nestjs/common";
import { v4 as uuid } from "uuid";
import { Express } from "express";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { FileEntity } from "./file.entity";
import { User } from "src/users/entities/user.entity";
import { getBucket } from "./gcs.config";
import { assertValidEducationalFile, sanitizeFilename } from "./file-validation";
import { Classroom } from "src/classrooms/entities/classroom.entity";
import { StudentClassroom } from "src/classrooms/entities/student-classroom.entity";
import { ClassroomAnnouncement } from "src/classrooms/entities/classroom-announcement.entity";
import { Assignment } from "src/assignments/assignment.entity";
import { ChatParticipant } from "src/chat/entities/chat-participant.entity";

@Injectable()
export class FileService {
    private readonly logger = new Logger(FileService.name);

    constructor(
        @InjectRepository(FileEntity)
        private fileRepo: Repository<FileEntity>,
        @InjectRepository(Classroom)
        private classroomRepo: Repository<Classroom>,
        @InjectRepository(StudentClassroom)
        private studentClassroomRepo: Repository<StudentClassroom>,
        @InjectRepository(ClassroomAnnouncement)
        private announcementRepo: Repository<ClassroomAnnouncement>,
        @InjectRepository(Assignment)
        private assignmentRepo: Repository<Assignment>,
        @InjectRepository(ChatParticipant)
        private chatParticipantRepo: Repository<ChatParticipant>,
    ) { }

    async uploadFile(file: Express.Multer.File, user: User, metadata: Partial<FileEntity> = {}) {
        assertValidEducationalFile(file);

        const safeName = sanitizeFilename(file.originalname);
        const fileKey = `${uuid()}-${safeName}`;
        const gcsBucket = getBucket();
        const blob = gcsBucket.file(fileKey);

        try {
            await blob.save(file.buffer, {
                contentType: file.mimetype,
                resumable: false,
            });

            // Signed URL valid for 1 year
            const [url] = await blob.getSignedUrl({
                action: "read",
                expires: Date.now() + 365 * 24 * 60 * 60 * 1000,
            });

            const saved = await this.fileRepo.save({
                name: safeName,
                role: user.role,
                userId: user.id,
                url,
                key: fileKey,
                size: file.size,
                mimetype: file.mimetype,
                ...metadata,
            });

            return saved;
        } catch (err) {
            this.logger.error("Upload failed", err.stack || err.message);
            throw err;
        }
    }

    private async canUserAccessClassroom(userId: string, classroomId: string): Promise<boolean> {
        const classroom = await this.classroomRepo.findOne({
            where: { id: classroomId },
            select: ["id", "teacherId"],
        });
        if (!classroom) return false;
        if (classroom.teacherId === userId) return true;

        const membership = await this.studentClassroomRepo.findOne({
            where: { classroomId, studentId: userId },
            select: ["id"],
        });
        return Boolean(membership);
    }

    private async canUserReadFile(file: FileEntity, user: User): Promise<boolean> {
        if (file.userId === user.id) return true;

        // Assignment submissions: ONLY the student owner or the classroom's owning teacher
        if (file.assignmentId) {
            const assignment = await this.assignmentRepo.findOne({
                where: { id: file.assignmentId },
                relations: ["announcement", "announcement.classroom"],
            });
            if (!assignment) return false;
            return (
                assignment.studentId === user.id ||
                assignment.announcement?.teacherId === user.id ||
                assignment.announcement?.classroom?.teacherId === user.id
            );
        }

        // Announcement attachments: teacher or enrolled student of that classroom
        if (file.announcementId) {
            const announcement = await this.announcementRepo.findOne({
                where: { id: file.announcementId },
                select: ["id", "classroomId", "teacherId"],
            });
            if (!announcement) return false;
            if (announcement.teacherId === user.id) return true;
            return this.canUserAccessClassroom(user.id, announcement.classroomId);
        }

        // Direct classroom-linked files
        if (file.classroomId) {
            return this.canUserAccessClassroom(user.id, file.classroomId);
        }

        // Doubt attachments: ONLY the student who asked or the classroom's teacher
        if (file.doubt) {
            if (file.doubt.studentId === user.id) return true;
            if (file.doubt.classroomId) {
                const classroom = await this.classroomRepo.findOne({
                    where: { id: file.doubt.classroomId },
                    select: ["id", "teacherId"],
                });
                return classroom?.teacherId === user.id;
            }
            return false;
        }

        // Chat message attachments: ONLY participants of that chat room
        if (file.message?.roomId) {
            const participant = await this.chatParticipantRepo.findOne({
                where: { roomId: file.message.roomId, userId: user.id },
                select: ["id"],
            });
            return Boolean(participant);
        }

        return false;
    }

    private async canUserDeleteFile(file: FileEntity, user: User): Promise<boolean> {
        // Prevent students from deleting files attached to submitted/graded assignments
        if (file.assignmentId) {
            const assignment = await this.assignmentRepo.findOne({
                where: { id: file.assignmentId },
                relations: ["announcement", "announcement.classroom"],
            });
            if (assignment) {
                const isOwningTeacher =
                    assignment.announcement?.teacherId === user.id ||
                    assignment.announcement?.classroom?.teacherId === user.id;
                if (isOwningTeacher) return true;
                // Students cannot delete submission artifacts once submitted/graded
                if (assignment.studentId === user.id) return false;
            }
        }

        if (file.userId === user.id) return true;

        if (file.announcementId) {
            const announcement = await this.announcementRepo.findOne({
                where: { id: file.announcementId },
                select: ["id", "teacherId"],
            });
            if (announcement && announcement.teacherId === user.id) return true;
        }

        if (file.classroomId) {
            const classroom = await this.classroomRepo.findOne({
                where: { id: file.classroomId },
                select: ["id", "teacherId"],
            });
            if (classroom && classroom.teacherId === user.id) return true;
        }

        return false;
    }

    async getFile(fileId: string, user: User) {
        const file = await this.fileRepo.findOne({
            where: { id: fileId },
            relations: ["doubt", "message"],
        });
        if (!file) {
            throw new NotFoundException("File not found");
        }

        const allowed = await this.canUserReadFile(file, user);
        if (!allowed) {
            throw new ForbiddenException("You do not have access to this file");
        }

        const gcsBucket = getBucket();
        const blob = gcsBucket.file(file.key);
        const [url] = await blob.getSignedUrl({
            action: "read",
            expires: Date.now() + 24 * 60 * 60 * 1000, // valid for 1 day
        });

        this.logger.debug(`Signed URL generated for fileId=${fileId}`);

        return {
            id: file.id,
            name: file.name,
            description: file.description,
            role: file.role,
            classroomId: file.classroomId,
            announcementId: file.announcementId,
            assignmentId: file.assignmentId,
            userId: file.userId,
            key: file.key,
            url: file.url,
            size: file.size,
            mimetype: file.mimetype,
            createdAt: file.createdAt,
            updatedAt: file.updatedAt,
            signedUrl: url,
        };
    }

    async getFileMetadata(fileId: string): Promise<FileEntity | null> {
        return this.fileRepo.findOne({ where: { id: fileId } });
    }

    async saveFileMetadata(file: FileEntity): Promise<FileEntity> {
        return this.fileRepo.save(file);
    }

    async saveFileAnnouncementId(fileIds: string[], announcementId: string): Promise<FileEntity[]> {
        const files = await this.fileRepo.findBy({ id: In(fileIds) });

        if (!files.length) {
            throw new NotFoundException('No files found with given IDs');
        }

        files.forEach(file => {
            file.announcementId = announcementId;
        });

        return this.fileRepo.save(files);
    }

    async deleteFiles(fileIds: string[], user: User): Promise<void> {
        if (!fileIds || fileIds.length === 0) {
            throw new BadRequestException("File IDs array cannot be empty.");
        }

        const filesToDelete = await this.fileRepo.findBy({ id: In(fileIds) });

        if (filesToDelete.length !== fileIds.length) {
            const notFoundIds = fileIds.filter(id => !filesToDelete.some(file => file.id === id));
            this.logger.warn(`Attempted to delete non-existent files: ${notFoundIds.join(', ')}`);
        }

        // Batch authorization check before deleting anything
        for (const file of filesToDelete) {
            const canDelete = await this.canUserDeleteFile(file, user);
            if (!canDelete) {
                throw new ForbiddenException(`You do not have permission to delete file with ID: ${file.id}`);
            }
        }

        const gcsBucket = getBucket();

        const deletionPromises = filesToDelete.map(async (file) => {
            try {
                const blob = gcsBucket.file(file.key);
                await blob.delete({ ignoreNotFound: true });
                await this.fileRepo.delete(file.id);
                this.logger.debug(`Deleted file ${file.id}`);
            } catch (err) {
                this.logger.error(`Failed to delete file ${file.id} from GCS or DB.`, err.stack || err.message);
                throw err;
            }
        });

        try {
            await Promise.all(deletionPromises);
            this.logger.log(`Deleted batch of ${filesToDelete.length} files.`);
        } catch (err) {
            this.logger.error("A batch deletion failed. Some files may not have been deleted.", err.stack || err.message);
            throw new Error("Failed to delete all files due to an internal error.");
        }
    }

    async deleteKeysBestEffort(keys: string[]): Promise<void> {
        const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
        if (!uniqueKeys.length) {
            return;
        }

        let gcsBucket: ReturnType<typeof getBucket>;
        try {
            gcsBucket = getBucket();
        } catch (err) {
            this.logger.warn(
                `Skipping GCS blob cleanup (bucket unavailable): ${err instanceof Error ? err.message : String(err)}`,
            );
            return;
        }

        const results = await Promise.allSettled(
            uniqueKeys.map((key) => gcsBucket.file(key).delete({ ignoreNotFound: true })),
        );

        const failed = results.filter((r) => r.status === 'rejected').length;
        if (failed > 0) {
            this.logger.warn(
                `GCS best-effort cleanup completed with ${failed}/${uniqueKeys.length} failure(s).`,
            );
        }
    }
}

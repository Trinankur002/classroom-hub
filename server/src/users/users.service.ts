import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { v4 as uuid } from 'uuid';
import { getBucket } from 'src/fileServices/gcs.config';
import { FileEntity } from 'src/fileServices/file.entity';
import { ChangePasswordDto } from 'src/auth/dto/changePassword.dto';
import * as bcrypt from 'bcrypt';
import { assertValidAvatarFile, sanitizeFilename } from 'src/fileServices/file-validation';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) { }

  private normalizeEmail(email: string): string {
    return (email || '').trim().toLowerCase();
  }

  async create(createUserDto: CreateUserDto): Promise<User> {
    const hashedPassword = await bcrypt.hash(createUserDto.password, 10);
    const user = this.usersRepository.create({
      ...createUserDto,
      email: this.normalizeEmail(createUserDto.email),
      password: hashedPassword,
    });
    return this.usersRepository.save(user);
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = this.normalizeEmail(email);
    if (!normalized) return null;

    const exact = await this.usersRepository.findOne({ where: { email: normalized } });
    if (exact) return exact;

    // Legacy fallback for any existing mixed-case email rows
    return this.usersRepository
      .createQueryBuilder('user')
      .where('LOWER(user.email) = :email', { email: normalized })
      .getOne();
  }

  async findByEmailWithInstitution(email: string): Promise<User | null> {
    const normalized = this.normalizeEmail(email);
    if (!normalized) return null;

    const exact = await this.usersRepository.findOne({
      where: { email: normalized },
      relations: ['institution'],
    });
    if (exact) return exact;

    return this.usersRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.institution', 'institution')
      .where('LOWER(user.email) = :email', { email: normalized })
      .getOne();
  }

  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async findByIdWithInstitution(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { id },
      relations: ['institution'],
    });
  }

  async recordLastLogin(userId: string): Promise<void> {
    await this.usersRepository.update(
      { id: userId },
      { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null },
    );
  }

  async recordFailedLogin(userId: string, maxAttempts = 5, lockDurationMs = 15 * 60 * 1000): Promise<{ attempts: number; lockedUntil: Date | null }> {
    const result = await this.usersRepository.query(
      `UPDATE users
       SET "failedLoginAttempts" = "failedLoginAttempts" + 1,
           "lockedUntil" = CASE
             WHEN "failedLoginAttempts" + 1 >= $2 THEN $3
             ELSE "lockedUntil"
           END
       WHERE id = $1
       RETURNING "failedLoginAttempts", "lockedUntil"`,
      [userId, maxAttempts, new Date(Date.now() + lockDurationMs)],
    );
    const row = Array.isArray(result) ? result[0]?.[0] ?? result[0] : undefined;
    return {
      attempts: Number(row?.failedLoginAttempts ?? 1),
      lockedUntil: row?.lockedUntil ? new Date(row.lockedUntil) : null,
    };
  }

  async updateName(userId: string, name: string): Promise<User> {
    const user = await this.findByIdWithInstitution(userId);
    if (!user) {
      throw new NotFoundException(`User with id ${userId} not found`);
    }
    user.name = name.trim();
    return this.usersRepository.save(user);
  }

  async markEmailVerified(userId: string): Promise<void> {
    await this.usersRepository.update({ id: userId }, { emailVerifiedAt: new Date() });
  }

  async incrementTokenVersion(userId: string): Promise<number> {
    const result = await this.usersRepository.query(
      `UPDATE users SET "tokenVersion" = "tokenVersion" + 1 WHERE id = $1 RETURNING "tokenVersion"`,
      [userId],
    );
    const row = Array.isArray(result) ? result[0]?.[0] ?? result[0] : undefined;
    return Number(row?.tokenVersion ?? 1);
  }

  async count(): Promise<number> {
    return this.usersRepository.count();
  }

  async changePassword(user: User, data: ChangePasswordDto) {
    const { oldPassword, newPassword } = data;
    const existingUser = await this.findByEmail(user.email);

    if (!existingUser || !(await bcrypt.compare(oldPassword, existingUser.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    existingUser.password = await bcrypt.hash(newPassword, 10);
    existingUser.passwordChangedAt = new Date();
    existingUser.tokenVersion = (existingUser.tokenVersion ?? 0) + 1;
    return this.usersRepository.save(existingUser);
  }

  async setPasswordById(userId: string, newPassword: string): Promise<User> {
    const existingUser = await this.findById(userId);

    if (!existingUser) {
      throw new UnauthorizedException('Invalid credentials');
    }

    existingUser.password = await bcrypt.hash(newPassword, 10);
    existingUser.passwordChangedAt = new Date();
    existingUser.tokenVersion = (existingUser.tokenVersion ?? 0) + 1;
    return this.usersRepository.save(existingUser);
  }

  async updateAvatar(user: User, file?: Express.Multer.File): Promise<User> {
    return await this.usersRepository.manager.transaction(async (manager) => {
      const me = await manager.findOne(User, { where: { id: user.id } });

      if (!me) {
        throw new NotFoundException(`User with id ${user.id} not found`);
      }

      if (!file) {
        return me;
      }

      assertValidAvatarFile(file);

      const safeName = sanitizeFilename(file.originalname);
      const fileKey = `${uuid()}-${safeName}`;

      // get GCS bucket
      const gcsBucket = getBucket();
      if (!gcsBucket) {
        throw new Error('GCS bucket not configured (getBucket() returned falsy)');
      }

      const blob = gcsBucket.file(fileKey);

      try {
        await blob.save(file.buffer, {
          contentType: file.mimetype,
          resumable: false,
        });

        const [url] = await blob.getSignedUrl({
          action: 'read',
          expires: Date.now() + 365 * 24 * 60 * 60 * 1000,
        });

        const fileEntity = manager.create(FileEntity, {
          name: safeName,
          role: me.role ?? user.role,
          userId: user.id,
          key: fileKey,
          url,
          size: file.size,
          mimetype: file.mimetype,
        });

        await manager.save(fileEntity);
        me.avatarUrl = url;
        return await manager.save(me);

      } catch (err) {
        throw new Error(`Failed to upload avatar: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  }

}

import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { SignUpDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import * as bcrypt from 'bcrypt';
import { Role } from '../users/entities/role.enum';
import { User } from 'src/users/entities/user.entity';
import { ChangePasswordDto } from './dto/changePassword.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyResetOtpDto } from './dto/verify-reset-otp.dto';
import { randomInt } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { PasswordResetOtp } from './entities/password-reset-otp.entity';
import { Repository, MoreThan } from 'typeorm';
import { EmailService } from 'src/email/email.service';
import { PlatformSettingsService } from 'src/platform/platform-settings.service';
import { InstitutionStatus } from 'src/institutions/entities/institution.entity';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly maxOtpAttempts = 5;

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private emailService: EmailService,
    @InjectRepository(PasswordResetOtp)
    private passwordResetOtpRepository: Repository<PasswordResetOtp>,
    @Optional()
    private platformSettingsService?: PlatformSettingsService,
  ) {}

  private buildTokenPayload(user: User) {
    return {
      sub: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
      institutionId: user.institutionId ?? null,
    };
  }

  async signUp(signUpDto: SignUpDto): Promise<{ access_token: string }> {
    if (this.platformSettingsService) {
      const publicSettings = await this.platformSettingsService.getPublic();
      if (publicSettings.maintenanceMode) {
        throw new ServiceUnavailableException(
          publicSettings.maintenanceMessage || 'Platform is currently under maintenance.',
        );
      }
      if (!publicSettings.allowPublicRegistration) {
        throw new ForbiddenException('Public registration is currently disabled.');
      }
    }

    const { name, password, role: rawRole } = signUpDto;
    const normalizedEmail = signUpDto.email.trim().toLowerCase();

    const existingUser = await this.usersService.findByEmail(normalizedEmail);
    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    // Normalize and validate requested role (only allow Teacher or Student from client)
    const normalizeRole = (r?: string): Role | undefined => {
      if (!r) return undefined;
      const v = r.toString().trim().toLowerCase();
      if (v === 'teacher') return Role.Teacher;
      if (v === 'student') return Role.Student;
      return undefined;
    };

    const requestedRole = normalizeRole(rawRole);

    if (rawRole && !requestedRole) {
      throw new BadRequestException('Invalid role. Allowed values: teacher, student');
    }

    if (requestedRole === Role.Teacher && this.platformSettingsService) {
      const publicSettings = await this.platformSettingsService.getPublic();
      if (!publicSettings.allowTeacherRegistration) {
        throw new ForbiddenException('Teacher self-registration is currently disabled.');
      }
    }

    // Never auto-elevate the first user; privileged roles are provisioned explicitly.
    const finalRole = requestedRole ?? Role.Student;

    const user = await this.usersService.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      role: finalRole,
    });

    return {
      access_token: this.jwtService.sign(this.buildTokenPayload(user)),
    };
  }

  async login(loginDto: LoginDto): Promise<{ access_token: string }> {
    const normalizedEmail = loginDto.email.trim().toLowerCase();
    const { password } = loginDto;
    const user = this.usersService.findByEmailWithInstitution
      ? await this.usersService.findByEmailWithInstitution(normalizedEmail)
      : await this.usersService.findByEmail(normalizedEmail);

    if (!user || !(await bcrypt.compare(password, user.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.isActive === false) {
      throw new ForbiddenException('Your account has been deactivated. Contact an administrator.');
    }

    if (
      user.role !== Role.SuperAdmin &&
      user.institution &&
      user.institution.status === InstitutionStatus.SUSPENDED
    ) {
      throw new ForbiddenException('Your institution is currently suspended.');
    }

    if (user.role !== Role.SuperAdmin && this.platformSettingsService) {
      const publicSettings = await this.platformSettingsService.getPublic();
      if (publicSettings.maintenanceMode) {
        throw new ServiceUnavailableException(
          publicSettings.maintenanceMessage || 'Platform is currently under maintenance.',
        );
      }
    }

    if (this.usersService.recordLastLogin) {
      await this.usersService.recordLastLogin(user.id);
    }

    return {
      access_token: this.jwtService.sign(this.buildTokenPayload(user)),
    };
  }

  async updateAvater(user: User, file?: Express.Multer.File) {
    const userWithAvatar = await this.usersService.updateAvatar(user, file);
    return {
      id: userWithAvatar.id,
      name: userWithAvatar.name,
      email: userWithAvatar.email,
      role: userWithAvatar.role,
      avatarUrl: userWithAvatar.avatarUrl,
      createdAt: userWithAvatar.createdAt
    }
  }

  async changePassword(user: User, data: ChangePasswordDto) {
    const updatedUser = await this.usersService.changePassword(user, data);
    return {
      access_token: this.jwtService.sign(this.buildTokenPayload(updatedUser)),
    };
  }

  async forgotPassword(
    forgotPasswordDto: ForgotPasswordDto,
  ): Promise<{ message: string }> {
    const normalizedEmail = forgotPasswordDto.email.trim().toLowerCase();
    const genericResponse = {
      message:
        'If an account with that email exists, a password reset OTP has been sent.',
    };

    const user = await this.usersService.findByEmail(normalizedEmail);

    if (!user) {
      this.logger.warn('Password reset requested for a non-existent account');
      return genericResponse;
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const requestCount = await this.passwordResetOtpRepository.count({
      where: {
        userId: user.id,
        createdAt: MoreThan(oneHourAgo),
      },
    });

    if (requestCount >= 3) {
      this.logger.warn(`Password reset rate limit reached for userId=${user.id}`);
      return genericResponse;
    }

    await this.passwordResetOtpRepository.update(
      { userId: user.id, used: false },
      { used: true },
    );

    const otp = this.generateSixDigitOtp();
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const otpRecord = this.passwordResetOtpRepository.create({
      userId: user.id,
      otpHash,
      expiresAt,
      used: false,
    });

    await this.passwordResetOtpRepository.save(otpRecord);

    try {
      await this.emailService.sendOtpEmail(user.email, otp);
    } catch (error) {
      this.logger.error(
        `Failed to send password reset OTP for userId=${user.id}`,
        error instanceof Error ? error.stack : String(error),
      );
      return genericResponse;
    }

    this.logger.log(`Password reset OTP issued for userId=${user.id}`);

    return genericResponse;
  }

  async resetPassword(
    resetPasswordDto: ResetPasswordDto,
  ): Promise<{ access_token: string }> {
    const normalizedEmail = resetPasswordDto.email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(normalizedEmail);

    if (!user) {
      throw new BadRequestException('Invalid OTP or expired OTP');
    }

    await this.validatePasswordResetOtp(user.id, resetPasswordDto.otp);

    const updatedUser = await this.usersService.setPasswordById(
      user.id,
      resetPasswordDto.newPassword,
    );
    await this.passwordResetOtpRepository.update({ userId: user.id }, { used: true });

    this.logger.log(`Password reset completed for userId=${user.id}`);

    return {
      access_token: this.jwtService.sign(this.buildTokenPayload(updatedUser)),
    };
  }

  async verifyResetOtp(
    verifyResetOtpDto: VerifyResetOtpDto,
  ): Promise<{ message: string }> {
    const normalizedEmail = verifyResetOtpDto.email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(normalizedEmail);

    if (!user) {
      throw new BadRequestException('Invalid OTP or expired OTP');
    }

    await this.validatePasswordResetOtp(user.id, verifyResetOtpDto.otp);

    return { message: 'OTP verified successfully' };
  }

  private generateSixDigitOtp(): string {
    return randomInt(0, 1000000).toString().padStart(6, '0');
  }

  private async validatePasswordResetOtp(
    userId: string,
    otp: string,
  ): Promise<PasswordResetOtp> {
    const otpRecord = await this.passwordResetOtpRepository.findOne({
      where: { userId },
      order: { createdAt: 'DESC' },
    });

    if (!otpRecord || otpRecord.used || otpRecord.expiresAt < new Date()) {
      throw new BadRequestException('Invalid OTP or expired OTP');
    }

    if ((otpRecord.attempts ?? 0) >= this.maxOtpAttempts) {
      await this.passwordResetOtpRepository.update({ id: otpRecord.id }, { used: true });
      throw new BadRequestException('Too many invalid OTP attempts. Please request a new OTP.');
    }

    const isOtpValid = await bcrypt.compare(otp, otpRecord.otpHash);

    if (!isOtpValid) {
      // Atomic increment in PostgreSQL to avoid TOCTOU races across concurrent requests / instances
      const result = await this.passwordResetOtpRepository.query(
        `UPDATE password_reset_otps
         SET attempts = attempts + 1,
             used = CASE WHEN attempts + 1 >= $2 THEN true ELSE used END
         WHERE id = $1 AND used = false
         RETURNING attempts, used`,
        [otpRecord.id, this.maxOtpAttempts],
      );

      const updatedRow = Array.isArray(result) ? result[0]?.[0] ?? result[0] : undefined;
      const nextAttempts = Number(updatedRow?.attempts ?? (otpRecord.attempts ?? 0) + 1);

      if (nextAttempts >= this.maxOtpAttempts) {
        throw new BadRequestException('Too many invalid OTP attempts. Please request a new OTP.');
      }

      throw new BadRequestException('Invalid OTP or expired OTP');
    }

    return otpRecord;
  }
}

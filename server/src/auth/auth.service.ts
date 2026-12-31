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
import { User, UserStatus } from 'src/users/entities/user.entity';
import { ChangePasswordDto } from './dto/changePassword.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyResetOtpDto } from './dto/verify-reset-otp.dto';
import { randomBytes, randomInt } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { PasswordResetOtp } from './entities/password-reset-otp.entity';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { AuthEventType } from './entities/auth-event.entity';
import { Repository, MoreThan, IsNull } from 'typeorm';
import { EmailService } from 'src/email/email.service';
import { PlatformSettingsService } from 'src/platform/platform-settings.service';
import { InstitutionStatus } from 'src/institutions/entities/institution.entity';
import { hashOpaqueToken, SessionClientMeta, SessionService } from './session.service';
import { AuthEventsService } from './auth-events.service';
import { SelfDeactivateDto } from './dto/self-deactivate.dto';

export interface AuthTokenResult {
  access_token: string;
  refreshToken?: string;
}

export interface PasswordResetDispatchResult {
  message: string;
  deliveryStatus:
    | 'sent'
    | 'rate_limited'
    | 'account_unavailable'
    | 'email_not_configured'
    | 'send_failed';
}

const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;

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
    @Optional()
    private sessionService?: SessionService,
    @Optional()
    private authEventsService?: AuthEventsService,
    @Optional()
    @InjectRepository(EmailVerificationToken)
    private emailVerificationRepo?: Repository<EmailVerificationToken>,
  ) {}

  private buildTokenPayload(user: User, sessionId?: string) {
    return {
      sub: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
      institutionId: user.institutionId ?? null,
      ...(sessionId ? { sid: sessionId } : {}),
    };
  }

  private assertAccountEligible(user: User, checkMaintenance = true) {
    if (user.deletedAt || user.status === UserStatus.ARCHIVED) {
      throw new ForbiddenException('Your account has been archived. Contact an administrator.');
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException(
        user.suspendedReason
          ? `Your account is suspended: ${user.suspendedReason}`
          : 'Your account has been suspended. Contact an administrator.',
      );
    }
    if (user.isActive === false || user.status === UserStatus.INACTIVE) {
      throw new ForbiddenException('Your account has been deactivated. Contact an administrator.');
    }
    if (user.role !== Role.SuperAdmin && user.institution) {
      if (user.institution.status === InstitutionStatus.SUSPENDED) {
        throw new ForbiddenException('Your institution is currently suspended.');
      }
      if (user.institution.status === InstitutionStatus.INACTIVE) {
        throw new ForbiddenException('Your institution is currently inactive.');
      }
    }
    if (checkMaintenance) {
      // maintenanceMode checked asynchronously by callers
    }
  }

  private async issueSessionTokens(
    user: User,
    meta?: SessionClientMeta,
  ): Promise<AuthTokenResult> {
    if (this.sessionService) {
      const { session, refreshToken } = await this.sessionService.createSession(
        user.id,
        meta || {},
      );
      return {
        access_token: this.jwtService.sign(this.buildTokenPayload(user, session.id)),
        refreshToken,
      };
    }

    return {
      access_token: this.jwtService.sign(this.buildTokenPayload(user)),
    };
  }

  async signUp(
    signUpDto: SignUpDto,
    meta?: SessionClientMeta,
  ): Promise<AuthTokenResult> {
    let requireVerification = false;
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
      requireVerification = Boolean(publicSettings.requireEmailVerification);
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

    if (this.emailVerificationRepo && this.emailService.isConfigured?.()) {
      await this.sendVerificationEmailForUser(user, meta).catch((err) => {
        this.logger.warn(`Failed sending verification email on signup for userId=${user.id}: ${String(err)}`);
      });
    }

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.SIGNUP_SUCCESS,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { role: user.role, requireVerification },
    });

    return this.issueSessionTokens(user, meta);
  }

  async login(
    loginDto: LoginDto,
    meta?: SessionClientMeta,
  ): Promise<AuthTokenResult> {
    const normalizedEmail = loginDto.email.trim().toLowerCase();
    const { password } = loginDto;
    const user = this.usersService.findByEmailWithInstitution
      ? await this.usersService.findByEmailWithInstitution(normalizedEmail)
      : await this.usersService.findByEmail(normalizedEmail);

    if (!user) {
      await this.authEventsService?.record({
        email: normalizedEmail,
        eventType: AuthEventType.LOGIN_FAILURE,
        success: false,
        reason: 'invalid_credentials',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      const waitMin = Math.max(
        Math.ceil((new Date(user.lockedUntil).getTime() - Date.now()) / 60_000),
        1,
      );
      await this.authEventsService?.record({
        userId: user.id,
        email: user.email,
        institutionId: user.institutionId ?? null,
        eventType: AuthEventType.LOGIN_LOCKED,
        success: false,
        reason: 'account_locked',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
      throw new ForbiddenException(
        `Account temporarily locked due to too many failed attempts. Try again in ${waitMin} minute(s).`,
      );
    }

    const passwordValid = await bcrypt.compare(password, user.password);
    if (!passwordValid) {
      const failState = this.usersService.recordFailedLogin
        ? await this.usersService.recordFailedLogin(user.id, MAX_FAILED_LOGINS, LOCK_DURATION_MS)
        : { attempts: 1, lockedUntil: null };
      await this.authEventsService?.record({
        userId: user.id,
        email: user.email,
        institutionId: user.institutionId ?? null,
        eventType: failState.lockedUntil
          ? AuthEventType.LOGIN_LOCKED
          : AuthEventType.LOGIN_FAILURE,
        success: false,
        reason: failState.lockedUntil ? 'lockout_triggered' : 'invalid_credentials',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        metadata: { attempts: failState.attempts },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    try {
      this.assertAccountEligible(user, false);
    } catch (err) {
      await this.authEventsService?.record({
        userId: user.id,
        email: user.email,
        institutionId: user.institutionId ?? null,
        eventType: AuthEventType.LOGIN_FAILURE,
        success: false,
        reason: err instanceof Error ? err.message : 'account_ineligible',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
      throw err;
    }

    if (user.role !== Role.SuperAdmin && this.platformSettingsService) {
      const publicSettings = await this.platformSettingsService.getPublic();
      if (publicSettings.maintenanceMode) {
        await this.authEventsService?.record({
          userId: user.id,
          email: user.email,
          institutionId: user.institutionId ?? null,
          eventType: AuthEventType.LOGIN_FAILURE,
          success: false,
          reason: 'maintenance_mode',
          ipAddress: meta?.ipAddress,
          userAgent: meta?.userAgent,
        });
        throw new ServiceUnavailableException(
          publicSettings.maintenanceMessage || 'Platform is currently under maintenance.',
        );
      }
      if (publicSettings.requireEmailVerification && !user.emailVerifiedAt) {
        await this.authEventsService?.record({
          userId: user.id,
          email: user.email,
          institutionId: user.institutionId ?? null,
          eventType: AuthEventType.LOGIN_FAILURE,
          success: false,
          reason: 'email_not_verified',
          ipAddress: meta?.ipAddress,
          userAgent: meta?.userAgent,
        });
        throw new ForbiddenException(
          'Please verify your email address before signing in.',
        );
      }
    }

    if (this.usersService.recordLastLogin) {
      await this.usersService.recordLastLogin(user.id);
    }

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.LOGIN_SUCCESS,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return this.issueSessionTokens(user, meta);
  }

  async refresh(
    rawRefreshToken: string,
    meta?: SessionClientMeta,
  ): Promise<AuthTokenResult> {
    if (!this.sessionService) {
      throw new ServiceUnavailableException('Session refresh is not available.');
    }

    const rotated = await this.sessionService.rotateSession(rawRefreshToken, meta || {});
    if (rotated.reuseDetected) {
      await this.authEventsService?.record({
        userId: rotated.previousSession.userId,
        eventType: AuthEventType.REFRESH_TOKEN_REUSE_DETECTED,
        success: false,
        reason: 'family_revoked',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        metadata: { familyId: rotated.previousSession.familyId },
      });
      throw new UnauthorizedException('Session compromised or revoked. Please sign in again.');
    }

    const user = await this.usersService.findByIdWithInstitution(rotated.nextSession.userId);
    if (!user) {
      await this.sessionService.revokeFamily(rotated.nextSession.familyId, 'user_missing');
      throw new UnauthorizedException('User account no longer exists.');
    }

    try {
      this.assertAccountEligible(user, false);
    } catch {
      await this.sessionService.revokeFamily(rotated.nextSession.familyId, 'account_ineligible');
      throw new UnauthorizedException('Account is no longer active.');
    }

    if (user.role !== Role.SuperAdmin && this.platformSettingsService) {
      const publicSettings = await this.platformSettingsService.getPublic();
      if (publicSettings.maintenanceMode) {
        throw new ServiceUnavailableException(
          publicSettings.maintenanceMessage || 'Platform is currently under maintenance.',
        );
      }
    }

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.TOKEN_REFRESHED,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return {
      access_token: this.jwtService.sign(this.buildTokenPayload(user, rotated.nextSession.id)),
      refreshToken: rotated.refreshToken,
    };
  }

  async logout(
    rawRefreshToken?: string,
    actor?: User | null,
    meta?: SessionClientMeta,
  ): Promise<{ success: true }> {
    let resolvedActor: User | null = actor ?? null;

    if (this.sessionService && rawRefreshToken) {
      const session = await this.sessionService.findByRefreshToken(rawRefreshToken);
      if (session) {
        if (!resolvedActor?.id) {
          resolvedActor = await this.usersService.findById(session.userId);
        }
        await this.sessionService.revokeFamily(session.familyId, 'user_logout');
      }
    } else if (this.sessionService && resolvedActor?.id && (resolvedActor as any).sessionId) {
      await this.sessionService.revokeSessionById(
        (resolvedActor as any).sessionId,
        resolvedActor.id,
        'user_logout',
      );
    }

    if (resolvedActor?.id) {
      await this.authEventsService?.record({
        userId: resolvedActor.id,
        email: resolvedActor.email,
        institutionId: resolvedActor.institutionId ?? null,
        eventType: AuthEventType.LOGOUT,
        success: true,
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
    }

    return { success: true };
  }

  async logoutAll(user: User, meta?: SessionClientMeta): Promise<{ success: true }> {
    if (this.usersService.incrementTokenVersion) {
      await this.usersService.incrementTokenVersion(user.id);
    }
    if (this.sessionService) {
      await this.sessionService.revokeAllForUser(user.id, 'logout_all');
    }

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.LOGOUT_ALL,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return { success: true };
  }

  async listMySessions(user: User) {
    if (!this.sessionService) {
      return [];
    }
    const currentSessionId = (user as any).sessionId || null;
    const sessions = await this.sessionService.listActiveForUser(user.id);
    return sessions.map((s) => ({
      ...s,
      isCurrent: currentSessionId ? s.id === currentSessionId : false,
    }));
  }

  async revokeMySession(user: User, sessionId: string, meta?: SessionClientMeta) {
    if (!this.sessionService) {
      return { success: false };
    }
    const revoked = await this.sessionService.revokeSessionById(sessionId, user.id, 'user_revoked');
    if (revoked) {
      await this.authEventsService?.record({
        userId: user.id,
        email: user.email,
        institutionId: user.institutionId ?? null,
        eventType: AuthEventType.SESSION_REVOKED,
        success: true,
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        metadata: { sessionId },
      });
    }
    return { success: revoked };
  }

  async updateProfile(user: User, name: string) {
    const updated = await this.usersService.updateName(user.id, name);
    return this.toSafeProfile(updated);
  }

  async selfDeactivate(user: User, dto: SelfDeactivateDto, meta?: SessionClientMeta) {
    if (user.role === Role.SuperAdmin) {
      throw new ForbiddenException(
        'SuperAdmin accounts cannot self-deactivate. Ask another SuperAdmin.',
      );
    }

    const existing = await this.usersService.findById(user.id);
    if (!existing || !(await bcrypt.compare(dto.password, existing.password))) {
      throw new UnauthorizedException('Invalid password');
    }

    if (this.usersService.incrementTokenVersion) {
      await this.usersService.incrementTokenVersion(user.id);
    }
    await this.sessionService?.revokeAllForUser(user.id, 'self_deactivated');

    // Update via usersService repository method if present
    await (this.usersService as any).usersRepository.update(
      { id: user.id },
      {
        isActive: false,
        status: UserStatus.INACTIVE,
        suspendedReason: dto.reason?.trim() || 'Self-deactivated by user',
        suspendedAt: new Date(),
      },
    );

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.ACCOUNT_SELF_DEACTIVATED,
      success: true,
      reason: dto.reason?.trim() || null,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return { success: true };
  }

  private toSafeProfile(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      isActive: user.isActive,
      institutionId: user.institutionId ?? null,
      institution: user.institution
        ? {
            id: user.institution.id,
            name: user.institution.name,
            slug: user.institution.slug,
            code: user.institution.code,
            status: user.institution.status,
          }
        : null,
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      avatarUrl: user.avatarUrl ?? null,
      lastLoginAt: user.lastLoginAt ?? null,
      passwordChangedAt: user.passwordChangedAt ?? null,
      createdAt: user.createdAt,
    };
  }

  async updateAvatar(user: User, file?: Express.Multer.File) {
    const userWithAvatar = await this.usersService.updateAvatar(user, file);
    return this.toSafeProfile(userWithAvatar);
  }

  // Backward-compatible alias for legacy callers
  async updateAvater(user: User, file?: Express.Multer.File) {
    return this.updateAvatar(user, file);
  }

  async changePassword(
    user: User,
    data: ChangePasswordDto,
    meta?: SessionClientMeta,
  ): Promise<AuthTokenResult> {
    const updatedUser = await this.usersService.changePassword(user, data);
    await this.sessionService?.revokeAllForUser(user.id, 'password_changed');

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.PASSWORD_CHANGED,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return this.issueSessionTokens(updatedUser, meta);
  }

  async forgotPassword(
    forgotPasswordDto: ForgotPasswordDto,
    meta?: SessionClientMeta,
  ): Promise<{ message: string }> {
    const result = await this.dispatchPasswordResetOtp(forgotPasswordDto.email, meta);
    return { message: result.message };
  }

  /**
   * Dispatches a password reset OTP and returns an internal delivery status
   * for audited administrative calls. Public callers MUST only return `result.message`.
   */
  async dispatchPasswordResetOtp(
    rawEmail: string,
    meta?: SessionClientMeta,
  ): Promise<PasswordResetDispatchResult> {
    const normalizedEmail = rawEmail.trim().toLowerCase();
    const genericMessage =
      'If an account with that email exists, a password reset OTP has been sent.';

    const user = await this.usersService.findByEmail(normalizedEmail);
    if (
      !user ||
      user.deletedAt ||
      user.isActive === false ||
      user.status === UserStatus.ARCHIVED ||
      user.status === UserStatus.INACTIVE ||
      user.status === UserStatus.SUSPENDED
    ) {
      this.logger.warn('Password reset requested for a non-existent or inactive account');
      await this.authEventsService?.record({
        userId: user?.id ?? null,
        email: normalizedEmail,
        institutionId: user?.institutionId ?? null,
        eventType: AuthEventType.PASSWORD_RESET_REQUESTED,
        success: false,
        reason: user ? 'account_unavailable' : 'account_not_found',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
      return { message: genericMessage, deliveryStatus: 'account_unavailable' };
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
      await this.authEventsService?.record({
        userId: user.id,
        email: user.email,
        institutionId: user.institutionId ?? null,
        eventType: AuthEventType.PASSWORD_RESET_REQUESTED,
        success: false,
        reason: 'rate_limited',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
      return { message: genericMessage, deliveryStatus: 'rate_limited' };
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

    if (this.emailService.isConfigured && !this.emailService.isConfigured()) {
      return { message: genericMessage, deliveryStatus: 'email_not_configured' };
    }

    try {
      await this.emailService.sendOtpEmail(user.email, otp);
    } catch (error) {
      this.logger.error(
        `Failed to send password reset OTP for userId=${user.id}`,
        error instanceof Error ? error.stack : String(error),
      );
      await this.authEventsService?.record({
        userId: user.id,
        email: user.email,
        institutionId: user.institutionId ?? null,
        eventType: AuthEventType.PASSWORD_RESET_REQUESTED,
        success: false,
        reason: 'send_failed',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
      return { message: genericMessage, deliveryStatus: 'send_failed' };
    }

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.PASSWORD_RESET_REQUESTED,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    this.logger.log(`Password reset OTP issued for userId=${user.id}`);
    return { message: genericMessage, deliveryStatus: 'sent' };
  }

  async resetPassword(
    resetPasswordDto: ResetPasswordDto,
    meta?: SessionClientMeta,
  ): Promise<AuthTokenResult> {
    const normalizedEmail = resetPasswordDto.email.trim().toLowerCase();
    const user = this.usersService.findByEmailWithInstitution
      ? await this.usersService.findByEmailWithInstitution(normalizedEmail)
      : await this.usersService.findByEmail(normalizedEmail);

    if (!user) {
      throw new BadRequestException('Invalid OTP or expired OTP');
    }

    this.assertAccountEligible(user, false);

    if (user.role !== Role.SuperAdmin && this.platformSettingsService) {
      const publicSettings = await this.platformSettingsService.getPublic();
      if (publicSettings.maintenanceMode) {
        throw new ServiceUnavailableException(
          publicSettings.maintenanceMessage || 'Platform is currently under maintenance.',
        );
      }
    }

    const otpRecord = await this.validatePasswordResetOtp(user.id, resetPasswordDto.otp);

    let updatedUser: User;
    const manager = this.passwordResetOtpRepository.manager;
    if (manager?.transaction) {
      updatedUser = await manager.transaction(async (tx) => {
        // Atomically consume the OTP inside the same transaction as the password update
        const consumeResult = await tx.query(
          `UPDATE password_reset_otps
           SET used = true
           WHERE id = $1 AND used = false
           RETURNING id`,
          [otpRecord.id],
        );
        const consumedRows = Array.isArray(consumeResult)
          ? Array.isArray(consumeResult[0])
            ? consumeResult[0]
            : consumeResult
          : [];
        if (!consumedRows.length) {
          throw new BadRequestException('Invalid OTP or expired OTP');
        }

        const hashedPassword = await bcrypt.hash(resetPasswordDto.newPassword, 10);
        const userResult = await tx.query(
          `UPDATE users
           SET password = $1,
               "passwordChangedAt" = now(),
               "tokenVersion" = COALESCE("tokenVersion", 0) + 1,
               "failedLoginAttempts" = 0,
               "lockedUntil" = NULL
           WHERE id = $2
           RETURNING *`,
          [hashedPassword, user.id],
        );
        const updatedRows = Array.isArray(userResult)
          ? Array.isArray(userResult[0])
            ? userResult[0]
            : userResult
          : [];
        const savedRow = updatedRows[0];
        if (!savedRow) {
          throw new BadRequestException('Invalid OTP or expired OTP');
        }

        await tx.query(
          `UPDATE password_reset_otps SET used = true WHERE "userId" = $1 AND used = false`,
          [user.id],
        );

        return savedRow as User;
      });
    } else {
      // Fallback for unit-test mocks without EntityManager.transaction
      const consumeResult = await this.passwordResetOtpRepository.query(
        `UPDATE password_reset_otps
         SET used = true
         WHERE id = $1 AND used = false
         RETURNING id`,
        [otpRecord.id],
      );
      const consumedRows = Array.isArray(consumeResult)
        ? Array.isArray(consumeResult[0])
          ? consumeResult[0]
          : consumeResult
        : [];
      if (!consumedRows.length) {
        throw new BadRequestException('Invalid OTP or expired OTP');
      }

      updatedUser = await this.usersService.setPasswordById(
        user.id,
        resetPasswordDto.newPassword,
      );
      await this.passwordResetOtpRepository.update({ userId: user.id }, { used: true });
    }

    await this.sessionService?.revokeAllForUser(user.id, 'password_reset');

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.PASSWORD_RESET_COMPLETED,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    this.logger.log(`Password reset completed for userId=${user.id}`);
    return this.issueSessionTokens(updatedUser, meta);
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

  async sendVerificationEmailForUser(user: User, meta?: SessionClientMeta) {
    if (!this.emailVerificationRepo) {
      throw new ServiceUnavailableException('Email verification storage is unavailable.');
    }
    if (user.emailVerifiedAt) {
      return { message: 'Email is already verified.' };
    }
    if (!this.emailService.isConfigured?.()) {
      throw new ServiceUnavailableException('Email service is not configured.');
    }

    await this.emailVerificationRepo.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);

    await this.emailVerificationRepo.save(
      this.emailVerificationRepo.create({
        userId: user.id,
        tokenHash,
        expiresAt,
        usedAt: null,
      }),
    );

    const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:5173')
      .split(',')[0]
      .trim()
      .replace(/\/+$/, '');
    const verifyUrl = `${frontendBase}/verify-email?token=${encodeURIComponent(rawToken)}`;

    await this.emailService.sendVerificationEmail(user.email, verifyUrl);

    await this.authEventsService?.record({
      userId: user.id,
      email: user.email,
      institutionId: user.institutionId ?? null,
      eventType: AuthEventType.EMAIL_VERIFICATION_SENT,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return { message: 'Verification email sent.' };
  }

  async verifyEmail(rawToken: string, meta?: SessionClientMeta) {
    if (!this.emailVerificationRepo) {
      throw new ServiceUnavailableException('Email verification storage is unavailable.');
    }

    const tokenHash = hashOpaqueToken(rawToken);
    const record = await this.emailVerificationRepo.findOne({
      where: { tokenHash },
    });

    if (!record || record.usedAt || record.expiresAt <= new Date()) {
      throw new BadRequestException('Invalid or expired verification token.');
    }

    const consume = await this.emailVerificationRepo
      .createQueryBuilder()
      .update(EmailVerificationToken)
      .set({ usedAt: new Date() })
      .where('id = :id AND "usedAt" IS NULL', { id: record.id })
      .execute();

    if (!consume.affected) {
      throw new BadRequestException('Verification token has already been used.');
    }

    await this.usersService.markEmailVerified(record.userId);
    const user = await this.usersService.findById(record.userId);

    await this.authEventsService?.record({
      userId: record.userId,
      email: user?.email ?? null,
      institutionId: user?.institutionId ?? null,
      eventType: AuthEventType.EMAIL_VERIFIED,
      success: true,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return { message: 'Email verified successfully.' };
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

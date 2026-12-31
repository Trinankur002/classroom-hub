import { Injectable, Optional, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { Role } from '../users/entities/role.enum';
import { UserStatus } from '../users/entities/user.entity';
import { InstitutionStatus } from '../institutions/entities/institution.entity';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { SessionService } from './session.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private usersService: UsersService,
    @Optional() private platformSettingsService?: PlatformSettingsService,
    @Optional() private sessionService?: SessionService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: any) {
    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid token payload');
    }

    const user = await this.usersService.findByIdWithInstitution(payload.sub);
    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (user.deletedAt || user.status === UserStatus.ARCHIVED) {
      throw new UnauthorizedException('Account has been archived');
    }

    if (user.status === UserStatus.SUSPENDED) {
      throw new UnauthorizedException('Account has been suspended');
    }

    if (user.isActive === false || user.status === UserStatus.INACTIVE) {
      throw new UnauthorizedException('Account has been deactivated');
    }

    const currentVersion = user.tokenVersion ?? 0;
    const tokenVersion =
      typeof payload.tokenVersion === 'number' ? payload.tokenVersion : undefined;

    // Reject revoked sessions; also reject legacy tokens without tokenVersion once revoked
    if (
      (tokenVersion !== undefined && tokenVersion !== currentVersion) ||
      (tokenVersion === undefined && currentVersion > 0)
    ) {
      throw new UnauthorizedException('Session has been revoked. Please sign in again.');
    }

    if (payload.sid && this.sessionService) {
      const sessionActive = await this.sessionService.isSessionActive(payload.sid, user.id);
      if (!sessionActive) {
        throw new UnauthorizedException('Session has been revoked. Please sign in again.');
      }
    }

    if (user.role !== Role.SuperAdmin && user.institution) {
      if (user.institution.status === InstitutionStatus.SUSPENDED) {
        throw new UnauthorizedException('Your institution is currently suspended.');
      }
      if (user.institution.status === InstitutionStatus.INACTIVE) {
        throw new UnauthorizedException('Your institution is currently inactive.');
      }
    }

    if (user.role !== Role.SuperAdmin && this.platformSettingsService) {
      const publicSettings = await this.platformSettingsService.getPublic();
      if (publicSettings.maintenanceMode) {
        throw new ServiceUnavailableException(
          publicSettings.maintenanceMessage || 'Platform is currently under maintenance.',
        );
      }
    }

    const safeInstitution = user.institution
      ? {
          id: user.institution.id,
          name: user.institution.name,
          slug: user.institution.slug,
          code: user.institution.code,
          status: user.institution.status,
        }
      : null;

    // Never expose password hash or internal security columns on req.user
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const {
      password: _pw,
      tokenVersion: _tv,
      failedLoginAttempts: _fla,
      lockedUntil: _lu,
      institution: _inst,
      ...result
    } = user as any;
    return {
      ...result,
      institution: safeInstitution,
      ...(payload.sid ? { sessionId: payload.sid } : {}),
    };
  }
}

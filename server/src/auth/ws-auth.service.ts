import { Injectable, Logger, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { UsersService } from 'src/users/users.service';
import { Role } from 'src/users/entities/role.enum';
import { User, UserStatus } from 'src/users/entities/user.entity';
import { InstitutionStatus } from 'src/institutions/entities/institution.entity';
import { PlatformSettingsService } from 'src/platform/platform-settings.service';
import { SessionService } from './session.service';

export interface VerifiedWsAuth {
  payload: any;
  user: User;
}

@Injectable()
export class WsAuthService {
  private readonly logger = new Logger(WsAuthService.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    @Optional() private readonly platformSettingsService?: PlatformSettingsService,
    @Optional() private readonly sessionService?: SessionService,
  ) {}

  extractToken(socket: Socket): string | null {
    const rawToken = socket?.handshake?.auth?.token;
    if (typeof rawToken !== 'string' || !rawToken.trim()) {
      return null;
    }
    const token = rawToken.startsWith('Bearer ') ? rawToken.slice(7).trim() : rawToken.trim();
    return token || null;
  }

  async authenticateSocket(socket: Socket): Promise<VerifiedWsAuth | null> {
    const token = this.extractToken(socket);
    if (!token) {
      return null;
    }

    let payload: any;
    try {
      payload = this.jwtService.verify(token);
    } catch {
      return null;
    }

    if (!payload?.sub) {
      return null;
    }

    const user = await this.usersService.findByIdWithInstitution(payload.sub);
    if (!user) {
      return null;
    }

    if (
      user.isActive === false ||
      user.deletedAt ||
      (user.status && user.status !== UserStatus.ACTIVE)
    ) {
      this.logger.warn(`Rejected WS connection for inactive/unavailable userId=${user.id}`);
      return null;
    }

    const currentVersion = user.tokenVersion ?? 0;
    const tokenRevoked =
      (typeof payload.tokenVersion === 'number' && payload.tokenVersion !== currentVersion) ||
      (payload.tokenVersion === undefined && currentVersion > 0);
    if (tokenRevoked) {
      this.logger.warn(`Rejected WS connection with revoked tokenVersion for userId=${user.id}`);
      return null;
    }

    if (payload.sid && this.sessionService) {
      const sessionActive = await this.sessionService.isSessionActive(payload.sid, user.id);
      if (!sessionActive) {
        this.logger.warn(`Rejected WS connection with revoked session for userId=${user.id}`);
        return null;
      }
    }

    if (
      user.role !== Role.SuperAdmin &&
      user.institution &&
      (user.institution.status === InstitutionStatus.SUSPENDED ||
        user.institution.status === InstitutionStatus.INACTIVE)
    ) {
      this.logger.warn(`Rejected WS connection for ${user.institution.status} institution userId=${user.id}`);
      return null;
    }

    if (user.role !== Role.SuperAdmin && this.platformSettingsService) {
      const publicSettings = await this.platformSettingsService.getPublic();
      if (publicSettings.maintenanceMode) {
        this.logger.warn(`Rejected WS connection during maintenance mode userId=${user.id}`);
        return null;
      }
    }

    return { payload, user };
  }
}

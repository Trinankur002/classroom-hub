import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { Role } from '../users/entities/role.enum';
import { InstitutionStatus } from '../institutions/entities/institution.entity';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private usersService: UsersService,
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

    if (user.isActive === false) {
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

    if (
      user.role !== Role.SuperAdmin &&
      user.institution &&
      user.institution.status === InstitutionStatus.SUSPENDED
    ) {
      throw new UnauthorizedException('Your institution is currently suspended.');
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

    // Never expose password hash or internal tokenVersion on req.user
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password, tokenVersion: _tv, institution: _inst, ...result } = user as any;
    return {
      ...result,
      institution: safeInstitution,
    };
  }
}

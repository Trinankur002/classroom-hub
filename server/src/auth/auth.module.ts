import { Global, Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { RolesGuard } from './roles.guard';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PasswordResetOtp } from './entities/password-reset-otp.entity';
import { UserSession } from './entities/user-session.entity';
import { AuthEvent } from './entities/auth-event.entity';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { EmailModule } from 'src/email/email.module';
import { SessionService } from './session.service';
import { AuthEventsService } from './auth-events.service';
import { WsAuthService } from './ws-auth.service';
import { RateLimiterService } from 'src/common/rate-limiter.service';

@Global()
@Module({
  imports: [
    UsersModule,
    TypeOrmModule.forFeature([
      PasswordResetOtp,
      UserSession,
      AuthEvent,
      EmailVerificationToken,
    ]),
    EmailModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: (configService.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m') as any,
        },
      }),
    }),
  ],
  providers: [
    AuthService,
    JwtStrategy,
    RolesGuard,
    SessionService,
    AuthEventsService,
    WsAuthService,
    RateLimiterService,
  ],
  controllers: [AuthController],
  exports: [
    AuthService,
    RolesGuard,
    JwtStrategy,
    SessionService,
    AuthEventsService,
    WsAuthService,
    RateLimiterService,
    JwtModule,
    TypeOrmModule,
  ],
})
export class AuthModule {}

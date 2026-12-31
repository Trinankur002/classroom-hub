import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  Request,
  Response,
  UseInterceptors,
  UploadedFile,
  Put,
  Patch,
  Delete,
  Param,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';
import { AuthService } from './auth.service';
import { SignUpDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { ChangePasswordDto } from './dto/changePassword.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyResetOtpDto } from './dto/verify-reset-otp.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { SelfDeactivateDto } from './dto/self-deactivate.dto';
import {
  buildRefreshCookieOptions,
  parseCookies,
  REFRESH_TOKEN_COOKIE_NAME,
} from 'src/common/cookie.util';
import { REFRESH_TOKEN_TTL_MS } from './session.service';
import { extractClientIp, RateLimiterService } from 'src/common/rate-limiter.service';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private rateLimiter: RateLimiterService,
  ) {}

  private extractMeta(req: any) {
    return {
      ipAddress: extractClientIp(req),
      userAgent: (req?.headers?.['user-agent'] as string | undefined) || null,
    };
  }

  private setRefreshCookie(res: ExpressResponse, refreshToken?: string) {
    if (!refreshToken) return;
    res.cookie(
      REFRESH_TOKEN_COOKIE_NAME,
      refreshToken,
      buildRefreshCookieOptions(REFRESH_TOKEN_TTL_MS),
    );
  }

  private clearRefreshCookie(res: ExpressResponse) {
    res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, buildRefreshCookieOptions(0));
  }

  @Post('signup')
  @ApiBody({ type: SignUpDto })
  async signUp(
    @Body() signUpDto: SignUpDto,
    @Request() req: any,
    @Response({ passthrough: true }) res: ExpressResponse,
  ) {
    await this.rateLimiter.consumeAsync(
      `signup:${extractClientIp(req)}`,
      10,
      15 * 60 * 1000,
      'Too many signup attempts. Please try again later.',
    );
    const result = await this.authService.signUp(signUpDto, this.extractMeta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return { access_token: result.access_token };
  }

  @Post('login')
  @ApiBody({ type: LoginDto })
  async login(
    @Body() loginDto: LoginDto,
    @Request() req: any,
    @Response({ passthrough: true }) res: ExpressResponse,
  ) {
    await this.rateLimiter.consumeAsync(
      `login:${extractClientIp(req)}`,
      20,
      15 * 60 * 1000,
      'Too many login attempts. Please try again later.',
    );
    const result = await this.authService.login(loginDto, this.extractMeta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return { access_token: result.access_token };
  }

  @Post('refresh')
  async refresh(
    @Request() req: any,
    @Response({ passthrough: true }) res: ExpressResponse,
  ) {
    await this.rateLimiter.consumeAsync(`refresh:${extractClientIp(req)}`, 60, 15 * 60 * 1000);
    const cookies = parseCookies(req?.headers?.cookie);
    const rawRefreshToken = cookies[REFRESH_TOKEN_COOKIE_NAME];
    if (!rawRefreshToken) {
      this.clearRefreshCookie(res);
      throw new UnauthorizedException('Missing refresh token.');
    }
    try {
      const result = await this.authService.refresh(rawRefreshToken, this.extractMeta(req));
      this.setRefreshCookie(res, result.refreshToken);
      return { access_token: result.access_token };
    } catch (err) {
      this.clearRefreshCookie(res);
      throw err;
    }
  }

  @Post('logout')
  async logout(
    @Request() req: any,
    @Response({ passthrough: true }) res: ExpressResponse,
  ) {
    const cookies = parseCookies(req?.headers?.cookie);
    const rawRefreshToken = cookies[REFRESH_TOKEN_COOKIE_NAME];
    this.clearRefreshCookie(res);
    return this.authService.logout(rawRefreshToken, req?.user ?? null, this.extractMeta(req));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('logout-all')
  async logoutAll(
    @Request() req: any,
    @Response({ passthrough: true }) res: ExpressResponse,
  ) {
    this.clearRefreshCookie(res);
    return this.authService.logoutAll(req.user, this.extractMeta(req));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('sessions')
  getSessions(@Request() req: any) {
    return this.authService.listMySessions(req.user);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('sessions/:id')
  revokeSession(@Request() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.authService.revokeMySession(req.user, id, this.extractMeta(req));
  }

  @Post('forgot-password')
  @ApiBody({ type: ForgotPasswordDto })
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto, @Request() req: any) {
    await this.rateLimiter.consumeAsync(
      `forgot:${extractClientIp(req)}`,
      10,
      15 * 60 * 1000,
      'Too many password reset requests. Please try again later.',
    );
    return this.authService.forgotPassword(forgotPasswordDto, this.extractMeta(req));
  }

  @Post('reset-password')
  @ApiBody({ type: ResetPasswordDto })
  async resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
    @Request() req: any,
    @Response({ passthrough: true }) res: ExpressResponse,
  ) {
    await this.rateLimiter.consumeAsync(
      `reset:${extractClientIp(req)}`,
      10,
      15 * 60 * 1000,
      'Too many reset attempts. Please try again later.',
    );
    const result = await this.authService.resetPassword(resetPasswordDto, this.extractMeta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return { access_token: result.access_token };
  }

  @Post('verify-reset-otp')
  @ApiBody({ type: VerifyResetOtpDto })
  async verifyResetOtp(@Body() verifyResetOtpDto: VerifyResetOtpDto, @Request() req: any) {
    await this.rateLimiter.consumeAsync(
      `verify-otp:${extractClientIp(req)}`,
      15,
      15 * 60 * 1000,
      'Too many OTP verification attempts. Please try again later.',
    );
    return this.authService.verifyResetOtp(verifyResetOtpDto);
  }

  @Post('verify-email')
  @ApiBody({ type: VerifyEmailDto })
  async verifyEmail(@Body() dto: VerifyEmailDto, @Request() req: any) {
    await this.rateLimiter.consumeAsync(`verify-email:${extractClientIp(req)}`, 20, 15 * 60 * 1000);
    return this.authService.verifyEmail(dto.token, this.extractMeta(req));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('resend-verification')
  async resendVerification(@Request() req: any) {
    await this.rateLimiter.consumeAsync(`resend-verify:${req.user.id}`, 3, 60 * 60 * 1000);
    return this.authService.sendVerificationEmailForUser(req.user, this.extractMeta(req));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('me')
  getProfile(@Request() req: any) {
    return req.user;
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('me')
  @ApiBody({ type: UpdateProfileDto })
  updateProfile(@Request() req: any, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(req.user, dto.name);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete('me')
  @ApiBody({ type: SelfDeactivateDto })
  async deactivateSelf(
    @Request() req: any,
    @Body() dto: SelfDeactivateDto,
    @Response({ passthrough: true }) res: ExpressResponse,
  ) {
    this.clearRefreshCookie(res);
    return this.authService.selfDeactivate(req.user, dto, this.extractMeta(req));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('me/avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  async uploadAvatar(@UploadedFile() file: Express.Multer.File, @Request() req: any) {
    return this.authService.updateAvatar(req.user, file);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Put('password')
  @ApiBody({ type: ChangePasswordDto })
  async changePassword(
    @Request() req: any,
    @Body() changePasswordDto: ChangePasswordDto,
    @Response({ passthrough: true }) res: ExpressResponse,
  ) {
    const result = await this.authService.changePassword(
      req.user,
      changePasswordDto,
      this.extractMeta(req),
    );
    this.setRefreshCookie(res, result.refreshToken);
    return { access_token: result.access_token };
  }
}

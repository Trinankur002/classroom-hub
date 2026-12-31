import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { Role } from 'src/users/entities/role.enum';
import { AdminInstitutionsService } from './admin-institutions.service';
import { AdminUsersService } from './admin-users.service';
import { AdminAuditService } from './admin-audit.service';
import { extractAuditActor } from './request-meta.util';
import {
  InstitutionCreateUserDto,
  InstitutionUpdateUserDto,
  ListClassroomsQueryDto,
  ListUsersQueryDto,
  UpdateUserStatusDto,
} from './dto/admin-user.dto';
import { ListAuditLogsQueryDto } from './dto/audit-logs-query.dto';

/**
 * Institution-scoped backend controller for InstitutionAdmin (and SuperAdmin with explicit institutionId).
 * Never trusts an institutionId supplied by the caller for InstitutionAdmin requests.
 */
@ApiTags('Institution Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.InstitutionAdmin, Role.SuperAdmin)
@Controller('institution')
export class InstitutionScopeController {
  constructor(
    private readonly institutionsService: AdminInstitutionsService,
    private readonly usersService: AdminUsersService,
    private readonly auditService?: AdminAuditService,
  ) {}

  private resolveScopedInstitutionId(req: any, requestedInstitutionId?: string): string {
    const user = req.user;
    if (user.role === Role.SuperAdmin) {
      const target = requestedInstitutionId || user.institutionId;
      if (!target) {
        throw new BadRequestException('SuperAdmin must specify institutionId query parameter.');
      }
      return target;
    }

    if (!user.institutionId) {
      throw new ForbiddenException('Your account is not assigned to any institution.');
    }

    // Explicitly block cross-institution spoofing attempts
    if (requestedInstitutionId && requestedInstitutionId !== user.institutionId) {
      throw new ForbiddenException('Access denied: cannot access another institution.');
    }

    return user.institutionId;
  }

  @Get('me')
  getMyInstitution(@Request() req: any, @Query('institutionId') institutionId?: string) {
    const scopedId = this.resolveScopedInstitutionId(req, institutionId);
    return this.institutionsService.getById(scopedId);
  }

  @Get('users')
  listMyInstitutionUsers(@Request() req: any, @Query() query: ListUsersQueryDto) {
    const scopedId = this.resolveScopedInstitutionId(req, query.institutionId);
    return this.usersService.listForInstitution(scopedId, query);
  }

  @Post('users')
  createMyInstitutionUser(
    @Request() req: any,
    @Body() dto: InstitutionCreateUserDto,
    @Query('institutionId') institutionId?: string,
  ) {
    if (dto.role !== Role.Teacher && dto.role !== Role.Student) {
      throw new ForbiddenException('Institution admins can only create Teacher or Student accounts.');
    }
    const scopedId = this.resolveScopedInstitutionId(req, institutionId);
    return this.usersService.create(
      {
        ...dto,
        institutionId: scopedId,
        isActive: true,
      },
      extractAuditActor(req),
    );
  }

  @Patch('users/:userId')
  async updateMyInstitutionUser(
    @Request() req: any,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: InstitutionUpdateUserDto,
    @Query('institutionId') institutionId?: string,
  ) {
    const scopedId = this.resolveScopedInstitutionId(req, institutionId);
    const target = await this.usersService.getScopedInstitutionUser(scopedId, userId);

    if (dto.name !== undefined) {
      await this.usersService.update(target.id, { name: dto.name }, extractAuditActor(req));
    }
    if (dto.role !== undefined && dto.role !== target.role) {
      if (dto.role !== Role.Teacher && dto.role !== Role.Student) {
        throw new ForbiddenException('Institution admins can only assign Teacher or Student roles.');
      }
      return this.usersService.updateRole(
        target.id,
        { role: dto.role, institutionId: scopedId, reason: 'Updated by InstitutionAdmin' },
        extractAuditActor(req),
      );
    }
    return this.usersService.getById(target.id);
  }

  @Patch('users/:userId/status')
  async updateMyInstitutionUserStatus(
    @Request() req: any,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: UpdateUserStatusDto,
    @Query('institutionId') institutionId?: string,
  ) {
    const scopedId = this.resolveScopedInstitutionId(req, institutionId);
    const target = await this.usersService.getScopedInstitutionUser(scopedId, userId);
    return this.usersService.updateStatus(target.id, dto, extractAuditActor(req));
  }

  @Get('classrooms')
  listMyInstitutionClassrooms(
    @Request() req: any,
    @Query() query: ListClassroomsQueryDto,
  ) {
    const scopedId = this.resolveScopedInstitutionId(req, query?.institutionId);
    return this.usersService.listClassroomsForInstitution(
      scopedId,
      query?.page ?? 1,
      query?.limit ?? 20,
      query?.search,
    );
  }

  @Delete('classrooms/:classroomId')
  deleteMyInstitutionClassroom(
    @Request() req: any,
    @Param('classroomId', new ParseUUIDPipe()) classroomId: string,
    @Query('institutionId') institutionId?: string,
  ) {
    const scopedId = this.resolveScopedInstitutionId(req, institutionId);
    return this.usersService.deleteClassroomForInstitution(
      scopedId,
      classroomId,
      extractAuditActor(req),
    );
  }

  @Get('audit-logs')
  listMyInstitutionAuditLogs(
    @Request() req: any,
    @Query() query: ListAuditLogsQueryDto,
  ) {
    const scopedId = this.resolveScopedInstitutionId(req, query.institutionId);
    if (!this.auditService) {
      return { items: [], total: 0, page: 1, limit: 25 };
    }
    return this.auditService.list({ ...query, institutionId: scopedId });
  }
}

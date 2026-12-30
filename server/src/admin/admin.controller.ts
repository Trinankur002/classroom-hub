import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { Role } from 'src/users/entities/role.enum';
import { AppService } from 'src/app.service';
import { PlatformSettingsService } from 'src/platform/platform-settings.service';
import { AdminDashboardService } from './admin-dashboard.service';
import { AdminInstitutionsService } from './admin-institutions.service';
import { AdminUsersService } from './admin-users.service';
import { AdminAuditService } from './admin-audit.service';
import { extractAuditActor } from './request-meta.util';
import { AdminDashboardQueryDto } from './dto/admin-dashboard-query.dto';
import {
  AssignInstitutionAdminDto,
  CreateInstitutionDto,
  ListInstitutionsQueryDto,
  UpdateInstitutionDto,
  UpdateInstitutionStatusDto,
} from './dto/institution.dto';
import {
  ListUsersQueryDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
} from './dto/admin-user.dto';
import { UpdatePlatformSettingsDto } from './dto/platform-settings.dto';
import { ListAuditLogsQueryDto } from './dto/audit-logs-query.dto';

@ApiTags('Admin Public')
@Controller('admin/settings')
export class AdminPublicSettingsController {
  constructor(private readonly platformSettingsService: PlatformSettingsService) {}

  @Get('public')
  @ApiOperation({ summary: 'Get non-sensitive platform banner & registration flags' })
  getPublicSettings() {
    return this.platformSettingsService.getPublic();
  }
}

@ApiTags('Super Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SuperAdmin)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly dashboardService: AdminDashboardService,
    private readonly institutionsService: AdminInstitutionsService,
    private readonly usersService: AdminUsersService,
    private readonly auditService: AdminAuditService,
    private readonly settingsService: PlatformSettingsService,
    private readonly appService: AppService,
  ) {}

  // ---- Dashboard & System ----

  @Get('dashboard/summary')
  getDashboardSummary(@Query() query: AdminDashboardQueryDto) {
    return this.dashboardService.getSummary(query.days ?? 30);
  }

  @Get('system/health')
  getSystemHealth() {
    return this.appService.checkDetailedHealth();
  }

  // ---- Institutions ----

  @Get('institutions')
  listInstitutions(@Query() query: ListInstitutionsQueryDto) {
    return this.institutionsService.list(query);
  }

  @Post('institutions')
  createInstitution(@Body() dto: CreateInstitutionDto, @Request() req: any) {
    return this.institutionsService.create(dto, extractAuditActor(req));
  }

  @Get('institutions/:id')
  getInstitution(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.institutionsService.getById(id);
  }

  @Patch('institutions/:id')
  updateInstitution(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateInstitutionDto,
    @Request() req: any,
  ) {
    return this.institutionsService.update(id, dto, extractAuditActor(req));
  }

  @Patch('institutions/:id/status')
  updateInstitutionStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateInstitutionStatusDto,
    @Request() req: any,
  ) {
    return this.institutionsService.updateStatus(id, dto, extractAuditActor(req));
  }

  @Get('institutions/:id/admins')
  listInstitutionAdmins(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.institutionsService.listAdmins(id);
  }

  @Post('institutions/:id/admins')
  assignInstitutionAdmin(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignInstitutionAdminDto,
    @Request() req: any,
  ) {
    return this.institutionsService.assignAdmin(id, dto, extractAuditActor(req));
  }

  @Delete('institutions/:id/admins/:userId')
  removeInstitutionAdmin(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Request() req: any,
  ) {
    return this.institutionsService.removeAdmin(id, userId, extractAuditActor(req));
  }

  @Get('institutions/:id/users')
  listInstitutionUsers(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: ListUsersQueryDto,
  ) {
    return this.usersService.listForInstitution(id, query);
  }

  @Get('institutions/:id/classrooms')
  listInstitutionClassrooms(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('search') search?: string,
  ) {
    return this.usersService.listClassroomsForInstitution(
      id,
      Number(page) || 1,
      Number(limit) || 20,
      search,
    );
  }

  // ---- Users & Admins ----

  @Get('users')
  listUsers(@Query() query: ListUsersQueryDto) {
    return this.usersService.list(query);
  }

  @Get('users/:id')
  getUser(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.usersService.getById(id);
  }

  @Patch('users/:id/role')
  updateUserRole(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserRoleDto,
    @Request() req: any,
  ) {
    return this.usersService.updateRole(id, dto, extractAuditActor(req));
  }

  @Patch('users/:id/status')
  updateUserStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserStatusDto,
    @Request() req: any,
  ) {
    return this.usersService.updateStatus(id, dto, extractAuditActor(req));
  }

  @Post('users/:id/revoke-sessions')
  revokeUserSessions(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.usersService.revokeSessions(id, extractAuditActor(req));
  }

  @Post('users/:id/trigger-password-reset')
  triggerUserPasswordReset(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.usersService.triggerPasswordReset(id, extractAuditActor(req));
  }

  @Get('admins')
  listAdmins(@Query() query: ListUsersQueryDto) {
    return this.usersService.listAdmins(query);
  }

  // ---- Platform Settings ----

  @Get('settings')
  getPlatformSettings() {
    return this.settingsService.getAll();
  }

  @Patch('settings')
  updatePlatformSettings(@Body() dto: UpdatePlatformSettingsDto, @Request() req: any) {
    return this.settingsService.updateMany(dto, extractAuditActor(req));
  }

  // ---- Audit Logs (Read-only) ----

  @Get('audit-logs')
  listAuditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.auditService.list(query);
  }
}

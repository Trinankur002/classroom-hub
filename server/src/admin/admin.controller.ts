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
import { AdminAuthLogsService } from './admin-auth-logs.service';
import { extractAuditActor } from './request-meta.util';
import { AdminDashboardQueryDto } from './dto/admin-dashboard-query.dto';
import {
  AssignInstitutionAdminDto,
  CreateInstitutionDto,
  ListInstitutionsQueryDto,
  RemoveInstitutionAdminQueryDto,
  UpdateInstitutionDto,
  UpdateInstitutionSettingsDto,
  UpdateInstitutionStatusDto,
} from './dto/institution.dto';
import {
  CreateAdminUserDto,
  ListAuthEventsQueryDto,
  ListClassroomsQueryDto,
  ListUsersQueryDto,
  MigrateSystemUserDto,
  SuspendUserDto,
  UpdateAdminUserDto,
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
    private readonly authLogsService: AdminAuthLogsService,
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

  @Patch('institutions/:id/settings')
  updateInstitutionSettings(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateInstitutionSettingsDto,
    @Request() req: any,
  ) {
    return this.institutionsService.updateSettings(id, dto, extractAuditActor(req));
  }

  @Patch('institutions/:id/status')
  updateInstitutionStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateInstitutionStatusDto,
    @Request() req: any,
  ) {
    return this.institutionsService.updateStatus(id, dto, extractAuditActor(req));
  }

  @Delete('institutions/:id')
  archiveOrDeleteInstitution(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Request() req: any,
  ) {
    return this.institutionsService.archiveOrDelete(id, extractAuditActor(req));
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
    @Query() query: RemoveInstitutionAdminQueryDto,
    @Request() req: any,
  ) {
    return this.institutionsService.removeAdmin(
      id,
      userId,
      extractAuditActor(req),
      query.targetRole ?? Role.Teacher,
    );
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
    @Query() query: ListClassroomsQueryDto,
  ) {
    return this.usersService.listClassroomsForInstitution(
      id,
      query.page ?? 1,
      query.limit ?? 20,
      query.search,
    );
  }

  // ---- Users & Admins ----

  @Get('users')
  listUsers(@Query() query: ListUsersQueryDto) {
    return this.usersService.list(query);
  }

  @Post('users')
  createUser(@Body() dto: CreateAdminUserDto, @Request() req: any) {
    return this.usersService.create(dto, extractAuditActor(req));
  }

  @Get('users/:id')
  getUser(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.usersService.getById(id);
  }

  @Patch('users/:id')
  updateUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAdminUserDto,
    @Request() req: any,
  ) {
    return this.usersService.update(id, dto, extractAuditActor(req));
  }

  @Get('users/:id/audit-logs')
  getUserAuditLogs(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: ListAuditLogsQueryDto,
  ) {
    return this.usersService.getUserAuditLogs(id, query.page ?? 1, query.limit ?? 25);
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

  @Patch('users/:id/suspend')
  suspendUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SuspendUserDto,
    @Request() req: any,
  ) {
    return this.usersService.suspend(id, dto, extractAuditActor(req));
  }

  @Post('users/:id/reactivate')
  reactivateUser(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.usersService.reactivate(id, extractAuditActor(req));
  }

  @Delete('users/:id')
  archiveUser(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.usersService.archive(id, extractAuditActor(req));
  }

  @Post('users/:id/restore')
  restoreUser(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.usersService.restore(id, extractAuditActor(req));
  }

  @Post('users/:id/revoke-sessions')
  revokeUserSessions(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.usersService.revokeSessions(id, extractAuditActor(req));
  }

  @Post('users/:id/trigger-password-reset')
  triggerUserPasswordReset(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.usersService.triggerPasswordReset(id, extractAuditActor(req));
  }

  @Post('system-users/:id/migrate')
  migrateSystemUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MigrateSystemUserDto,
    @Request() req: any,
  ) {
    return this.usersService.migrateSystemUser(id, dto, extractAuditActor(req));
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

  // ---- Audit & Authentication Logs (Read-only) ----

  @Get('audit-logs')
  listAuditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.auditService.list(query);
  }

  @Get('auth-logs')
  listAuthLogs(@Query() query: ListAuthEventsQueryDto) {
    return this.authLogsService.list(query);
  }
}

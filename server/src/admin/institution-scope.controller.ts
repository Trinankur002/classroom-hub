import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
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
import { ListUsersQueryDto } from './dto/admin-user.dto';

/**
 * Institution-scoped backend foundation for InstitutionAdmin (frontend portal deferred).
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

  @Get('classrooms')
  listMyInstitutionClassrooms(
    @Request() req: any,
    @Query('institutionId') institutionId?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('search') search?: string,
  ) {
    const scopedId = this.resolveScopedInstitutionId(req, institutionId);
    return this.usersService.listClassroomsForInstitution(
      scopedId,
      Number(page) || 1,
      Number(limit) || 20,
      search,
    );
  }
}

import { UseGuards, Controller, Get, Query, Request } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { Role } from 'src/users/entities/role.enum';
import { EventService } from './event.service';
import { EventType } from './event.interface';

function parseSafeLimit(raw?: string | number, defaultVal = 5): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return defaultVal;
  return Math.min(Math.floor(num), 50);
}

@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
@Controller('events')
export class EventsController {
  constructor(private readonly eventService: EventService) {}

  @Get('new-mention')
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getNewMentionEvents(@Request() req: any, @Query('limit') limit?: string) {
    return await this.eventService.getEventsCustomize(
      {
        targetUserId: req.user.id,
        type: EventType.MENTION,
      },
      parseSafeLimit(limit, 5),
    );
  }

  @Get('new-assignment')
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getNewAssignmentEvents(@Request() req: any, @Query('limit') limit?: string) {
    return await this.eventService.getNewAssignmentEvents(
      req.user,
      parseSafeLimit(limit, 5),
    );
  }

  @Get('new-doubts')
  @Roles(Role.Teacher)
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getNewDoubtsEventsForTeacher(@Request() req: any, @Query('limit') limit?: string) {
    return await this.eventService.getNewDoubtsEventsForTeacher(
      req.user,
      parseSafeLimit(limit, 5),
    );
  }
}

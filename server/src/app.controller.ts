import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

@ApiTags('Health')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('/')
  getHello(): string {
    return this.appService.getHello();
  }

  @ApiOperation({ summary: 'Health check endpoint for cron-job.org and uptime monitors (/health)' })
  @ApiResponse({ status: 200, description: 'Database is reachable.' })
  @ApiResponse({ status: 503, description: 'Database is unavailable.' })
  @Get('health')
  getHealth() {
    return this.appService.checkHealth();
  }

  @ApiOperation({ summary: 'Health check endpoint under API prefix (/api/health)' })
  @ApiResponse({ status: 200, description: 'Database is reachable.' })
  @ApiResponse({ status: 503, description: 'Database is unavailable.' })
  @Get('api/health')
  getApiHealth() {
    return this.appService.checkHealth();
  }
}

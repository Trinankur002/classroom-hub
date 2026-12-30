import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { ClassroomsModule } from './classrooms/classrooms.module';
import { UsersModule } from './users/users.module';
import { ChatModule } from './chat/chat.module';
import { FileModule } from './fileServices/file.module';
import { AssignmentModule } from './assignments/assignment.module';
import { DoubtsModule } from './doubts/doubts.module';
import { EventsModule } from './event/event.module';
import { NotificationModule } from './notification/notification.module';
import { LiveSessionModule } from './live-session/live-session.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { AuditModule } from './audit/audit.module';
import { PlatformModule } from './platform/platform.module';
import { AdminModule } from './admin/admin.module';
import { EmailModule } from './email/email.module';
import { Institution } from './institutions/entities/institution.entity';
import { PlatformSetting } from './platform/entities/platform-setting.entity';
import { getMigrationsGlob, MIGRATIONS_TABLE_NAME } from './database/startup-migrations';
import * as path from 'path';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const isProduction = configService.get<string>('NODE_ENV') === 'production';
        const allowSync =
          !isProduction && configService.get<string>('TYPEORM_SYNCHRONIZE') === 'true';

        return {
          type: 'postgres',
          url: configService.get<string>('DATABASE_URL'),
          autoLoadEntities: true,
          synchronize: allowSync,
          migrationsRun: false,
          migrationsTableName: MIGRATIONS_TABLE_NAME,
          migrations: getMigrationsGlob(
            path.resolve(__dirname, 'database'),
            __filename.endsWith('.js'),
          ),
        };
      },
    }),
    TypeOrmModule.forFeature([Institution, PlatformSetting]),
    AuditModule,
    PlatformModule,
    EmailModule,
    AuthModule,
    UsersModule,
    ClassroomsModule,
    ChatModule,
    FileModule,
    AssignmentModule,
    DoubtsModule,
    EventsModule,
    LiveSessionModule,
    DashboardModule,
    NotificationModule,
    AdminModule,
  ],

  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

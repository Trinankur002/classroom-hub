import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AppLogger } from './logger/logger.service';
import { AllExceptionsFilter } from './logger/all-exceptions.filter';
import { LoggerMiddleware } from './logger/logger.middleware';
import { runStartupMigrations } from './database/startup-migrations';
import { buildCorsOptions, resolveCorsConfig } from './common/cors.config';
import { securityHeadersMiddleware } from './common/security.middleware';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

async function bootstrap() {
  dotenv.config();
  if (!process.env.DATABASE_URL) {
    dotenv.config({ path: path.resolve(__dirname, '../.env') });
  }

  const appLogger = new AppLogger();
  appLogger.log('Starting Classroom Hub backend...');

  // Fail fast on missing/weak JWT_SECRET or invalid CORS configuration before connecting to the DB.
  const isProduction = process.env.NODE_ENV === 'production';
  const jwtSecret = process.env.JWT_SECRET?.trim() || '';
  if (!jwtSecret) {
    appLogger.error('Backend startup aborted: JWT_SECRET environment variable is required.');
    process.exit(1);
  }
  if (isProduction && jwtSecret.length < 32) {
    appLogger.warn('Security warning: JWT_SECRET is shorter than 32 characters in production. Consider rotating to a stronger secret.');
  }

  let corsConfig;
  try {
    corsConfig = resolveCorsConfig(process.env);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    appLogger.error(`Backend startup aborted due to invalid CORS configuration: ${reason}`);
    process.exit(1);
  }

  // Run pending TypeORM migrations BEFORE creating NestJS app or accepting requests.
  try {
    await runStartupMigrations(appLogger);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    appLogger.error(`Backend startup aborted because database migration failed: ${reason}`);
    process.exit(1);
  }

  const app = await NestFactory.create(AppModule);

  app.useGlobalFilters(new AllExceptionsFilter(appLogger));
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  // Security headers + request logging middleware
  app.use(securityHeadersMiddleware);
  app.use((req, res, next) => new LoggerMiddleware(appLogger).use(req, res, next));

  // CORS configuration: strict validated allowlist in production (fail-closed)
  app.enableCors(
    buildCorsOptions(corsConfig, (origin) => {
      appLogger.warn(`Blocked CORS request from unapproved origin: ${origin}`);
    }),
  );

  app.setGlobalPrefix('api', {
    exclude: ['health', 'api/health'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Protect Swagger in production unless explicitly enabled via ENABLE_SWAGGER=true
  const enableSwagger = !isProduction || process.env.ENABLE_SWAGGER === 'true';
  if (enableSwagger) {
    const config = new DocumentBuilder()
      .setTitle('Classcraft Hub API')
      .setDescription('The Classcraft Hub API description')
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api-docs', app, document);
    appLogger.log('Swagger enabled at /api-docs');
  } else {
    appLogger.log('Swagger disabled in production (set ENABLE_SWAGGER=true to enable).');
  }

  // Serve frontend SPA in single-container deployment if build artifacts exist
  const clientPaths = [
    process.env.CLIENT_BUILD_PATH,
    path.resolve(__dirname, '../client'), // Docker container layout (/app/client)
    path.resolve(__dirname, '../../web/dist'), // Monorepo build layout
  ].filter(Boolean) as string[];

  for (const clientPath of clientPaths) {
    if (fs.existsSync(clientPath)) {
      const express = require('express');
      const expressApp = app.getHttpAdapter().getInstance();
      expressApp.use(express.static(clientPath));
      expressApp.use((req: any, res: any, next: any) => {
        if (
          req.method !== 'GET' ||
          req.path.startsWith('/api') ||
          req.path.startsWith('/socket.io') ||
          req.path.startsWith('/health')
        ) {
          return next();
        }
        res.sendFile(path.join(clientPath, 'index.html'));
      });
      appLogger.log(`Serving frontend SPA from ${clientPath}`);
      break;
    }
  }

  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  await app.listen(port, '0.0.0.0');
  appLogger.log(`Server running at http://localhost:${port}/api`);
}
bootstrap();

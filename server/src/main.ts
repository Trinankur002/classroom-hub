import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AppLogger } from './logger/logger.service';
import { AllExceptionsFilter } from './logger/all-exceptions.filter';
import { LoggerMiddleware } from './logger/logger.middleware';
import { runStartupMigrations } from './database/startup-migrations';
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

  // Request logging middleware
  app.use((req, res, next) => new LoggerMiddleware(appLogger).use(req, res, next));

  // CORS configuration: strict allowlist in production when FRONTEND_URL is set
  const isProduction = process.env.NODE_ENV === 'production';
  const configuredOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (isProduction && configuredOrigins.length > 0) {
    app.enableCors({
      origin: (origin, callback) => {
        // Allow same-origin / server-to-server / curl requests without Origin header
        if (!origin || configuredOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`), false);
      },
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      allowedHeaders: 'Content-Type, Authorization',
      credentials: true,
    });
  } else {
    if (isProduction && configuredOrigins.length === 0) {
      appLogger.warn(
        'NODE_ENV=production without FRONTEND_URL configured. Falling back to reflecting request origin; set FRONTEND_URL to restrict CORS.',
      );
    }
    app.enableCors({
      origin: true,
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      allowedHeaders: 'Content-Type, Authorization',
      credentials: true,
    });
  }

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

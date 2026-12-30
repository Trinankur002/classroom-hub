import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { getMigrationsGlob, MIGRATIONS_TABLE_NAME } from './startup-migrations';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL environment variable is required to run TypeORM CLI commands.');
}

const isCompiled = __filename.endsWith('.js');

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  synchronize: false,
  logging: process.env.TYPEORM_LOGGING === 'true',
  entities: [
    isCompiled
      ? path.resolve(__dirname, '../**/*.entity.js')
      : path.resolve(__dirname, '../**/*.entity.ts'),
  ],
  migrations: getMigrationsGlob(__dirname, isCompiled),
  migrationsTableName: MIGRATIONS_TABLE_NAME,
});

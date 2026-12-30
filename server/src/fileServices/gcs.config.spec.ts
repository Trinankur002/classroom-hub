import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getBucket, resolveGcpKeyPath } from './gcs.config';

describe('gcs.config', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('resolves absolute Render secret paths unchanged', () => {
    expect(resolveGcpKeyPath('/etc/secrets/gcp-key.json')).toBe(
      '/etc/secrets/gcp-key.json',
    );
  });

  it('resolves relative local paths against process.cwd()', () => {
    expect(resolveGcpKeyPath('./gcp-key.json')).toBe(
      path.resolve(process.cwd(), './gcp-key.json'),
    );
  });

  it('throws a clear error when GCP_KEY_FILE is missing or blank', () => {
    expect(() => resolveGcpKeyPath(undefined)).toThrow(/GCP_KEY_FILE is not set/);
    expect(() => resolveGcpKeyPath('   ')).toThrow(/GCP_KEY_FILE is not set/);
  });

  it('throws a clear error when key file does not exist', () => {
    process.env.GCP_PROJECT_ID = 'test-project';
    process.env.GCP_BUCKET_NAME = 'test-bucket';
    process.env.GCP_KEY_FILE = path.join(os.tmpdir(), 'nonexistent-gcp-key-xyz.json');

    expect(() => getBucket()).toThrow(/GCP key file not found/);
  });

  it('throws a clear error when key file contains invalid JSON', () => {
    const tmpFile = path.join(os.tmpdir(), `bad-gcp-key-${Date.now()}.json`);
    fs.writeFileSync(tmpFile, '{ not valid json', 'utf8');
    try {
      process.env.GCP_PROJECT_ID = 'test-project';
      process.env.GCP_BUCKET_NAME = 'test-bucket';
      process.env.GCP_KEY_FILE = tmpFile;

      expect(() => getBucket()).toThrow(/not valid JSON/);
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });
});

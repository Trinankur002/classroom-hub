import { BadRequestException } from '@nestjs/common';
import {
  assertValidAvatarFile,
  assertValidEducationalFile,
  sanitizeFilename,
} from './file-validation';

const makeFile = (
  originalname: string,
  mimetype: string,
  buffer: Buffer,
): Express.Multer.File => ({
  originalname,
  mimetype,
  buffer,
  size: buffer.length,
  fieldname: 'file',
  encoding: '7bit',
  stream: undefined as any,
  destination: '',
  filename: originalname,
  path: '',
});

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj');
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const ZIP_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
const WEBP_BYTES = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ');
const HTML_BYTES = Buffer.from('<!doctype html><html><script>alert(1)</script></html>');
const EXE_BYTES = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);

describe('file-validation', () => {
  it('allows valid educational documents and media with matching magic bytes', () => {
    expect(() => assertValidEducationalFile(makeFile('notes.pdf', 'application/pdf', PDF_BYTES))).not.toThrow();
    expect(() =>
      assertValidEducationalFile(
        makeFile(
          'slides.pptx',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          ZIP_BYTES,
        ),
      ),
    ).not.toThrow();
    expect(() =>
      assertValidEducationalFile(
        makeFile(
          'homework.docx',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ZIP_BYTES,
        ),
      ),
    ).not.toThrow();
    expect(() => assertValidEducationalFile(makeFile('data.csv', 'text/csv', Buffer.from('a,b\n1,2')))).not.toThrow();
    expect(() => assertValidEducationalFile(makeFile('archive.zip', 'application/zip', ZIP_BYTES))).not.toThrow();
    expect(() => assertValidEducationalFile(makeFile('diagram.png', 'image/png', PNG_BYTES))).not.toThrow();
  });

  it('blocks dangerous extensions, MIMEs, and spoofed content signatures', () => {
    expect(() => assertValidEducationalFile(makeFile('xss.html', 'text/html', HTML_BYTES))).toThrow(BadRequestException);
    expect(() => assertValidEducationalFile(makeFile('icon.svg', 'image/svg+xml', Buffer.from('<svg></svg>')))).toThrow(BadRequestException);
    expect(() => assertValidEducationalFile(makeFile('payload.js', 'application/javascript', Buffer.from('alert(1)')))).toThrow(BadRequestException);
    expect(() => assertValidEducationalFile(makeFile('tool.exe', 'application/octet-stream', EXE_BYTES))).toThrow(BadRequestException);
    expect(() => assertValidEducationalFile(makeFile('script.sh', 'application/x-sh', Buffer.from('#!/bin/sh')))).toThrow(BadRequestException);
    expect(() => assertValidEducationalFile(makeFile('disguised.pdf', 'text/html', PDF_BYTES))).toThrow(BadRequestException);
    // Magic-byte spoofing checks
    expect(() => assertValidEducationalFile(makeFile('spoofed.pdf', 'application/pdf', HTML_BYTES))).toThrow(BadRequestException);
    expect(() => assertValidEducationalFile(makeFile('spoofed.png', 'image/png', EXE_BYTES))).toThrow(BadRequestException);
    expect(() => assertValidEducationalFile(makeFile('spoofed.zip', 'application/zip', HTML_BYTES))).toThrow(BadRequestException);
    expect(() => assertValidEducationalFile(makeFile('binary.txt', 'text/plain', EXE_BYTES))).toThrow(BadRequestException);
  });

  it('validates avatar images strictly including magic bytes', () => {
    expect(() => assertValidAvatarFile(makeFile('me.png', 'image/png', PNG_BYTES))).not.toThrow();
    expect(() => assertValidAvatarFile(makeFile('me.webp', 'image/webp', WEBP_BYTES))).not.toThrow();
    expect(() => assertValidAvatarFile(makeFile('me.png', 'image/png', HTML_BYTES))).toThrow(BadRequestException);
    expect(() => assertValidAvatarFile(makeFile('me.svg', 'image/svg+xml', Buffer.from('<svg/>')))).toThrow(BadRequestException);
    expect(() => assertValidAvatarFile(makeFile('me.pdf', 'application/pdf', PDF_BYTES))).toThrow(BadRequestException);
  });

  it('sanitizes filenames against path traversal and special chars', () => {
    expect(sanitizeFilename('../../evil<script>.pdf')).toBe('evil_script_.pdf');
  });
});

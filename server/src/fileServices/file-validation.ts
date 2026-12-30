import {
  BadRequestException,
} from '@nestjs/common';
import * as path from 'path';

const DANGEROUS_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.xhtml',
  '.shtml',
  '.svg',
  '.svgz',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.jsx',
  '.tsx',
  '.php',
  '.phtml',
  '.asp',
  '.aspx',
  '.jsp',
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.com',
  '.scr',
  '.ps1',
  '.vbs',
  '.sh',
  '.bash',
  '.dll',
  '.so',
  '.dylib',
  '.jar',
]);

const ALLOWED_EDUCATIONAL_EXTENSIONS = new Set([
  // Documents
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
  '.rtf',
  '.txt',
  '.csv',
  '.md',
  // Images
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  // Audio
  '.mp3',
  '.wav',
  '.m4a',
  '.ogg',
  '.aac',
  // Video
  '.mp4',
  '.webm',
  '.mov',
  // Archives & structured data
  '.zip',
  '.json',
]);

const ALLOWED_EDUCATIONAL_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'application/rtf',
  'text/rtf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/aac',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream', // Allowed only when extension AND magic bytes match allowlist
]);

const DANGEROUS_MIMES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'application/x-msdownload',
  'application/x-sh',
  'application/x-httpd-php',
]);

const ALLOWED_AVATAR_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const ZIP_BASED_EXTENSIONS = new Set(['.zip', '.docx', '.xlsx', '.pptx', '.odt', '.ods', '.odp']);
const OLE2_EXTENSIONS = new Set(['.doc', '.xls', '.ppt']);

function startsWithBytes(buf: Buffer, bytes: number[], offset = 0): boolean {
  if (!buf || buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
}

function hasDangerousBinaryOrMarkupSignature(buf: Buffer): boolean {
  if (!buf || buf.length === 0) return false;

  // Windows PE executable (MZ) or Linux ELF (\x7fELF) or Mach-O
  if (startsWithBytes(buf, [0x4d, 0x5a]) || startsWithBytes(buf, [0x7f, 0x45, 0x4c, 0x46])) {
    return true;
  }

  // Shebang script (#!)
  if (startsWithBytes(buf, [0x23, 0x21])) {
    return true;
  }

  // Inspect leading UTF-8 text (first 512 bytes) for HTML/SVG/script/PHP payloads
  const head = buf.subarray(0, Math.min(buf.length, 512)).toString('utf8').trimStart().toLowerCase();
  if (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<script') ||
    head.startsWith('<svg') ||
    head.startsWith('<?php')
  ) {
    return true;
  }

  return false;
}

function hasValidMagicBytes(ext: string, buf?: Buffer): boolean {
  // Skip magic-byte enforcement only if caller didn't populate a buffer
  if (!buf || buf.length === 0) return true;

  if (ext === '.pdf') {
    return startsWithBytes(buf, [0x25, 0x50, 0x44, 0x46]); // %PDF
  }
  if (ext === '.png') {
    return startsWithBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return startsWithBytes(buf, [0xff, 0xd8, 0xff]);
  }
  if (ext === '.gif') {
    return startsWithBytes(buf, [0x47, 0x49, 0x46, 0x38]); // GIF8
  }
  if (ext === '.webp') {
    return (
      startsWithBytes(buf, [0x52, 0x49, 0x46, 0x46]) && // RIFF
      startsWithBytes(buf, [0x57, 0x45, 0x42, 0x50], 8) // WEBP
    );
  }
  if (ZIP_BASED_EXTENSIONS.has(ext)) {
    // PK\x03\x04, empty archive PK\x05\x06, or spanned PK\x07\x08
    return (
      startsWithBytes(buf, [0x50, 0x4b, 0x03, 0x04]) ||
      startsWithBytes(buf, [0x50, 0x4b, 0x05, 0x06]) ||
      startsWithBytes(buf, [0x50, 0x4b, 0x07, 0x08])
    );
  }
  if (OLE2_EXTENSIONS.has(ext)) {
    return startsWithBytes(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  }
  if (ext === '.rtf') {
    return startsWithBytes(buf, [0x7b, 0x5c, 0x72, 0x74, 0x66]); // {\rtf
  }
  if (ext === '.wav') {
    return (
      startsWithBytes(buf, [0x52, 0x49, 0x46, 0x46]) &&
      startsWithBytes(buf, [0x57, 0x41, 0x56, 0x45], 8)
    );
  }
  if (ext === '.ogg') {
    return startsWithBytes(buf, [0x4f, 0x67, 0x67, 0x53]); // OggS
  }
  if (ext === '.mp3') {
    return (
      startsWithBytes(buf, [0x49, 0x44, 0x33]) || // ID3
      (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
    );
  }
  if (ext === '.aac') {
    return buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xf0) === 0xf0;
  }
  if (ext === '.mp4' || ext === '.m4a' || ext === '.mov') {
    return startsWithBytes(buf, [0x66, 0x74, 0x79, 0x70], 4); // ftyp
  }
  if (ext === '.webm') {
    return startsWithBytes(buf, [0x1a, 0x45, 0xdf, 0xa3]); // EBML
  }
  if (ext === '.txt' || ext === '.csv' || ext === '.md' || ext === '.json') {
    // Reject obvious binary/NUL bytes in text files
    const sample = buf.subarray(0, Math.min(buf.length, 512));
    return !sample.includes(0x00);
  }

  return true;
}

export function sanitizeFilename(originalname: string): string {
  const base = path.basename(originalname || 'file');
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.+/g, '.');
  return cleaned.slice(0, 120) || 'file';
}

export function assertValidEducationalFile(file: Express.Multer.File): void {
  if (!file) {
    throw new BadRequestException('File is required.');
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase().split(';')[0].trim();

  if (DANGEROUS_EXTENSIONS.has(ext) || DANGEROUS_MIMES.has(mime)) {
    throw new BadRequestException(
      `File type "${ext || mime}" is not allowed for security reasons.`,
    );
  }

  if (!ALLOWED_EDUCATIONAL_EXTENSIONS.has(ext)) {
    throw new BadRequestException(
      `Unsupported file extension "${ext || 'unknown'}". Allowed formats include PDF, Office/OpenDocument, TXT, CSV, MD, images (JPG/PNG/WEBP/GIF), audio/video, JSON, and ZIP.`,
    );
  }

  if (mime && !ALLOWED_EDUCATIONAL_MIMES.has(mime)) {
    throw new BadRequestException(
      `Unsupported file MIME type "${mime}".`,
    );
  }

  if (hasDangerousBinaryOrMarkupSignature(file.buffer)) {
    throw new BadRequestException(
      'File content failed security inspection and was rejected.',
    );
  }

  if (!hasValidMagicBytes(ext, file.buffer)) {
    throw new BadRequestException(
      `File content does not match the declared "${ext}" format.`,
    );
  }
}

export function assertValidEducationalFiles(files?: Express.Multer.File[]): void {
  if (!files?.length) return;
  for (const file of files) {
    assertValidEducationalFile(file);
  }
}

export function assertValidAvatarFile(file: Express.Multer.File): void {
  if (!file) {
    throw new BadRequestException('Avatar image file is required.');
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase().split(';')[0].trim();

  if (!ALLOWED_AVATAR_EXTENSIONS.has(ext) || !ALLOWED_AVATAR_MIMES.has(mime)) {
    throw new BadRequestException(
      'Invalid avatar image. Allowed formats: JPG, PNG, WEBP, GIF.',
    );
  }

  if (hasDangerousBinaryOrMarkupSignature(file.buffer) || !hasValidMagicBytes(ext, file.buffer)) {
    throw new BadRequestException(
      'Avatar image content does not match a valid image format.',
    );
  }
}

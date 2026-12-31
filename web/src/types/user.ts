export enum Role {
  SuperAdmin = 'SuperAdmin',
  InstitutionAdmin = 'InstitutionAdmin',
  SystemUser = 'SystemUser',
  Teacher = 'Teacher',
  Student = 'Student',
}

export type UserStatus =
  | 'active'
  | 'inactive'
  | 'suspended'
  | 'pending_verification'
  | 'archived';

export interface UserInstitutionSummary {
  id: string;
  name: string;
  slug: string;
  code: string;
  status: 'active' | 'inactive' | 'suspended';
}

export class User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role?: Role;
  status?: UserStatus;
  isActive?: boolean;
  institutionId?: string | null;
  institution?: UserInstitutionSummary | null;
  emailVerifiedAt?: string | Date | null;
  suspendedReason?: string | null;
  suspendedAt?: string | Date | null;
  deletedAt?: string | Date | null;
  avatarUrl?: string | null;
  lastLoginAt?: string | Date | null;
  passwordChangedAt?: string | Date | null;
  createdAt?: string | Date;
}

export interface IClassroomUser {
  id: string;
  name: string;
  email: string;
  role: 'SuperAdmin' | 'InstitutionAdmin' | 'SystemUser' | 'Teacher' | 'Student';
  status?: UserStatus;
  avatarUrl?: string | null;
  isActive?: boolean;
  institutionId?: string | null;
  institution?: UserInstitutionSummary | null;
  emailVerifiedAt?: string | Date | null;
  suspendedReason?: string | null;
  suspendedAt?: string | Date | null;
  deletedAt?: string | Date | null;
  lastLoginAt?: string | Date | null;
  passwordChangedAt?: string | Date | null;
  createdAt: Date | string;
}

export interface UserSessionItem {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  isCurrent: boolean;
}

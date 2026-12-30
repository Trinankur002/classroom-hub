export enum Role {
  SuperAdmin = 'SuperAdmin',
  InstitutionAdmin = 'InstitutionAdmin',
  SystemUser = 'SystemUser',
  Teacher = 'Teacher',
  Student = 'Student',
}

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
  isActive?: boolean;
  institutionId?: string | null;
  institution?: UserInstitutionSummary | null;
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
  avatarUrl?: string | null;
  isActive?: boolean;
  institutionId?: string | null;
  institution?: UserInstitutionSummary | null;
  lastLoginAt?: string | Date | null;
  passwordChangedAt?: string | Date | null;
  createdAt: Date | string;
}

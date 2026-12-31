import { IClassroomUser, Role, UserInstitutionSummary } from "./user";

export type InstitutionStatus = "active" | "inactive" | "suspended";

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface PlatformSettingsMap {
  allowPublicRegistration: boolean;
  allowTeacherRegistration: boolean;
  requireEmailVerification: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  platformAnnouncement: string;
  defaultMaxUsersPerInstitution: number;
  defaultMaxClassroomsPerInstitution: number;
}

export interface PublicPlatformSettings {
  allowPublicRegistration: boolean;
  allowTeacherRegistration: boolean;
  requireEmailVerification: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  platformAnnouncement: string;
}

export interface AuthEventItem {
  id: string;
  userId: string | null;
  email: string | null;
  institutionId: string | null;
  eventType: string;
  success: boolean;
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  institutionId: string | null;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AdminDashboardSummary {
  totals: {
    institutions: number;
    activeInstitutions: number;
    suspendedInstitutions: number;
    users: number;
    activeUsers: number;
    inactiveUsers: number;
    superAdmins: number;
    institutionAdmins: number;
    legacySystemUsers: number;
    teachers: number;
    students: number;
    classrooms: number;
    activeLiveSessions: number;
  };
  trends: {
    windowDays: number;
    usersByDay: Array<{ date: string; count: number }>;
    institutionsByDay: Array<{ date: string; count: number }>;
  };
  pendingActions: {
    inactiveInstitutions: number;
    suspendedInstitutions: number;
    inactiveUsers: number;
    legacySystemUsers: number;
  };
  recentAuditLogs: AuditLogItem[];
}

export interface AdminInstitution {
  id: string;
  name: string;
  slug: string;
  code: string;
  contactEmail: string | null;
  description: string | null;
  status: InstitutionStatus;
  maxUsers: number | null;
  maxClassrooms: number | null;
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  counts?: {
    users: number;
    admins: number;
    classrooms: number;
    teachers?: number;
    students?: number;
  };
}

export interface AdminInstitutionDetail extends AdminInstitution {
  counts: {
    users: number;
    teachers: number;
    students: number;
    admins: number;
    classrooms: number;
  };
  admins: AdminUser[];
  classrooms: Array<{
    id: string;
    name: string;
    joinCode: string;
    studentCount: number;
    teacher: { id: string; name: string; email: string } | null;
    createdAt: string;
  }>;
}

export interface AdminUser extends Omit<IClassroomUser, "role"> {
  role: Role | string;
  isActive: boolean;
  institutionId: string | null;
  institution?: UserInstitutionSummary | null;
  lastLoginAt?: string | null;
  passwordChangedAt?: string | null;
  createdAt: string;
}

export interface AdminUserDetail {
  user: AdminUser;
  stats: {
    classroomsOwned: number;
    classroomsEnrolled: number;
    submissions: number;
    doubts: number;
  };
  recentAuditLogs: AuditLogItem[];
}

export interface AdminSystemHealth {
  status: "healthy" | "unhealthy";
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  services: {
    database: { status: string; latencyMs?: number; error?: string; provider?: string };
    redis: { status: string; latencyMs?: number; error?: string; host?: string };
    livekit: { status: string; latencyMs?: number; httpStatus?: number; error?: string; url?: string };
    storage: { status: string; provider?: string; bucket?: string; keyFileFound?: boolean };
    email: { status: string; provider?: string };
  };
  metrics: {
    activeLiveSessions: number;
  };
  system: {
    memoryRssMB: number;
    memoryHeapUsedMB: number;
    nodeVersion: string;
  };
}

export interface AdminClassroomItem {
  id: string;
  name: string;
  description: string | null;
  joinCode: string;
  studentCount: number;
  institutionId: string | null;
  teacher: { id: string; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

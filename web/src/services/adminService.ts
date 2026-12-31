import api from "./api";
import {
  AdminClassroomItem,
  AdminDashboardSummary,
  AdminInstitution,
  AdminInstitutionDetail,
  AdminSystemHealth,
  AdminUser,
  AdminUserDetail,
  AuditLogItem,
  AuthEventItem,
  InstitutionStatus,
  PaginatedResponse,
  PlatformSettingsMap,
  PublicPlatformSettings,
} from "@/types/admin";

export function extractAdminError(error: unknown): string {
  const err = error as {
    response?: { data?: { message?: string | string[] } };
    message?: string;
  };
  const msg = err?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(", ");
  if (typeof msg === "string" && msg.trim()) return msg;
  return err?.message || "Something went wrong";
}

class AdminService {
  async getPublicSettings(): Promise<PublicPlatformSettings> {
    const res = await api.get<PublicPlatformSettings>("/admin/settings/public");
    return res.data;
  }

  async getDashboardSummary(days = 30): Promise<AdminDashboardSummary> {
    const res = await api.get<AdminDashboardSummary>("/admin/dashboard/summary", {
      params: { days },
    });
    return res.data;
  }

  async getSystemHealth(): Promise<AdminSystemHealth> {
    const res = await api.get<AdminSystemHealth>("/admin/system/health");
    return res.data;
  }

  async listInstitutions(params?: {
    search?: string;
    status?: InstitutionStatus | "";
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminInstitution>> {
    const res = await api.get<PaginatedResponse<AdminInstitution>>("/admin/institutions", {
      params: {
        search: params?.search || undefined,
        status: params?.status || undefined,
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
      },
    });
    return res.data;
  }

  async createInstitution(payload: {
    name: string;
    slug?: string;
    code?: string;
    contactEmail?: string;
    description?: string;
    status?: InstitutionStatus;
    maxUsers?: number;
    maxClassrooms?: number;
  }): Promise<AdminInstitution> {
    const res = await api.post<AdminInstitution>("/admin/institutions", payload);
    return res.data;
  }

  async getInstitution(id: string): Promise<AdminInstitutionDetail> {
    const res = await api.get<AdminInstitutionDetail>(`/admin/institutions/${id}`);
    return res.data;
  }

  async updateInstitution(
    id: string,
    payload: {
      name?: string;
      contactEmail?: string;
      description?: string;
      maxUsers?: number | null;
      maxClassrooms?: number | null;
    },
  ): Promise<AdminInstitution> {
    const res = await api.patch<AdminInstitution>(`/admin/institutions/${id}`, payload);
    return res.data;
  }

  async updateInstitutionSettings(
    id: string,
    settings: Record<string, unknown>,
  ): Promise<AdminInstitution> {
    const res = await api.patch<AdminInstitution>(`/admin/institutions/${id}/settings`, { settings });
    return res.data;
  }

  async archiveOrDeleteInstitution(id: string): Promise<{ success: boolean; mode: "deleted" | "archived" }> {
    const res = await api.delete<{ success: boolean; mode: "deleted" | "archived" }>(
      `/admin/institutions/${id}`,
    );
    return res.data;
  }

  async updateInstitutionStatus(
    id: string,
    payload: { status: InstitutionStatus; reason?: string; revokeSessions?: boolean },
  ): Promise<AdminInstitution> {
    const res = await api.patch<AdminInstitution>(`/admin/institutions/${id}/status`, payload);
    return res.data;
  }

  async assignInstitutionAdmin(
    id: string,
    payload: { userId?: string; email?: string; name?: string; password?: string; forceTransfer?: boolean },
  ): Promise<AdminUser> {
    const res = await api.post<AdminUser>(`/admin/institutions/${id}/admins`, payload);
    return res.data;
  }

  async removeInstitutionAdmin(
    institutionId: string,
    userId: string,
    targetRole: "Teacher" | "Student" = "Teacher",
  ): Promise<{ success: boolean }> {
    const res = await api.delete<{ success: boolean }>(
      `/admin/institutions/${institutionId}/admins/${userId}`,
      { params: { targetRole } },
    );
    return res.data;
  }

  async listInstitutionUsers(
    id: string,
    params?: { search?: string; role?: string; page?: number; limit?: number },
  ): Promise<PaginatedResponse<AdminUser>> {
    const res = await api.get<PaginatedResponse<AdminUser>>(`/admin/institutions/${id}/users`, {
      params: {
        search: params?.search || undefined,
        role: params?.role || undefined,
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
      },
    });
    return res.data;
  }

  async listInstitutionClassrooms(
    id: string,
    params?: { search?: string; page?: number; limit?: number },
  ): Promise<PaginatedResponse<AdminClassroomItem>> {
    const res = await api.get<PaginatedResponse<AdminClassroomItem>>(
      `/admin/institutions/${id}/classrooms`,
      {
        params: {
          search: params?.search || undefined,
          page: params?.page ?? 1,
          limit: params?.limit ?? 20,
        },
      },
    );
    return res.data;
  }

  async listUsers(params?: {
    search?: string;
    role?: string;
    status?: string;
    isActive?: boolean | "";
    includeArchived?: boolean;
    institutionId?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminUser>> {
    const res = await api.get<PaginatedResponse<AdminUser>>("/admin/users", {
      params: {
        search: params?.search || undefined,
        role: params?.role || undefined,
        status: params?.status || undefined,
        isActive: params?.isActive === "" || params?.isActive === undefined ? undefined : params.isActive,
        includeArchived: params?.includeArchived || undefined,
        institutionId: params?.institutionId || undefined,
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
      },
    });
    return res.data;
  }

  async createUser(payload: {
    name: string;
    email: string;
    password: string;
    role: string;
    institutionId?: string | null;
    isActive?: boolean;
  }): Promise<AdminUser> {
    const res = await api.post<AdminUser>("/admin/users", payload);
    return res.data;
  }

  async updateUser(
    id: string,
    payload: {
      name?: string;
      email?: string;
      institutionId?: string | null;
      reason?: string;
    },
  ): Promise<AdminUser> {
    const res = await api.patch<AdminUser>(`/admin/users/${id}`, payload);
    return res.data;
  }

  async suspendUser(id: string, reason?: string): Promise<AdminUser> {
    const res = await api.patch<AdminUser>(`/admin/users/${id}/suspend`, { reason });
    return res.data;
  }

  async reactivateUser(id: string): Promise<AdminUser> {
    const res = await api.post<AdminUser>(`/admin/users/${id}/reactivate`);
    return res.data;
  }

  async archiveUser(id: string): Promise<{ success: boolean; user: AdminUser }> {
    const res = await api.delete<{ success: boolean; user: AdminUser }>(`/admin/users/${id}`);
    return res.data;
  }

  async restoreUser(id: string): Promise<AdminUser> {
    const res = await api.post<AdminUser>(`/admin/users/${id}/restore`);
    return res.data;
  }

  async migrateSystemUser(
    id: string,
    payload: { targetRole: string; institutionId?: string | null; reason?: string },
  ): Promise<AdminUser> {
    const res = await api.post<AdminUser>(`/admin/system-users/${id}/migrate`, payload);
    return res.data;
  }

  async listAuthLogs(params?: {
    userId?: string;
    email?: string;
    eventType?: string;
    success?: boolean | "";
    institutionId?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AuthEventItem>> {
    const res = await api.get<PaginatedResponse<AuthEventItem>>("/admin/auth-logs", {
      params: {
        userId: params?.userId || undefined,
        email: params?.email || undefined,
        eventType: params?.eventType || undefined,
        success: params?.success === "" || params?.success === undefined ? undefined : params.success,
        institutionId: params?.institutionId || undefined,
        from: params?.from || undefined,
        to: params?.to || undefined,
        page: params?.page ?? 1,
        limit: params?.limit ?? 50,
      },
    });
    return res.data;
  }

  // ---- Scoped Institution Admin Portal ----
  async getMyInstitution(): Promise<AdminInstitutionDetail> {
    const res = await api.get<AdminInstitutionDetail>("/institution/me");
    return res.data;
  }

  async listMyInstitutionUsers(params?: {
    search?: string;
    role?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminUser>> {
    const res = await api.get<PaginatedResponse<AdminUser>>("/institution/users", {
      params: {
        search: params?.search || undefined,
        role: params?.role || undefined,
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
      },
    });
    return res.data;
  }

  async createMyInstitutionUser(payload: {
    name: string;
    email: string;
    password: string;
    role: "Teacher" | "Student";
  }): Promise<AdminUser> {
    const res = await api.post<AdminUser>("/institution/users", payload);
    return res.data;
  }

  async updateMyInstitutionUser(
    userId: string,
    payload: { name?: string; role?: "Teacher" | "Student"; reason?: string },
  ): Promise<AdminUser> {
    const res = await api.patch<AdminUser>(`/institution/users/${userId}`, payload);
    return res.data;
  }

  async updateMyInstitutionUserStatus(
    userId: string,
    payload: { isActive: boolean; reason?: string },
  ): Promise<AdminUser> {
    const res = await api.patch<AdminUser>(`/institution/users/${userId}/status`, payload);
    return res.data;
  }

  async deleteMyInstitutionClassroom(classroomId: string): Promise<{ success: boolean }> {
    const res = await api.delete<{ success: boolean }>(`/institution/classrooms/${classroomId}`);
    return res.data;
  }

  async listMyInstitutionClassrooms(params?: {
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminClassroomItem>> {
    const res = await api.get<PaginatedResponse<AdminClassroomItem>>("/institution/classrooms", {
      params: {
        search: params?.search || undefined,
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
      },
    });
    return res.data;
  }

  async listMyInstitutionAuditLogs(params?: {
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AuditLogItem>> {
    const res = await api.get<PaginatedResponse<AuditLogItem>>("/institution/audit-logs", {
      params: { page: params?.page ?? 1, limit: params?.limit ?? 25 },
    });
    return res.data;
  }

  async listAdmins(params?: {
    search?: string;
    role?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminUser>> {
    const res = await api.get<PaginatedResponse<AdminUser>>("/admin/admins", {
      params: {
        search: params?.search || undefined,
        role: params?.role || undefined,
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
      },
    });
    return res.data;
  }

  async getUser(id: string): Promise<AdminUserDetail> {
    const res = await api.get<AdminUserDetail>(`/admin/users/${id}`);
    return res.data;
  }

  async getUserAuditLogs(
    id: string,
    params?: { page?: number; limit?: number },
  ): Promise<PaginatedResponse<AuditLogItem>> {
    const res = await api.get<PaginatedResponse<AuditLogItem>>(`/admin/users/${id}/audit-logs`, {
      params: { page: params?.page ?? 1, limit: params?.limit ?? 20 },
    });
    return res.data;
  }

  async updateUserRole(
    id: string,
    payload: { role: string; institutionId?: string | null; reason?: string },
  ): Promise<AdminUser> {
    const res = await api.patch<AdminUser>(`/admin/users/${id}/role`, payload);
    return res.data;
  }

  async updateUserStatus(
    id: string,
    payload: { isActive: boolean; reason?: string },
  ): Promise<AdminUser> {
    const res = await api.patch<AdminUser>(`/admin/users/${id}/status`, payload);
    return res.data;
  }

  async revokeUserSessions(id: string): Promise<{ success: boolean }> {
    const res = await api.post<{ success: boolean }>(`/admin/users/${id}/revoke-sessions`);
    return res.data;
  }

  async triggerPasswordReset(id: string): Promise<{ message: string }> {
    const res = await api.post<{ message: string }>(`/admin/users/${id}/trigger-password-reset`);
    return res.data;
  }

  async getPlatformSettings(): Promise<{ settings: PlatformSettingsMap; updatedAt: string | null }> {
    const res = await api.get<{ settings: PlatformSettingsMap; updatedAt: string | null }>(
      "/admin/settings",
    );
    return res.data;
  }

  async updatePlatformSettings(
    payload: Partial<PlatformSettingsMap>,
  ): Promise<{ settings: PlatformSettingsMap; updatedAt: string | null }> {
    const res = await api.patch<{ settings: PlatformSettingsMap; updatedAt: string | null }>(
      "/admin/settings",
      payload,
    );
    return res.data;
  }

  async listAuditLogs(params?: {
    actorId?: string;
    action?: string;
    resourceType?: string;
    institutionId?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AuditLogItem>> {
    const res = await api.get<PaginatedResponse<AuditLogItem>>("/admin/audit-logs", {
      params: {
        actorId: params?.actorId || undefined,
        action: params?.action || undefined,
        resourceType: params?.resourceType || undefined,
        institutionId: params?.institutionId || undefined,
        from: params?.from || undefined,
        to: params?.to || undefined,
        page: params?.page ?? 1,
        limit: params?.limit ?? 25,
      },
    });
    return res.data;
  }
}

export default new AdminService();

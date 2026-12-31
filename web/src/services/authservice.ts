import api from "./api";
import { UserSessionItem } from "@/types/user";

class AuthService {
  async login(email: string, password: string): Promise<{ access_token: string }> {
    const res = await api.post(`/auth/login`, { email, password });
    return res.data;
  }

  async signup(data: { name: string; email: string; password: string; role: string }): Promise<{ access_token: string }> {
    const res = await api.post(`/auth/signup`, data);
    return res.data;
  }

  async refresh(): Promise<{ access_token: string }> {
    const res = await api.post(`/auth/refresh`, {});
    return res.data;
  }

  async logout(): Promise<{ success: boolean }> {
    const res = await api.post(`/auth/logout`, {});
    return res.data;
  }

  async logoutAll(): Promise<{ success: boolean }> {
    const res = await api.post(`/auth/logout-all`, {});
    return res.data;
  }

  async getSessions(): Promise<UserSessionItem[]> {
    const res = await api.get<UserSessionItem[]>(`/auth/sessions`);
    return res.data;
  }

  async revokeSession(sessionId: string): Promise<{ success: boolean }> {
    const res = await api.delete(`/auth/sessions/${sessionId}`);
    return res.data;
  }

  async me(): Promise<any> {
    const res = await api.get(`/auth/me`);
    return res.data;
  }

  async updateProfile(name: string): Promise<any> {
    const res = await api.patch(`/auth/me`, { name });
    return res.data;
  }

  async deactivateSelf(password: string, reason?: string): Promise<{ success: boolean }> {
    const res = await api.delete(`/auth/me`, { data: { password, reason } });
    return res.data;
  }

  async changeAvatar(file: File): Promise<any> {
    const formData = new FormData();
    formData.append("file", file);
    const response = await api.post(`/auth/me/avatar`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data;
  }

  // Backward-compatible alias
  async changeAvater(file: File): Promise<any> {
    return { data: await this.changeAvatar(file) };
  }

  async changePassword(data: { oldPassword: string; newPassword: string }): Promise<any> {
    const res = await api.put(`/auth/password`, data);
    return res.data;
  }

  async forgotPassword(email: string): Promise<any> {
    const res = await api.post(`/auth/forgot-password`, { email });
    return res.data;
  }

  async resetPassword(data: { email: string; otp: string; newPassword: string }): Promise<any> {
    const res = await api.post(`/auth/reset-password`, data);
    return res.data;
  }

  async verifyResetOtp(data: { email: string; otp: string }): Promise<any> {
    const res = await api.post(`/auth/verify-reset-otp`, data);
    return res.data;
  }

  async verifyEmail(token: string): Promise<{ message: string }> {
    const res = await api.post(`/auth/verify-email`, { token });
    return res.data;
  }

  async resendVerification(): Promise<{ message: string }> {
    const res = await api.post(`/auth/resend-verification`, {});
    return res.data;
  }
}

export default new AuthService();

import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ResetPassword } from "./ResetPassword";

const mockVerifyResetOtp = vi.fn();
const mockResetPassword = vi.fn();
const mockLoginWithToken = vi.fn();
const mockToast = vi.fn();

vi.mock("@/services/authservice", () => ({
  default: {
    verifyResetOtp: (...args: unknown[]) => mockVerifyResetOtp(...args),
    resetPassword: (...args: unknown[]) => mockResetPassword(...args),
    forgotPassword: vi.fn(),
    me: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ loginWithToken: mockLoginWithToken }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock("@/components/auth/OtpInput", () => ({
  OtpInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input
      aria-label="OTP"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

describe("ResetPassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects SuperAdmin users to /admin after successful password reset", async () => {
    mockVerifyResetOtp.mockResolvedValue({ valid: true });
    mockResetPassword.mockResolvedValue({
      access_token: "fresh-token",
      user: { id: "sa-1", role: "SuperAdmin" },
    });
    mockLoginWithToken.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={["/reset-password?email=admin@example.com"]}>
        <Routes>
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/admin" element={<div>Admin Console</div>} />
          <Route path="/dashboard" element={<div>User Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("OTP"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify OTP" }));

    await waitFor(() => {
      expect(screen.getByLabelText("New Password")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("New Password"), { target: { value: "StrongPass123!" } });
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "StrongPass123!" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset Password" }));

    await waitFor(() => {
      expect(mockLoginWithToken).toHaveBeenCalledWith("fresh-token", {
        id: "sa-1",
        role: "SuperAdmin",
      });
      expect(screen.getByText("Admin Console")).toBeInTheDocument();
    });
  });
});

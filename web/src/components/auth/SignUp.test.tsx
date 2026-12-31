import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SignUp } from "./SignUp";

const mockGetPublicSettings = vi.fn();

vi.mock("@/services/adminService", () => ({
  default: {
    getPublicSettings: () => mockGetPublicSettings(),
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ signup: vi.fn(), isLoading: false }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

describe("SignUp public registration policy flags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hides Teacher role selector when allowTeacherRegistration is false", async () => {
    mockGetPublicSettings.mockResolvedValue({
      allowPublicRegistration: true,
      allowTeacherRegistration: false,
      maintenanceMode: false,
      maintenanceMessage: null,
      requireEmailVerification: false,
    });

    render(
      <MemoryRouter>
        <SignUp />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockGetPublicSettings).toHaveBeenCalled();
    });
    expect(screen.queryByLabelText("Teacher")).not.toBeInTheDocument();
  });

  it("disables registration inputs when allowPublicRegistration is false", async () => {
    mockGetPublicSettings.mockResolvedValue({
      allowPublicRegistration: false,
      allowTeacherRegistration: true,
      maintenanceMode: false,
      maintenanceMessage: null,
      requireEmailVerification: false,
    });

    render(
      <MemoryRouter>
        <SignUp />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Public registration is currently disabled/i)).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Full Name")).toBeDisabled();
    expect(screen.getByLabelText("Email")).toBeDisabled();
  });

  it("displays maintenance banner when maintenanceMode is true", async () => {
    mockGetPublicSettings.mockResolvedValue({
      allowPublicRegistration: true,
      allowTeacherRegistration: true,
      maintenanceMode: true,
      maintenanceMessage: "Scheduled DB upgrade",
      requireEmailVerification: false,
    });

    render(
      <MemoryRouter>
        <SignUp />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Scheduled DB upgrade")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Email")).toBeDisabled();
  });
});

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";

const mockUseAuth = vi.fn();

vi.mock("@/hooks/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
  getDefaultRouteForRole: (role?: string) => (role === "SuperAdmin" ? "/admin" : "/dashboard"),
}));

const renderWithRoutes = (allowedRoles?: string[]) =>
  render(
    <MemoryRouter initialEntries={["/protected"]}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/403" element={<div>Forbidden Page</div>} />
        <Route element={<ProtectedRoute allowedRoles={allowedRoles} />}>
          <Route path="/protected" element={<div>Protected Content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

describe("ProtectedRoute", () => {
  it("redirects unauthenticated users to /login", () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, isVerifying: false, user: null });
    renderWithRoutes(["Teacher"]);
    expect(screen.getByText("Login Page")).toBeInTheDocument();
  });

  it("redirects users without required role to /403", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      isVerifying: false,
      user: { id: "u1", role: "Student" },
    });
    renderWithRoutes(["SuperAdmin"]);
    expect(screen.getByText("Forbidden Page")).toBeInTheDocument();
  });

  it("renders protected content when role matches case-insensitively", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      isVerifying: false,
      user: { id: "u1", role: "SuperAdmin" },
    });
    renderWithRoutes(["superadmin"]);
    expect(screen.getByText("Protected Content")).toBeInTheDocument();
  });
});

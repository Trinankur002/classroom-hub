import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AdminUsers from "./AdminUsers";

const mockListUsers = vi.fn();
const mockListInstitutions = vi.fn();
const mockCreateUser = vi.fn();

vi.mock("@/services/adminService", () => ({
  default: {
    listUsers: (...args: unknown[]) => mockListUsers(...args),
    listInstitutions: (...args: unknown[]) => mockListInstitutions(...args),
    createUser: (...args: unknown[]) => mockCreateUser(...args),
  },
  extractAdminError: (err: unknown) => String(err),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/hooks/AuthContext", () => ({
  useAuth: () => ({ user: { id: "sa-1", role: "SuperAdmin" } }),
}));

describe("AdminUsers SuperAdmin typed confirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListUsers.mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 });
    mockListInstitutions.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
  });

  it("requires typing SUPER ADMIN before allowing creation of a SuperAdmin user", async () => {
    render(<AdminUsers />);

    fireEvent.click(screen.getByRole("button", { name: /New User/i }));

    await waitFor(() => {
      expect(screen.getByText("Create User Account")).toBeInTheDocument();
    });

    // Select SuperAdmin role in Radix Select trigger inside the dialog
    const dialog = await screen.findByRole("dialog");
    const roleCombobox = within(dialog).getAllByRole("combobox")[0];
    fireEvent.click(roleCombobox);
    fireEvent.click(await screen.findByRole("option", { name: "SuperAdmin" }));

    const confirmInput = await screen.findByLabelText("Confirm SuperAdmin creation");
    const submitBtn = screen.getByRole("button", { name: "Create User" });
    expect(submitBtn).toBeDisabled();

    fireEvent.change(confirmInput, { target: { value: "wrong" } });
    expect(submitBtn).toBeDisabled();

    fireEvent.change(confirmInput, { target: { value: "SUPER ADMIN" } });
    expect(submitBtn).not.toBeDisabled();
  });
});

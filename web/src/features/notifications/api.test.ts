import { describe, expect, it, vi } from "vitest";
import api from "@/services/api";
import { notificationsApi, type NotificationPreferences } from "./api";

vi.mock("@/services/api", () => ({
  default: {
    patch: vi.fn(),
  },
}));

describe("notificationsApi.updatePreferences", () => {
  it("strips non-whitelisted entity metadata fields before PATCHing", async () => {
    const patchSpy = vi.mocked(api.patch).mockResolvedValueOnce({
      data: { email: true, push: false, messages: true, assignments: true, grades: false },
    });

    const rawEntityResponse = {
      id: "pref-1",
      userId: "u-1",
      updatedAt: "2026-12-31T00:00:00Z",
      email: true,
      push: false,
      messages: true,
      assignments: true,
      grades: false,
    } as unknown as NotificationPreferences;

    await notificationsApi.updatePreferences(rawEntityResponse);

    expect(patchSpy).toHaveBeenCalledWith("/notifications/preferences", {
      email: true,
      push: false,
      messages: true,
      assignments: true,
      grades: false,
    });
  });
});

import { useIsMobile } from "@/hooks/use-mobile";
import { Outlet } from "react-router-dom";
import { BottomNav } from "./BottomNav";
import { Sidebar } from "./Sidebar";
import { useAuth } from "@/hooks/AuthContext";
import { useEffect, useState } from "react";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { InstallAppButton } from "@/components/settings/InstallAppButton";
import adminService from "@/services/adminService";
import { Megaphone } from "lucide-react";

export function AppLayout() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [announcement, setAnnouncement] = useState<string>("");

  useEffect(() => {
    adminService
      .getPublicSettings()
      .then((settings) => {
        if (settings?.platformAnnouncement?.trim()) {
          setAnnouncement(settings.platformAnnouncement.trim());
        }
      })
      .catch(() => {});
  }, []);

  if (!user) {
    return <p className="p-6 text-muted-foreground">Loading...</p>;
  }

  const userRole = (user.role || "").toString().toLowerCase();

  return (
    <div className="min-h-screen bg-background transition-colors duration-300">
      {!isMobile && (
        <Sidebar
          open={sidebarOpen}
          onOpenChange={setSidebarOpen}
          user={user}
          userRole={userRole}
        />
      )}

      <main
        className={`transition-all duration-300 ease-smooth ${!isMobile ? (sidebarOpen ? "ml-64" : "ml-16") : "pb-16"
          }`}
      >
        {announcement && (
          <div className="mx-4 mt-4 flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-sm text-foreground sm:mx-6">
            <Megaphone className="h-4 w-4 shrink-0 text-primary" />
            <span>{announcement}</span>
          </div>
        )}
        <div className="flex justify-end gap-2 p-4 pb-0">
          <InstallAppButton size="sm" />
          <NotificationBell />
        </div>
        <div className="animate-fade-in">
          <Outlet />
        </div>
      </main>

      {isMobile && <BottomNav userRole={userRole} />}
    </div>
  );
}

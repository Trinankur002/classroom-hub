import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  Building2,
  ChevronLeft,
  ChevronRight,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const ADMIN_NAV_ITEMS = [
  { name: "Overview", href: "/admin", icon: LayoutDashboard, exact: true },
  { name: "Institutions", href: "/admin/institutions", icon: Building2 },
  { name: "Users", href: "/admin/users", icon: Users },
  { name: "Administrators", href: "/admin/admins", icon: UserCog },
  { name: "Platform Settings", href: "/admin/settings", icon: Settings },
  { name: "Audit Logs", href: "/admin/audit-logs", icon: FileText },
  { name: "Auth Logs", href: "/admin/auth-logs", icon: KeyRound },
  { name: "System Health", href: "/admin/system", icon: Activity },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const isMobile = useIsMobile();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const renderNavLinks = (expanded: boolean, onItemClick?: () => void) => (
    <nav className="flex-1 space-y-1 p-2">
      {ADMIN_NAV_ITEMS.map((item) => {
        const isActive = item.exact
          ? location.pathname === item.href
          : location.pathname.startsWith(item.href);

        return (
          <NavLink
            key={item.href}
            to={item.href}
            end={item.exact}
            onClick={onItemClick}
            className={cn(
              "flex items-center rounded-lg p-3 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
              expanded ? "justify-start gap-3" : "justify-center",
            )}
          >
            <item.icon className="h-5 w-5 shrink-0" />
            {expanded && <span className="truncate">{item.name}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Desktop Sidebar */}
      {!isMobile && (
        <aside
          className={cn(
            "fixed left-0 top-0 z-40 flex h-full flex-col border-r border-border bg-card transition-all duration-300",
            sidebarOpen ? "w-64" : "w-16",
          )}
        >
          <div className={cn("border-b border-border", sidebarOpen ? "px-4 py-3" : "p-2")}>
            <div className={cn("flex items-center", sidebarOpen ? "justify-between" : "flex-col gap-2")}>
              <Link to="/admin" className="flex items-center gap-2">
                <ShieldCheck className="h-7 w-7 text-primary shrink-0" />
                {sidebarOpen && (
                  <div className="leading-tight">
                    <p className="font-bold text-foreground">ClassHub</p>
                    <p className="text-[11px] font-medium text-primary">Super Admin</p>
                  </div>
                )}
              </Link>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0"
                onClick={() => setSidebarOpen((prev) => !prev)}
                aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              >
                {sidebarOpen ? (
                  <ChevronLeft className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>

          {renderNavLinks(sidebarOpen)}

          <div className="border-t border-border p-3 space-y-2">
            {sidebarOpen ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate("/admin/account")}
                  className="flex w-full items-center gap-3 rounded-lg bg-muted p-2.5 text-left transition hover:bg-muted/80"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground overflow-hidden">
                    {user?.avatarUrl ? (
                      <img src={user.avatarUrl} alt={user.name} className="h-9 w-9 object-cover" />
                    ) : (
                      (user?.name || "A").charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{user?.name}</p>
                    <Badge variant="secondary" className="mt-0.5 text-[10px]">
                      Super Admin
                    </Badge>
                  </div>
                </button>
                <Button variant="outline" size="sm" className="w-full gap-2" onClick={logout}>
                  <LogOut className="h-4 w-4" />
                  Sign out
                </Button>
              </>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="w-full"
                onClick={logout}
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            )}
          </div>
        </aside>
      )}

      {/* Main content */}
      <div
        className={cn(
          "flex min-h-screen flex-col transition-all duration-300",
          !isMobile && (sidebarOpen ? "ml-64" : "ml-16"),
        )}
      >
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-card/90 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            {isMobile && (
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="Open admin navigation">
                    <Menu className="h-4 w-4" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-64 p-0 flex flex-col">
                  <div className="flex items-center gap-2 border-b border-border px-4 py-4">
                    <ShieldCheck className="h-6 w-6 text-primary" />
                    <div>
                      <p className="font-bold">ClassHub</p>
                      <p className="text-xs text-primary">Super Admin</p>
                    </div>
                  </div>
                  {renderNavLinks(true, () => setMobileMenuOpen(false))}
                  <div className="border-t border-border p-3 space-y-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigate("/settings");
                      }}
                    >
                      Account Settings
                    </Button>
                    <Button variant="destructive" size="sm" className="w-full gap-2" onClick={logout}>
                      <LogOut className="h-4 w-4" />
                      Sign out
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>
            )}
            <Badge variant="outline" className="hidden sm:inline-flex gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              Platform Administration
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate("/admin/account")}>
              Account
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

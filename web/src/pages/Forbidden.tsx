import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDefaultRouteForRole, useAuth } from "@/hooks/AuthContext";

export default function Forbidden() {
  const { user, isAuthenticated } = useAuth();
  const homeRoute = isAuthenticated ? getDefaultRouteForRole(user?.role) : "/login";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
      <div className="rounded-2xl border border-border bg-card p-8 max-w-md w-full space-y-4 shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold text-foreground">403 — Access Denied</h1>
        <p className="text-sm text-muted-foreground">
          You do not have permission to view this page with your current role
          {user?.role ? ` (${user.role})` : ""}.
        </p>
        <Button asChild className="w-full">
          <Link to={homeRoute}>{isAuthenticated ? "Go to my workspace" : "Go to login"}</Link>
        </Button>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Laptop, LogOut, Shield, Trash2 } from "lucide-react";
import AuthService from "@/services/authservice";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/AuthContext";
import { UserSessionItem } from "@/types/user";

interface PrivacyProps {
  onOpenChangePassword: () => void;
  passwordChangedAt?: string | Date | null;
}

export default function Privacy({ onOpenChangePassword, passwordChangedAt }: PrivacyProps) {
  const { toast } = useToast();
  const { user, logout } = useAuth();
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [deactivatePassword, setDeactivatePassword] = useState("");
  const [deactivating, setDeactivating] = useState(false);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const data = await AuthService.getSessions();
      setSessions(data);
    } catch {
      // Non-fatal if session table not migrated yet
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const handleRevokeSession = async (id: string) => {
    try {
      await AuthService.revokeSession(id);
      toast({ title: "Session revoked" });
      void loadSessions();
    } catch {
      toast({ variant: "destructive", title: "Failed to revoke session" });
    }
  };

  const handleLogoutAll = async () => {
    try {
      await AuthService.logoutAll();
      toast({ title: "Signed out of all devices" });
      logout();
    } catch {
      toast({ variant: "destructive", title: "Failed to sign out all devices" });
    }
  };

  const handleDeactivateSelf = async () => {
    if (!deactivatePassword) {
      toast({ variant: "destructive", title: "Enter your password to confirm" });
      return;
    }
    setDeactivating(true);
    try {
      await AuthService.deactivateSelf(deactivatePassword);
      toast({ title: "Account deactivated" });
      logout();
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Failed to deactivate account";
      toast({
        variant: "destructive",
        title: "Deactivation failed",
        description: Array.isArray(msg) ? msg.join(", ") : msg,
      });
    } finally {
      setDeactivating(false);
    }
  };

  const formattedLastChanged = passwordChangedAt
    ? `Last changed ${new Date(passwordChangedAt).toLocaleDateString([], {
        year: "numeric",
        month: "short",
        day: "numeric",
      })}`
    : "Password change date not recorded";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Shield className="h-5 w-5 text-primary" />
            <span>Privacy & Security</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label className="text-base font-medium">Password</Label>
            <p className="text-sm text-muted-foreground">{formattedLastChanged}</p>
            <Button variant="outline" onClick={onOpenChangePassword}>
              Change Password
            </Button>
          </div>

          <div className="border-t pt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-base font-medium">Active Sessions</Label>
                <p className="text-xs text-muted-foreground">
                  Devices signed in to your account.
                </p>
              </div>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void handleLogoutAll()}>
                <LogOut className="h-3.5 w-3.5" />
                Sign out all devices
              </Button>
            </div>

            {loadingSessions ? (
              <p className="text-xs text-muted-foreground">Loading sessions...</p>
            ) : sessions.length === 0 ? (
              <p className="text-xs text-muted-foreground">No active tracked sessions.</p>
            ) : (
              <div className="space-y-2">
                {sessions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-lg border p-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Laptop className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {s.userAgent || "Unknown browser"}{" "}
                          {s.isCurrent && <Badge variant="secondary" className="ml-1 text-[10px]">Current</Badge>}
                        </p>
                        <p className="text-muted-foreground">
                          IP: {s.ipAddress || "—"} · Last active: {new Date(s.lastUsedAt || s.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {!s.isCurrent && (
                      <Button variant="ghost" size="sm" onClick={() => void handleRevokeSession(s.id)}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {user?.role !== "SuperAdmin" && (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base text-destructive">Deactivate Account</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Enter your current password to deactivate your account and revoke all active sessions.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 max-w-md">
              <Input
                type="password"
                placeholder="Current password"
                value={deactivatePassword}
                onChange={(e) => setDeactivatePassword(e.target.value)}
              />
              <Button
                variant="destructive"
                disabled={deactivating || !deactivatePassword}
                onClick={() => void handleDeactivateSelf()}
              >
                {deactivating ? "Deactivating..." : "Deactivate"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

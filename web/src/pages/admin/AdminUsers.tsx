import { useCallback, useEffect, useState } from "react";
import { KeyRound, LogOut, Search, ShieldAlert, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import adminService, { extractAdminError } from "@/services/adminService";
import { AdminInstitution, AdminUser, AdminUserDetail } from "@/types/admin";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/AuthContext";

export default function AdminUsers() {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const [items, setItems] = useState<AdminUser[]>([]);
  const [institutions, setInstitutions] = useState<AdminInstitution[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 20;
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [roleTarget, setRoleTarget] = useState<AdminUser | null>(null);
  const [nextRole, setNextRole] = useState("Student");
  const [nextInstitutionId, setNextInstitutionId] = useState<string>("none");
  const [roleReason, setRoleReason] = useState("");

  const [statusTarget, setStatusTarget] = useState<AdminUser | null>(null);
  const [statusReason, setStatusReason] = useState("");

  const [revokeTarget, setRevokeTarget] = useState<AdminUser | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listUsers({
        search: search.trim() || undefined,
        role: roleFilter === "all" ? undefined : roleFilter,
        isActive:
          statusFilter === "all" ? "" : statusFilter === "active",
        page,
        limit,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load users",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter, search, statusFilter, toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    adminService
      .listInstitutions({ page: 1, limit: 100 })
      .then((res) => setInstitutions(res.items))
      .catch(() => {});
  }, []);

  const openDetail = async (userId: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const data = await adminService.getUser(userId);
      setDetail(data);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load user details",
        description: extractAdminError(err),
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const openRoleDialog = (user: AdminUser) => {
    setRoleTarget(user);
    setNextRole(user.role === "SystemUser" ? "SuperAdmin" : String(user.role));
    setNextInstitutionId(user.institutionId || "none");
    setRoleReason("");
  };

  const handleSaveRole = async () => {
    if (!roleTarget) return;
    try {
      await adminService.updateUserRole(roleTarget.id, {
        role: nextRole,
        institutionId:
          nextRole === "SuperAdmin"
            ? null
            : nextInstitutionId === "none"
              ? null
              : nextInstitutionId,
        reason: roleReason.trim() || undefined,
      });
      toast({ title: "User role updated", description: "Active sessions were revoked." });
      setRoleTarget(null);
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Role update failed", description: extractAdminError(err) });
    }
  };

  const handleToggleStatus = async () => {
    if (!statusTarget) return;
    try {
      await adminService.updateUserStatus(statusTarget.id, {
        isActive: !statusTarget.isActive,
        reason: statusReason.trim() || undefined,
      });
      toast({
        title: statusTarget.isActive ? "Account deactivated" : "Account activated",
      });
      setStatusTarget(null);
      setStatusReason("");
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Status update failed", description: extractAdminError(err) });
    }
  };

  const handleRevokeSessions = async () => {
    if (!revokeTarget) return;
    try {
      await adminService.revokeUserSessions(revokeTarget.id);
      toast({ title: "Sessions revoked", description: `${revokeTarget.email} must sign in again.` });
      setRevokeTarget(null);
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to revoke sessions", description: extractAdminError(err) });
    }
  };

  const handleTriggerReset = async (user: AdminUser) => {
    try {
      await adminService.triggerPasswordReset(user.id);
      toast({ title: "Password reset triggered", description: `OTP email queued for ${user.email}` });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to trigger reset", description: extractAdminError(err) });
    }
  };

  const totalPages = Math.max(Math.ceil(total / limit), 1);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Users</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Search, inspect, and manage accounts across all institutions.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            className="pl-9"
          />
        </div>
        <Select
          value={roleFilter}
          onValueChange={(value) => {
            setPage(1);
            setRoleFilter(value);
          }}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roles</SelectItem>
            <SelectItem value="SuperAdmin">SuperAdmin</SelectItem>
            <SelectItem value="InstitutionAdmin">InstitutionAdmin</SelectItem>
            <SelectItem value="SystemUser">SystemUser (Legacy)</SelectItem>
            <SelectItem value="Teacher">Teacher</SelectItem>
            <SelectItem value="Student">Student</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={statusFilter}
          onValueChange={(value) => {
            setPage(1);
            setStatusFilter(value);
          }}
        >
          <SelectTrigger className="w-36">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="rounded-2xl overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-6">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <Users className="h-10 w-10 text-muted-foreground" />
              <h3 className="mt-3 text-lg font-semibold">No users found</h3>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Institution</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => void openDetail(u.id)}
                          className="text-left hover:underline"
                        >
                          <div className="font-medium text-foreground">{u.name}</div>
                          <div className="text-xs text-muted-foreground">{u.email}</div>
                        </button>
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.role === "SuperAdmin" ? "default" : "outline"}>
                          {u.role}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {u.institution?.name || "Standalone"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.isActive ? "secondary" : "destructive"}>
                          {u.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Button variant="outline" size="sm" onClick={() => openRoleDialog(u)}>
                            Role
                          </Button>
                          <Button
                            variant={u.isActive ? "destructive" : "default"}
                            size="sm"
                            disabled={u.id === currentUser?.id && u.isActive}
                            onClick={() => setStatusTarget(u)}
                          >
                            {u.isActive ? "Deactivate" : "Activate"}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Page {page} of {totalPages} ({total} total)</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}

      {/* User Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>User Profile & Oversight</DialogTitle>
          </DialogHeader>
          {detailLoading || !detail ? (
            <div className="space-y-3 py-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-border p-4">
                <p className="text-lg font-semibold">{detail.user.name}</p>
                <p className="text-sm text-muted-foreground">{detail.user.email}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge>{detail.user.role}</Badge>
                  <Badge variant={detail.user.isActive ? "secondary" : "destructive"}>
                    {detail.user.isActive ? "Active" : "Inactive"}
                  </Badge>
                  <Badge variant="outline">
                    {detail.user.institution?.name || "Standalone"}
                  </Badge>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  Last login: {detail.user.lastLoginAt ? new Date(detail.user.lastLoginAt).toLocaleString() : "Never recorded"}
                  {" · "}
                  Joined: {new Date(detail.user.createdAt).toLocaleDateString()}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border p-2.5 text-center">
                  <p className="text-xs text-muted-foreground">Owned Classes</p>
                  <p className="text-lg font-semibold">{detail.stats.classroomsOwned}</p>
                </div>
                <div className="rounded-lg border p-2.5 text-center">
                  <p className="text-xs text-muted-foreground">Enrolled</p>
                  <p className="text-lg font-semibold">{detail.stats.classroomsEnrolled}</p>
                </div>
                <div className="rounded-lg border p-2.5 text-center">
                  <p className="text-xs text-muted-foreground">Submissions</p>
                  <p className="text-lg font-semibold">{detail.stats.submissions}</p>
                </div>
                <div className="rounded-lg border p-2.5 text-center">
                  <p className="text-xs text-muted-foreground">Doubts</p>
                  <p className="text-lg font-semibold">{detail.stats.doubts}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setRevokeTarget(detail.user)}>
                  <LogOut className="h-3.5 w-3.5" /> Force Sign-Out
                </Button>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void handleTriggerReset(detail.user)}>
                  <KeyRound className="h-3.5 w-3.5" /> Send Reset OTP
                </Button>
              </div>

              <div>
                <h4 className="mb-2 text-sm font-semibold">Recent Account Audit History</h4>
                {detail.recentAuditLogs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No audit events for this user.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.recentAuditLogs.slice(0, 6).map((log) => (
                      <div key={log.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                        <span className="font-mono">{log.action}</span>
                        <span className="text-muted-foreground">{new Date(log.createdAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Change Role Dialog */}
      <Dialog open={!!roleTarget} onOpenChange={(open) => !open && setRoleTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update User Role</DialogTitle>
            <DialogDescription>
              Changing role or institution revokes active sessions for {roleTarget?.email}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={nextRole} onValueChange={setNextRole}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Student">Student</SelectItem>
                  <SelectItem value="Teacher">Teacher</SelectItem>
                  <SelectItem value="InstitutionAdmin">InstitutionAdmin</SelectItem>
                  <SelectItem value="SuperAdmin">SuperAdmin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {nextRole !== "SuperAdmin" && (
              <div className="space-y-2">
                <Label>Institution {nextRole === "InstitutionAdmin" ? "*" : "(optional)"}</Label>
                <Select value={nextInstitutionId} onValueChange={setNextInstitutionId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Standalone (None)</SelectItem>
                    {institutions.map((inst) => (
                      <SelectItem key={inst.id} value={inst.id}>
                        {inst.name} ({inst.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label>Reason (optional)</Label>
              <Input
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                placeholder="Reason recorded in audit log"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleTarget(null)}>Cancel</Button>
            <Button onClick={() => void handleSaveRole()}>Save Role</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Activate / Deactivate Confirmation */}
      <AlertDialog open={!!statusTarget} onOpenChange={(open) => !open && setStatusTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-destructive" />
              {statusTarget?.isActive ? "Deactivate account?" : "Activate account?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {statusTarget?.isActive
                ? `${statusTarget?.email} will be signed out immediately and blocked from accessing the platform.`
                : `${statusTarget?.email} will regain access to the platform.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Label>Reason (optional)</Label>
            <Input value={statusReason} onChange={(e) => setStatusReason(e.target.value)} />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleToggleStatus()}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Revoke Sessions Confirmation */}
      <AlertDialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Force Sign-Out?</AlertDialogTitle>
            <AlertDialogDescription>
              All active HTTP and WebSocket tokens for {revokeTarget?.email} will be invalidated immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleRevokeSessions()}>Revoke Sessions</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

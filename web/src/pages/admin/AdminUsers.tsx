import { useCallback, useEffect, useState } from "react";
import { Archive, Edit2, KeyRound, LogOut, Plus, RotateCcw, Search, ShieldAlert, Users } from "lucide-react";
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
import { AdminInstitution, AdminUser, AdminUserDetail, AuditLogItem } from "@/types/admin";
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
  const [institutionFilter, setInstitutionFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailAuditLogs, setDetailAuditLogs] = useState<AuditLogItem[]>([]);
  const [detailAuditTotal, setDetailAuditTotal] = useState(0);
  const [detailAuditPage, setDetailAuditPage] = useState(1);
  const [detailAuditLoading, setDetailAuditLoading] = useState(false);
  const detailAuditLimit = 10;

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "Student",
    institutionId: "none",
  });
  const [createSuperAdminConfirm, setCreateSuperAdminConfirm] = useState("");

  const [editTarget, setEditTarget] = useState<AdminUser | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    email: "",
    institutionId: "none",
    reason: "",
  });

  const [roleTarget, setRoleTarget] = useState<AdminUser | null>(null);
  const [nextRole, setNextRole] = useState("");
  const [nextInstitutionId, setNextInstitutionId] = useState<string>("none");
  const [roleReason, setRoleReason] = useState("");
  const [roleSuperAdminConfirm, setRoleSuperAdminConfirm] = useState("");

  const [statusTarget, setStatusTarget] = useState<AdminUser | null>(null);
  const [statusReason, setStatusReason] = useState("");

  const [suspendTarget, setSuspendTarget] = useState<AdminUser | null>(null);
  const [suspendReason, setSuspendReason] = useState("");

  const [archiveTarget, setArchiveTarget] = useState<AdminUser | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<AdminUser | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listUsers({
        search: search.trim() || undefined,
        role: roleFilter === "all" ? undefined : roleFilter,
        isActive:
          statusFilter === "active"
            ? true
            : statusFilter === "inactive"
              ? false
              : "",
        includeArchived: statusFilter === "archived",
        status: statusFilter === "archived" ? "archived" : statusFilter === "suspended" ? "suspended" : undefined,
        institutionId: institutionFilter === "all" ? undefined : institutionFilter,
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
  }, [institutionFilter, page, roleFilter, search, statusFilter, toast]);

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

  const loadUserAuditLogs = useCallback(async (userId: string, targetPage: number) => {
    setDetailAuditLoading(true);
    try {
      const logPage = await adminService.getUserAuditLogs(userId, {
        page: targetPage,
        limit: detailAuditLimit,
      });
      setDetailAuditLogs(logPage.items);
      setDetailAuditTotal(logPage.total);
      setDetailAuditPage(targetPage);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load user audit logs",
        description: extractAdminError(err),
      });
    } finally {
      setDetailAuditLoading(false);
    }
  }, [toast]);

  const openDetail = async (userId: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    setDetailAuditLogs([]);
    setDetailAuditTotal(0);
    setDetailAuditPage(1);
    try {
      const data = await adminService.getUser(userId);
      setDetail(data);
      void loadUserAuditLogs(userId, 1);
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

  const openEditDialog = (user: AdminUser) => {
    setEditTarget(user);
    setEditForm({
      name: user.name,
      email: user.email,
      institutionId: user.institutionId || "none",
      reason: "",
    });
  };

  const openRoleDialog = (user: AdminUser) => {
    setRoleTarget(user);
    // Security safeguard: never auto-default legacy SystemUser to SuperAdmin
    setNextRole(user.role === "SystemUser" ? "" : String(user.role));
    setNextInstitutionId(user.institutionId || "none");
    setRoleReason("");
    setRoleSuperAdminConfirm("");
  };

  const isCreateSuperAdminConfirmed =
    createForm.role !== "SuperAdmin" ||
    createSuperAdminConfirm.trim() === "SUPER ADMIN";

  const needsRoleSuperAdminConfirm =
    !!roleTarget &&
    nextRole === "SuperAdmin" &&
    roleTarget.role !== "SuperAdmin";

  const isRoleSuperAdminConfirmed =
    !needsRoleSuperAdminConfirm ||
    roleSuperAdminConfirm.trim() === "SUPER ADMIN";

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCreateSuperAdminConfirmed) {
      toast({
        variant: "destructive",
        title: "Confirmation required",
        description: 'Type "SUPER ADMIN" to create a SuperAdmin account.',
      });
      return;
    }
    try {
      await adminService.createUser({
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        password: createForm.password,
        role: createForm.role,
        institutionId:
          createForm.role === "SuperAdmin"
            ? null
            : createForm.institutionId === "none"
              ? null
              : createForm.institutionId,
      });
      toast({ title: "User created", description: createForm.email });
      setCreateOpen(false);
      setCreateForm({ name: "", email: "", password: "", role: "Student", institutionId: "none" });
      setCreateSuperAdminConfirm("");
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Create failed", description: extractAdminError(err) });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await adminService.updateUser(editTarget.id, {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        institutionId:
          editTarget.role === "SuperAdmin"
            ? null
            : editForm.institutionId === "none"
              ? null
              : editForm.institutionId,
        reason: editForm.reason.trim() || undefined,
      });
      toast({ title: "User updated" });
      setEditTarget(null);
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Update failed", description: extractAdminError(err) });
    }
  };

  const handleSaveRole = async () => {
    if (!roleTarget || !nextRole) {
      toast({ variant: "destructive", title: "Please select a role" });
      return;
    }
    if (!isRoleSuperAdminConfirmed) {
      toast({
        variant: "destructive",
        title: "Confirmation required",
        description: 'Type "SUPER ADMIN" to grant SuperAdmin privileges.',
      });
      return;
    }
    try {
      if (roleTarget.role === "SystemUser") {
        await adminService.migrateSystemUser(roleTarget.id, {
          targetRole: nextRole,
          institutionId:
            nextRole === "SuperAdmin"
              ? null
              : nextInstitutionId === "none"
                ? null
                : nextInstitutionId,
          reason: roleReason.trim() || undefined,
        });
      } else {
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
      }
      toast({ title: "User role updated", description: "Active sessions were revoked." });
      setRoleTarget(null);
      setRoleSuperAdminConfirm("");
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

  const handleSuspend = async () => {
    if (!suspendTarget) return;
    try {
      await adminService.suspendUser(suspendTarget.id, suspendReason.trim() || undefined);
      toast({ title: "Account suspended", description: `${suspendTarget.email} was signed out.` });
      setSuspendTarget(null);
      setSuspendReason("");
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Suspend failed", description: extractAdminError(err) });
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    try {
      await adminService.archiveUser(archiveTarget.id);
      toast({ title: "Account archived", description: `${archiveTarget.email} can no longer sign in.` });
      setArchiveTarget(null);
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Archive failed", description: extractAdminError(err) });
    }
  };

  const handleRestore = async (user: AdminUser) => {
    try {
      await adminService.restoreUser(user.id);
      toast({ title: "Account restored", description: `${user.email} is active again.` });
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Restore failed", description: extractAdminError(err) });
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
      const res = (await adminService.triggerPasswordReset(user.id)) as {
        message: string;
        deliveryStatus?: string;
      };
      if (res.deliveryStatus && res.deliveryStatus !== "sent") {
        toast({
          variant: "destructive",
          title: "Password reset not delivered",
          description: `Status: ${res.deliveryStatus}`,
        });
        return;
      }
      toast({ title: "Password reset sent", description: `OTP email sent to ${user.email}` });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to trigger reset", description: extractAdminError(err) });
    }
  };

  const totalPages = Math.max(Math.ceil(total / limit), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Users</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create, search, inspect, and manage accounts across all institutions.
          </p>
        </div>
        <Button className="gap-2" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New User
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 min-w-[220px] max-w-md">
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
          value={institutionFilter}
          onValueChange={(value) => {
            setPage(1);
            setInstitutionFilter(value);
          }}
        >
          <SelectTrigger className="w-52">
            <SelectValue placeholder="All institutions" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All institutions</SelectItem>
            {institutions.map((inst) => (
              <SelectItem key={inst.id} value={inst.id}>
                {inst.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={statusFilter}
          onValueChange={(value) => {
            setPage(1);
            setStatusFilter(value);
          }}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All active/inactive</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
            <SelectItem value="suspended">Suspended</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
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
                        <Badge variant={u.role === "SuperAdmin" ? "default" : u.role === "SystemUser" ? "destructive" : "outline"}>
                          {u.role}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {u.institution?.name || "Standalone"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.isActive && !u.deletedAt ? "secondary" : "destructive"} className="capitalize">
                          {u.deletedAt ? "archived" : u.status || (u.isActive ? "active" : "inactive")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {u.deletedAt ? (
                            <Button variant="outline" size="sm" className="gap-1" onClick={() => void handleRestore(u)}>
                              <RotateCcw className="h-3.5 w-3.5" /> Restore
                            </Button>
                          ) : (
                            <>
                              <Button variant="outline" size="sm" onClick={() => openEditDialog(u)}>
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="outline" size="sm" onClick={() => openRoleDialog(u)}>
                                {u.role === "SystemUser" ? "Migrate" : "Role"}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={u.id === currentUser?.id}
                                onClick={() => setSuspendTarget(u)}
                              >
                                Suspend
                              </Button>
                              <Button
                                variant={u.isActive ? "destructive" : "default"}
                                size="sm"
                                disabled={u.id === currentUser?.id && u.isActive}
                                onClick={() => setStatusTarget(u)}
                              >
                                {u.isActive ? "Deactivate" : "Activate"}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={u.id === currentUser?.id}
                                className="text-destructive hover:text-destructive"
                                onClick={() => setArchiveTarget(u)}
                                aria-label="Archive user"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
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

      {/* Create User Dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setCreateSuperAdminConfirm("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create User Account</DialogTitle>
            <DialogDescription>Provision a new account directly from the Super Admin console.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateUser} className="space-y-4">
            <div className="space-y-2">
              <Label>Full Name *</Label>
              <Input value={createForm.name} onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <Label>Email *</Label>
              <Input type="email" value={createForm.email} onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <Label>Initial Password (min 8 chars) *</Label>
              <Input type="password" minLength={8} value={createForm.password} onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select
                value={createForm.role}
                onValueChange={(v) => {
                  setCreateForm((f) => ({ ...f, role: v }));
                  if (v !== "SuperAdmin") setCreateSuperAdminConfirm("");
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Student">Student</SelectItem>
                  <SelectItem value="Teacher">Teacher</SelectItem>
                  <SelectItem value="InstitutionAdmin">InstitutionAdmin</SelectItem>
                  <SelectItem value="SuperAdmin">SuperAdmin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {createForm.role === "SuperAdmin" && (
              <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-xs font-medium text-destructive">
                  Warning: SuperAdmin grants unrestricted platform-wide access. Type{" "}
                  <span className="font-mono font-semibold">SUPER ADMIN</span> to confirm.
                </p>
                <Input
                  aria-label="Confirm SuperAdmin creation"
                  placeholder="SUPER ADMIN"
                  value={createSuperAdminConfirm}
                  onChange={(e) => setCreateSuperAdminConfirm(e.target.value)}
                />
              </div>
            )}
            {createForm.role !== "SuperAdmin" && (
              <div className="space-y-2">
                <Label>Institution {createForm.role === "InstitutionAdmin" ? "*" : "(optional)"}</Label>
                <Select value={createForm.institutionId} onValueChange={(v) => setCreateForm((f) => ({ ...f, institutionId: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Standalone (None)</SelectItem>
                    {institutions.map((inst) => (
                      <SelectItem key={inst.id} value={inst.id}>{inst.name} ({inst.code})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!isCreateSuperAdminConfirmed}>Create User</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={!!editTarget} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User Details</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} required />
            </div>
            {editTarget?.role !== "SuperAdmin" && (
              <div className="space-y-2">
                <Label>Institution</Label>
                <Select value={editForm.institutionId} onValueChange={(v) => setEditForm((f) => ({ ...f, institutionId: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Standalone (None)</SelectItem>
                    {institutions.map((inst) => (
                      <SelectItem key={inst.id} value={inst.id}>{inst.name} ({inst.code})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label>Reason (optional)</Label>
              <Input value={editForm.reason} onChange={(e) => setEditForm((f) => ({ ...f, reason: e.target.value }))} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
              <Button type="submit">Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
                  <Badge variant={detail.user.isActive ? "secondary" : "destructive"} className="capitalize">
                    {detail.user.status || (detail.user.isActive ? "active" : "inactive")}
                  </Badge>
                  <Badge variant="outline">
                    {detail.user.institution?.name || "Standalone"}
                  </Badge>
                  <Badge variant={detail.user.emailVerifiedAt ? "secondary" : "outline"}>
                    {detail.user.emailVerifiedAt ? "Email Verified" : "Unverified"}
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
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Account Audit History</h4>
                  <span className="text-xs text-muted-foreground">{detailAuditTotal} total</span>
                </div>
                {detailAuditLoading ? (
                  <div className="space-y-1.5">
                    {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
                  </div>
                ) : detailAuditLogs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No audit events for this user.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detailAuditLogs.map((log) => (
                      <div key={log.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                        <span className="font-mono">{log.action}</span>
                        <span className="text-muted-foreground">{new Date(log.createdAt).toLocaleString()}</span>
                      </div>
                    ))}
                    {Math.ceil(detailAuditTotal / detailAuditLimit) > 1 && (
                      <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
                        <span>
                          Page {detailAuditPage} of {Math.max(Math.ceil(detailAuditTotal / detailAuditLimit), 1)}
                        </span>
                        <div className="flex gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={detailAuditPage <= 1 || detailAuditLoading}
                            onClick={() => void loadUserAuditLogs(detail.user.id, detailAuditPage - 1)}
                          >
                            Previous
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={
                              detailAuditPage >= Math.ceil(detailAuditTotal / detailAuditLimit) ||
                              detailAuditLoading
                            }
                            onClick={() => void loadUserAuditLogs(detail.user.id, detailAuditPage + 1)}
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Change Role / Migrate Legacy SystemUser Dialog */}
      <Dialog
        open={!!roleTarget}
        onOpenChange={(open) => {
          if (!open) {
            setRoleTarget(null);
            setRoleSuperAdminConfirm("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {roleTarget?.role === "SystemUser" ? "Migrate Legacy SystemUser" : "Update User Role"}
            </DialogTitle>
            <DialogDescription>
              Changing role or institution revokes active sessions for {roleTarget?.email}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Role *</Label>
              <Select
                value={nextRole}
                onValueChange={(v) => {
                  setNextRole(v);
                  if (v !== "SuperAdmin") setRoleSuperAdminConfirm("");
                }}
              >
                <SelectTrigger><SelectValue placeholder="Explicitly choose target role..." /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Student">Student</SelectItem>
                  <SelectItem value="Teacher">Teacher</SelectItem>
                  <SelectItem value="InstitutionAdmin">InstitutionAdmin</SelectItem>
                  <SelectItem value="SuperAdmin">SuperAdmin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {needsRoleSuperAdminConfirm && (
              <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-xs font-medium text-destructive">
                  Warning: Granting SuperAdmin gives full unrestricted access to all institutions and users.
                  Type <span className="font-mono font-semibold">SUPER ADMIN</span> to confirm.
                </p>
                <Input
                  aria-label="Confirm SuperAdmin role assignment"
                  placeholder="SUPER ADMIN"
                  value={roleSuperAdminConfirm}
                  onChange={(e) => setRoleSuperAdminConfirm(e.target.value)}
                />
              </div>
            )}
            {nextRole && nextRole !== "SuperAdmin" && (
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
            <Button disabled={!nextRole || !isRoleSuperAdminConfirmed} onClick={() => void handleSaveRole()}>Save Role</Button>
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

      {/* Suspend Confirmation */}
      <AlertDialog open={!!suspendTarget} onOpenChange={(open) => !open && setSuspendTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspend account?</AlertDialogTitle>
            <AlertDialogDescription>
              {suspendTarget?.email} will be immediately suspended and signed out of all devices.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Label>Suspension reason</Label>
            <Input value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} placeholder="Policy violation, security review, etc." />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleSuspend()}>Suspend</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Archive Confirmation */}
      <AlertDialog open={!!archiveTarget} onOpenChange={(open) => !open && setArchiveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive account?</AlertDialogTitle>
            <AlertDialogDescription>
              {archiveTarget?.email} will be soft-deleted, signed out immediately, and hidden from active listings. You can restore it later from the Archived filter.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleArchive()}>Archive</AlertDialogAction>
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

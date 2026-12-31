import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Plus, Search, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { AdminClassroomItem, AdminInstitutionDetail, AdminUser, InstitutionStatus } from "@/types/admin";
import { InstitutionStatusBadge } from "./AdminInstitutions";
import { useToast } from "@/hooks/use-toast";

export default function AdminInstitutionDetails() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [institution, setInstitution] = useState<AdminInstitutionDetail | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersPage, setUsersPage] = useState(1);
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("all");
  const [classrooms, setClassrooms] = useState<AdminClassroomItem[]>([]);
  const [classroomsTotal, setClassroomsTotal] = useState(0);
  const [classroomsPage, setClassroomsPage] = useState(1);
  const [classroomSearch, setClassroomSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const pageLimit = 20;

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    contactEmail: "",
    description: "",
    maxUsers: "",
    maxClassrooms: "",
  });

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({ email: "", name: "", password: "" });

  const [statusTarget, setStatusTarget] = useState<InstitutionStatus | null>(null);
  const [statusReason, setStatusReason] = useState("");
  const [removeAdminTarget, setRemoveAdminTarget] = useState<AdminUser | null>(null);
  const [removeTargetRole, setRemoveTargetRole] = useState<"Teacher" | "Student">("Teacher");

  const [settingsText, setSettingsText] = useState("{}");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const detail = await adminService.getInstitution(id);
      setInstitution(detail);
      setEditForm({
        name: detail.name,
        contactEmail: detail.contactEmail || "",
        description: detail.description || "",
        maxUsers: detail.maxUsers ? String(detail.maxUsers) : "",
        maxClassrooms: detail.maxClassrooms ? String(detail.maxClassrooms) : "",
      });
      setSettingsText(JSON.stringify(detail.settings || {}, null, 2));
      setSettingsError(null);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load institution",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  const loadUsers = useCallback(async () => {
    if (!id) return;
    try {
      const userPage = await adminService.listInstitutionUsers(id, {
        search: userSearch.trim() || undefined,
        role: userRoleFilter === "all" ? undefined : userRoleFilter,
        page: usersPage,
        limit: pageLimit,
      });
      setUsers(userPage.items);
      setUsersTotal(userPage.total);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load institution users",
        description: extractAdminError(err),
      });
    }
  }, [id, toast, userRoleFilter, userSearch, usersPage]);

  const loadClassrooms = useCallback(async () => {
    if (!id) return;
    try {
      const classPage = await adminService.listInstitutionClassrooms(id, {
        search: classroomSearch.trim() || undefined,
        page: classroomsPage,
        limit: pageLimit,
      });
      setClassrooms(classPage.items);
      setClassroomsTotal(classPage.total);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load institution classrooms",
        description: extractAdminError(err),
      });
    }
  }, [classroomSearch, classroomsPage, id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadClassrooms();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadClassrooms]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await adminService.updateInstitution(id, {
        name: editForm.name.trim(),
        contactEmail: editForm.contactEmail.trim() || undefined,
        description: editForm.description.trim() || undefined,
        maxUsers: editForm.maxUsers.trim() ? Number(editForm.maxUsers) : null,
        maxClassrooms: editForm.maxClassrooms.trim() ? Number(editForm.maxClassrooms) : null,
      });
      toast({ title: "Institution updated" });
      setEditOpen(false);
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Update failed", description: extractAdminError(err) });
    }
  };

  const handleStatusConfirm = async () => {
    if (!id || !statusTarget) return;
    try {
      await adminService.updateInstitutionStatus(id, {
        status: statusTarget,
        reason: statusReason.trim() || undefined,
        revokeSessions: statusTarget === "suspended" || statusTarget === "inactive",
      });
      toast({ title: `Institution status updated to ${statusTarget}` });
      setStatusTarget(null);
      setStatusReason("");
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Status update failed", description: extractAdminError(err) });
    }
  };

  const handleAssignAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !assignForm.email.trim()) return;
    try {
      await adminService.assignInstitutionAdmin(id, {
        email: assignForm.email.trim(),
        name: assignForm.name.trim() || undefined,
        password: assignForm.password || undefined,
      });
      toast({ title: "Institution admin assigned" });
      setAssignOpen(false);
      setAssignForm({ email: "", name: "", password: "" });
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to assign admin", description: extractAdminError(err) });
    }
  };

  const handleRemoveAdmin = async () => {
    if (!id || !removeAdminTarget) return;
    try {
      await adminService.removeInstitutionAdmin(id, removeAdminTarget.id, removeTargetRole);
      toast({
        title: "Institution admin removed",
        description: `${removeAdminTarget.email} reassigned to ${removeTargetRole}.`,
      });
      setRemoveAdminTarget(null);
      setRemoveTargetRole("Teacher");
      void load();
      void loadUsers();
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to remove admin", description: extractAdminError(err) });
    }
  };

  const handleSaveSettings = async () => {
    if (!id) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(settingsText);
    } catch {
      setSettingsError("Settings must be valid JSON.");
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      setSettingsError("Settings must be a JSON object.");
      return;
    }
    setSettingsError(null);
    setSettingsSaving(true);
    try {
      await adminService.updateInstitutionSettings(id, parsed as Record<string, unknown>);
      toast({ title: "Institution settings saved" });
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to save settings", description: extractAdminError(err) });
    } finally {
      setSettingsSaving(false);
    }
  };

  if (loading && !institution) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  if (!institution) {
    return (
      <div className="space-y-4">
        <Link to="/admin/institutions" className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Institutions
        </Link>
        <Card className="p-8 text-center text-muted-foreground">Institution not found.</Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <Link to="/admin/institutions" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Institutions
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold text-foreground">{institution.name}</h1>
            <InstitutionStatusBadge status={institution.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            Code: <span className="font-mono">{institution.code}</span> · Slug:{" "}
            <span className="font-mono">{institution.slug}</span>
            {institution.contactEmail ? ` · ${institution.contactEmail}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditOpen(true)}>
            Edit Details
          </Button>
          {institution.status !== "active" && (
            <Button onClick={() => setStatusTarget("active")}>Activate</Button>
          )}
          {institution.status === "active" && (
            <Button variant="outline" onClick={() => setStatusTarget("inactive")}>
              Set Inactive
            </Button>
          )}
          {institution.status !== "suspended" && (
            <Button variant="destructive" onClick={() => setStatusTarget("suspended")}>
              Suspend
            </Button>
          )}
          <Button
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={async () => {
              if (!id) return;
              try {
                const res = await adminService.archiveOrDeleteInstitution(id);
                toast({
                  title: res.mode === "deleted" ? "Institution deleted" : "Institution archived",
                });
                void load();
              } catch (err) {
                toast({
                  variant: "destructive",
                  title: "Action failed",
                  description: extractAdminError(err),
                });
              }
            }}
          >
            Archive / Delete
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="rounded-2xl">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Total Users</p>
            <p className="mt-1 text-2xl font-bold">{institution.counts.users}</p>
            <p className="text-xs text-muted-foreground">Cap: {institution.maxUsers ?? "Unlimited"}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Teachers</p>
            <p className="mt-1 text-2xl font-bold">{institution.counts.teachers}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Students</p>
            <p className="mt-1 text-2xl font-bold">{institution.counts.students}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Classrooms</p>
            <p className="mt-1 text-2xl font-bold">{institution.counts.classrooms}</p>
            <p className="text-xs text-muted-foreground">Cap: {institution.maxClassrooms ?? "Unlimited"}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="admins" className="space-y-4">
        <TabsList>
          <TabsTrigger value="admins">Administrators ({institution.admins.length})</TabsTrigger>
          <TabsTrigger value="users">Users ({usersTotal})</TabsTrigger>
          <TabsTrigger value="classrooms">Classrooms ({classroomsTotal})</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="admins">
          <Card className="rounded-2xl">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Institution Administrators</CardTitle>
                <CardDescription>Scoped admins managing this institution only.</CardDescription>
              </div>
              <Button size="sm" className="gap-1.5" onClick={() => setAssignOpen(true)}>
                <Plus className="h-4 w-4" /> Assign Admin
              </Button>
            </CardHeader>
            <CardContent>
              {institution.admins.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No institution administrators assigned yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {institution.admins.map((admin) => (
                    <div
                      key={admin.id}
                      className="flex items-center justify-between rounded-xl border border-border p-3"
                    >
                      <div>
                        <p className="font-medium">{admin.name}</p>
                        <p className="text-xs text-muted-foreground">{admin.email}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setRemoveAdminTarget(admin)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="users" className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search members..."
                value={userSearch}
                onChange={(e) => {
                  setUsersPage(1);
                  setUserSearch(e.target.value);
                }}
                className="pl-9"
              />
            </div>
            <Select
              value={userRoleFilter}
              onValueChange={(value) => {
                setUsersPage(1);
                setUserRoleFilter(value);
              }}
            >
              <SelectTrigger className="w-44">
                <SelectValue placeholder="All roles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                <SelectItem value="InstitutionAdmin">InstitutionAdmin</SelectItem>
                <SelectItem value="Teacher">Teacher</SelectItem>
                <SelectItem value="Student">Student</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Card className="rounded-2xl overflow-hidden">
            <CardContent className="p-0">
              {users.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">No users match this filter.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium">{u.name}</TableCell>
                        <TableCell className="text-muted-foreground">{u.email}</TableCell>
                        <TableCell><Badge variant="outline">{u.role}</Badge></TableCell>
                        <TableCell>
                          <Badge variant={u.isActive ? "secondary" : "destructive"}>
                            {u.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
          {Math.ceil(usersTotal / pageLimit) > 1 && (
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                Page {usersPage} of {Math.max(Math.ceil(usersTotal / pageLimit), 1)} ({usersTotal} total)
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={usersPage <= 1} onClick={() => setUsersPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={usersPage >= Math.ceil(usersTotal / pageLimit)}
                  onClick={() => setUsersPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="classrooms" className="space-y-3">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search classrooms..."
              value={classroomSearch}
              onChange={(e) => {
                setClassroomsPage(1);
                setClassroomSearch(e.target.value);
              }}
              className="pl-9"
            />
          </div>
          <Card className="rounded-2xl overflow-hidden">
            <CardContent className="p-0">
              {classrooms.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">No classrooms match this filter.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Teacher</TableHead>
                      <TableHead>Join Code</TableHead>
                      <TableHead className="text-right">Students</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {classrooms.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.name}</TableCell>
                        <TableCell className="text-muted-foreground">{c.teacher?.name || "—"}</TableCell>
                        <TableCell className="font-mono text-xs">{c.joinCode}</TableCell>
                        <TableCell className="text-right">{c.studentCount}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
          {Math.ceil(classroomsTotal / pageLimit) > 1 && (
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                Page {classroomsPage} of {Math.max(Math.ceil(classroomsTotal / pageLimit), 1)} ({classroomsTotal} total)
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={classroomsPage <= 1} onClick={() => setClassroomsPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={classroomsPage >= Math.ceil(classroomsTotal / pageLimit)}
                  onClick={() => setClassroomsPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="settings">
          <Card className="rounded-2xl">
            <CardHeader>
              <CardTitle>Institution Settings (JSON)</CardTitle>
              <CardDescription>Configure institution-scoped metadata and policy flags.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                rows={10}
                className="font-mono text-xs"
                value={settingsText}
                onChange={(e) => {
                  setSettingsText(e.target.value);
                  if (settingsError) setSettingsError(null);
                }}
              />
              {settingsError && <p className="text-xs text-destructive">{settingsError}</p>}
              <div className="flex justify-end">
                <Button disabled={settingsSaving} onClick={() => void handleSaveSettings()}>
                  {settingsSaving ? "Saving..." : "Save Settings"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Institution</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Contact Email</Label>
              <Input
                type="email"
                value={editForm.contactEmail}
                onChange={(e) => setEditForm((f) => ({ ...f, contactEmail: e.target.value }))}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Max Users</Label>
                <Input
                  type="number"
                  min={1}
                  value={editForm.maxUsers}
                  onChange={(e) => setEditForm((f) => ({ ...f, maxUsers: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Max Classrooms</Label>
                <Input
                  type="number"
                  min={1}
                  value={editForm.maxClassrooms}
                  onChange={(e) => setEditForm((f) => ({ ...f, maxClassrooms: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                rows={3}
                value={editForm.description}
                onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
              <Button type="submit">Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Admin Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Institution Admin</DialogTitle>
            <DialogDescription>
              Enter an existing user's email to promote them, or provide name & password to create a new account.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAssignAdmin} className="space-y-4">
            <div className="space-y-2">
              <Label>Email *</Label>
              <Input
                type="email"
                value={assignForm.email}
                onChange={(e) => setAssignForm((f) => ({ ...f, email: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Name (for new account)</Label>
              <Input
                value={assignForm.name}
                onChange={(e) => setAssignForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Password (min 8 chars, for new account)</Label>
              <Input
                type="password"
                value={assignForm.password}
                onChange={(e) => setAssignForm((f) => ({ ...f, password: e.target.value }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
              <Button type="submit">Assign</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Status Confirmation */}
      <AlertDialog open={!!statusTarget} onOpenChange={(open) => !open && setStatusTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change institution status to "{statusTarget}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {statusTarget === "suspended"
                ? "Suspending this institution blocks access and revokes active sessions for all non-SuperAdmin members."
                : "This action will be recorded in the platform audit log."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="status-reason">Reason (optional)</Label>
            <Input
              id="status-reason"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="Reason for audit log"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleStatusConfirm}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Remove Admin Confirmation */}
      <AlertDialog
        open={!!removeAdminTarget}
        onOpenChange={(open) => {
          if (!open) {
            setRemoveAdminTarget(null);
            setRemoveTargetRole("Teacher");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Institution Admin?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeAdminTarget?.name} ({removeAdminTarget?.email}) will be reassigned to the selected role and signed out of active sessions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Label>Reassign to role</Label>
            <Select
              value={removeTargetRole}
              onValueChange={(value) => setRemoveTargetRole(value as "Teacher" | "Student")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Teacher">Teacher</SelectItem>
                <SelectItem value="Student">Student</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemoveAdmin}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

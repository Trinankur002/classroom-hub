import { useCallback, useEffect, useState } from "react";
import { Building2, Edit2, Plus, RefreshCw, Search, Trash2, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  AdminClassroomItem,
  AdminInstitutionDetail,
  AdminUser,
  AuditLogItem,
} from "@/types/admin";
import { useToast } from "@/hooks/use-toast";

export default function InstitutionPortal() {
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

  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);

  const pageLimit = 20;
  const auditLimit = 25;

  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "Student" as "Teacher" | "Student",
  });

  const [editTarget, setEditTarget] = useState<AdminUser | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    role: "Student" as "Teacher" | "Student",
    reason: "",
  });

  const [deleteClassroomTarget, setDeleteClassroomTarget] = useState<AdminClassroomItem | null>(null);

  const loadInstitution = useCallback(async () => {
    setLoading(true);
    try {
      const inst = await adminService.getMyInstitution();
      setInstitution(inst);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load institution workspace",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadUsers = useCallback(async () => {
    try {
      const userPage = await adminService.listMyInstitutionUsers({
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
        title: "Failed to load members",
        description: extractAdminError(err),
      });
    }
  }, [toast, userRoleFilter, userSearch, usersPage]);

  const loadClassrooms = useCallback(async () => {
    try {
      const classPage = await adminService.listMyInstitutionClassrooms({
        search: classroomSearch.trim() || undefined,
        page: classroomsPage,
        limit: pageLimit,
      });
      setClassrooms(classPage.items);
      setClassroomsTotal(classPage.total);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load classrooms",
        description: extractAdminError(err),
      });
    }
  }, [classroomSearch, classroomsPage, toast]);

  const loadAuditLogs = useCallback(async () => {
    try {
      const logPage = await adminService.listMyInstitutionAuditLogs({
        page: auditPage,
        limit: auditLimit,
      });
      setAuditLogs(logPage.items);
      setAuditTotal(logPage.total);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load audit logs",
        description: extractAdminError(err),
      });
    }
  }, [auditPage, toast]);

  const loadAll = useCallback(() => {
    void loadInstitution();
    void loadUsers();
    void loadClassrooms();
    void loadAuditLogs();
  }, [loadAuditLogs, loadClassrooms, loadInstitution, loadUsers]);

  useEffect(() => {
    void loadInstitution();
  }, [loadInstitution]);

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

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminService.createMyInstitutionUser(form);
      toast({ title: "Member added", description: `${form.email} created as ${form.role}.` });
      setCreateOpen(false);
      setForm({ name: "", email: "", password: "", role: "Student" });
      loadAll();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to create member",
        description: extractAdminError(err),
      });
    }
  };

  const openEditMember = (user: AdminUser) => {
    setEditTarget(user);
    setEditForm({
      name: user.name,
      role: user.role === "Teacher" ? "Teacher" : "Student",
      reason: "",
    });
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await adminService.updateMyInstitutionUser(editTarget.id, {
        name: editForm.name.trim(),
        role: editForm.role,
        reason: editForm.reason.trim() || undefined,
      });
      toast({ title: "Member updated" });
      setEditTarget(null);
      loadAll();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to update member",
        description: extractAdminError(err),
      });
    }
  };

  const handleToggleStatus = async (user: AdminUser) => {
    try {
      await adminService.updateMyInstitutionUserStatus(user.id, {
        isActive: !user.isActive,
      });
      toast({ title: user.isActive ? "Member deactivated" : "Member reactivated" });
      loadAll();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to update status",
        description: extractAdminError(err),
      });
    }
  };

  const handleDeleteClassroom = async () => {
    if (!deleteClassroomTarget) return;
    try {
      await adminService.deleteMyInstitutionClassroom(deleteClassroomTarget.id);
      toast({ title: "Classroom deleted", description: deleteClassroomTarget.name });
      setDeleteClassroomTarget(null);
      loadAll();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to delete classroom",
        description: extractAdminError(err),
      });
    }
  };

  if (loading && !institution) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold text-foreground">
            <Building2 className="h-7 w-7 text-primary" />
            {institution?.name || "Institution Admin Portal"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage members, classrooms, and activity strictly within your institution.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={loadAll}>
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button className="gap-2" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Member
          </Button>
        </div>
      </div>

      {institution && (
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
      )}

      <Tabs defaultValue="users" className="space-y-4">
        <TabsList>
          <TabsTrigger value="users">Members ({usersTotal})</TabsTrigger>
          <TabsTrigger value="classrooms">Classrooms ({classroomsTotal})</TabsTrigger>
          <TabsTrigger value="logs">Audit Logs ({auditTotal})</TabsTrigger>
        </TabsList>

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
                <SelectItem value="Teacher">Teacher</SelectItem>
                <SelectItem value="Student">Student</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Card className="rounded-2xl overflow-hidden">
            <CardContent className="p-0">
              {users.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">
                  <Users className="mx-auto h-8 w-8 mb-2" />
                  No members match this filter.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Member</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="font-medium">{u.name}</div>
                          <div className="text-xs text-muted-foreground">{u.email}</div>
                        </TableCell>
                        <TableCell><Badge variant="outline">{u.role}</Badge></TableCell>
                        <TableCell>
                          <Badge variant={u.isActive ? "secondary" : "destructive"}>
                            {u.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {(u.role === "Teacher" || u.role === "Student") && (
                            <div className="inline-flex items-center gap-1.5">
                              <Button variant="outline" size="sm" onClick={() => openEditMember(u)}>
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant={u.isActive ? "destructive" : "default"}
                                size="sm"
                                onClick={() => void handleToggleStatus(u)}
                              >
                                {u.isActive ? "Deactivate" : "Activate"}
                              </Button>
                            </div>
                          )}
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
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {classrooms.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.name}</TableCell>
                        <TableCell className="text-muted-foreground">{c.teacher?.name || "—"}</TableCell>
                        <TableCell className="font-mono text-xs">{c.joinCode}</TableCell>
                        <TableCell className="text-right">{c.studentCount}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleteClassroomTarget(c)}
                            aria-label={`Delete classroom ${c.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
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

        <TabsContent value="logs" className="space-y-3">
          <Card className="rounded-2xl">
            <CardHeader>
              <CardTitle>Institution Audit History</CardTitle>
              <CardDescription>Immutable actions scoped to your institution.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {auditLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audit events yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                    <div>
                      <Badge variant="outline" className="font-mono text-[10px] mr-2">{log.action}</Badge>
                      <span className="text-muted-foreground">{log.actorEmail || "system"}</span>
                    </div>
                    <span className="text-muted-foreground">{new Date(log.createdAt).toLocaleString()}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
          {Math.ceil(auditTotal / auditLimit) > 1 && (
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                Page {auditPage} of {Math.max(Math.ceil(auditTotal / auditLimit), 1)} ({auditTotal} total)
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={auditPage <= 1} onClick={() => setAuditPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={auditPage >= Math.ceil(auditTotal / auditLimit)}
                  onClick={() => setAuditPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Institution Member</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateUser} className="space-y-4">
            <div className="space-y-2">
              <Label>Name *</Label>
              <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <Label>Email *</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <Label>Initial Password (min 8 chars) *</Label>
              <Input type="password" minLength={8} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={form.role} onValueChange={(v) => setForm((f) => ({ ...f, role: v as "Teacher" | "Student" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Student">Student</SelectItem>
                  <SelectItem value="Teacher">Teacher</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit">Create Member</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editTarget} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Institution Member</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEditMember} className="space-y-4">
            <div className="space-y-2">
              <Label>Name *</Label>
              <Input
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select
                value={editForm.role}
                onValueChange={(v) => setEditForm((f) => ({ ...f, role: v as "Teacher" | "Student" }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Student">Student</SelectItem>
                  <SelectItem value="Teacher">Teacher</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Reason (optional)</Label>
              <Input
                value={editForm.reason}
                onChange={(e) => setEditForm((f) => ({ ...f, reason: e.target.value }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
              <Button type="submit">Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteClassroomTarget}
        onOpenChange={(open) => !open && setDeleteClassroomTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete classroom?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes "{deleteClassroomTarget?.name}" and its associated announcements, files, and memberships.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDeleteClassroom()}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import adminService, { extractAdminError } from "@/services/adminService";
import { AdminInstitutionDetail, AdminUser, InstitutionStatus } from "@/types/admin";
import { InstitutionStatusBadge } from "./AdminInstitutions";
import { useToast } from "@/hooks/use-toast";

export default function AdminInstitutionDetails() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [institution, setInstitution] = useState<AdminInstitutionDetail | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);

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

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [detail, userPage] = await Promise.all([
        adminService.getInstitution(id),
        adminService.listInstitutionUsers(id, { page: 1, limit: 50 }),
      ]);
      setInstitution(detail);
      setUsers(userPage.items);
      setEditForm({
        name: detail.name,
        contactEmail: detail.contactEmail || "",
        description: detail.description || "",
        maxUsers: detail.maxUsers ? String(detail.maxUsers) : "",
        maxClassrooms: detail.maxClassrooms ? String(detail.maxClassrooms) : "",
      });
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

  useEffect(() => {
    void load();
  }, [load]);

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
      await adminService.removeInstitutionAdmin(id, removeAdminTarget.id);
      toast({ title: "Institution admin removed" });
      setRemoveAdminTarget(null);
      void load();
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to remove admin", description: extractAdminError(err) });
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
          <TabsTrigger value="users">Users ({users.length})</TabsTrigger>
          <TabsTrigger value="classrooms">Classrooms ({institution.classrooms.length})</TabsTrigger>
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

        <TabsContent value="users">
          <Card className="rounded-2xl overflow-hidden">
            <CardContent className="p-0">
              {users.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">No users assigned to this institution.</p>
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
        </TabsContent>

        <TabsContent value="classrooms">
          <Card className="rounded-2xl overflow-hidden">
            <CardContent className="p-0">
              {institution.classrooms.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">No classrooms linked to this institution.</p>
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
                    {institution.classrooms.map((c) => (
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
      <AlertDialog open={!!removeAdminTarget} onOpenChange={(open) => !open && setRemoveAdminTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Institution Admin?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeAdminTarget?.name} ({removeAdminTarget?.email}) will be demoted to Teacher and signed out of active sessions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemoveAdmin}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

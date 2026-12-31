import { useCallback, useEffect, useState } from "react";
import { Building2, Plus, RefreshCw, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  const [classrooms, setClassrooms] = useState<AdminClassroomItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "Student" as "Teacher" | "Student",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [inst, userPage, classPage, logPage] = await Promise.all([
        adminService.getMyInstitution(),
        adminService.listMyInstitutionUsers({ page: 1, limit: 50 }),
        adminService.listMyInstitutionClassrooms({ page: 1, limit: 50 }),
        adminService.listMyInstitutionAuditLogs({ page: 1, limit: 25 }),
      ]);
      setInstitution(inst);
      setUsers(userPage.items);
      setClassrooms(classPage.items);
      setAuditLogs(logPage.items);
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

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminService.createMyInstitutionUser(form);
      toast({ title: "Member added", description: `${form.email} created as ${form.role}.` });
      setCreateOpen(false);
      setForm({ name: "", email: "", password: "", role: "Student" });
      void load();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to create member",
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
      void load();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to update status",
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
          <Button variant="outline" size="icon" onClick={() => void load()}>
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
          <TabsTrigger value="users">Members ({users.length})</TabsTrigger>
          <TabsTrigger value="classrooms">Classrooms ({classrooms.length})</TabsTrigger>
          <TabsTrigger value="logs">Audit Logs ({auditLogs.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="users">
          <Card className="rounded-2xl overflow-hidden">
            <CardContent className="p-0">
              {users.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">
                  <Users className="mx-auto h-8 w-8 mb-2" />
                  No members in your institution yet.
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
                            <Button
                              variant={u.isActive ? "destructive" : "default"}
                              size="sm"
                              onClick={() => void handleToggleStatus(u)}
                            >
                              {u.isActive ? "Deactivate" : "Activate"}
                            </Button>
                          )}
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
              {classrooms.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">No classrooms created yet.</p>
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
        </TabsContent>

        <TabsContent value="logs">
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
    </div>
  );
}

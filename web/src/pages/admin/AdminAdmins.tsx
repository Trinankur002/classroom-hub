import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, UserCog } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { AdminUser } from "@/types/admin";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/AuthContext";

export default function AdminAdmins() {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const [items, setItems] = useState<AdminUser[]>([]);
  const [roleFilter, setRoleFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [revokeTarget, setRevokeTarget] = useState<AdminUser | null>(null);
  const [demoteRole, setDemoteRole] = useState<"Teacher" | "Student">("Teacher");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listAdmins({
        role: roleFilter === "all" ? undefined : roleFilter,
        page: 1,
        limit: 100,
      });
      setItems(res.items);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load administrators",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [roleFilter, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDemote = async () => {
    if (!revokeTarget) return;
    try {
      await adminService.updateUserRole(revokeTarget.id, {
        role: demoteRole,
        institutionId: revokeTarget.institutionId,
        reason: `Administrative privileges revoked via Admin console (demoted to ${demoteRole})`,
      });
      toast({ title: `Role updated to ${demoteRole}`, description: "Sessions revoked." });
      setRevokeTarget(null);
      void load();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to revoke admin role",
        description: extractAdminError(err),
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Administrators</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Oversight of Super Admins, Institution Admins, and any legacy SystemUser records.
          </p>
        </div>

        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All privileged roles</SelectItem>
            <SelectItem value="SuperAdmin">SuperAdmin</SelectItem>
            <SelectItem value="InstitutionAdmin">InstitutionAdmin</SelectItem>
            <SelectItem value="SystemUser">SystemUser (Legacy)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="rounded-2xl overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-6">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <UserCog className="h-10 w-10 text-muted-foreground" />
              <h3 className="mt-3 text-lg font-semibold">No administrators found</h3>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Administrator</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((admin) => (
                    <TableRow key={admin.id}>
                      <TableCell>
                        <div className="flex items-center gap-2 font-medium">
                          {admin.role === "SuperAdmin" && (
                            <ShieldCheck className="h-4 w-4 text-primary" />
                          )}
                          <span>{admin.name}</span>
                          {admin.id === currentUser?.id && (
                            <Badge variant="outline" className="text-[10px]">You</Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">{admin.email}</div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            admin.role === "SuperAdmin"
                              ? "default"
                              : admin.role === "SystemUser"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {admin.role}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {admin.role === "SuperAdmin"
                          ? "Platform-wide"
                          : admin.institution?.name || "Unassigned"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={admin.isActive ? "secondary" : "destructive"}>
                          {admin.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={admin.id === currentUser?.id}
                          onClick={() => setRevokeTarget(admin)}
                        >
                          Demote to Teacher
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Demote Administrator?</AlertDialogTitle>
            <AlertDialogDescription>
              {revokeTarget?.name} ({revokeTarget?.email}) will be signed out of active sessions. The last active SuperAdmin is protected server-side.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Select value={demoteRole} onValueChange={(v) => setDemoteRole(v as "Teacher" | "Student")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Teacher">Teacher</SelectItem>
                <SelectItem value="Student">Student</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDemote()}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

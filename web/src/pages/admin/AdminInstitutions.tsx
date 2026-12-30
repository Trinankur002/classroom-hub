import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Plus, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { AdminInstitution, InstitutionStatus } from "@/types/admin";
import { useToast } from "@/hooks/use-toast";

export function InstitutionStatusBadge({ status }: { status: InstitutionStatus }) {
  if (status === "active") {
    return <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white">Active</Badge>;
  }
  if (status === "suspended") {
    return <Badge variant="destructive">Suspended</Badge>;
  }
  return <Badge variant="secondary">Inactive</Badge>;
}

export default function AdminInstitutions() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [items, setItems] = useState<AdminInstitution[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 20;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<InstitutionStatus | "all">("all");
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: "",
    slug: "",
    code: "",
    contactEmail: "",
    description: "",
    maxUsers: "",
    maxClassrooms: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listInstitutions({
        search: search.trim() || undefined,
        status: statusFilter === "all" ? "" : statusFilter,
        page,
        limit,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load institutions",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(timer);
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast({ variant: "destructive", title: "Institution name is required" });
      return;
    }

    setCreating(true);
    try {
      const created = await adminService.createInstitution({
        name: form.name.trim(),
        slug: form.slug.trim() || undefined,
        code: form.code.trim() || undefined,
        contactEmail: form.contactEmail.trim() || undefined,
        description: form.description.trim() || undefined,
        maxUsers: form.maxUsers ? Number(form.maxUsers) : undefined,
        maxClassrooms: form.maxClassrooms ? Number(form.maxClassrooms) : undefined,
      });
      toast({ title: "Institution created", description: created.name });
      setCreateOpen(false);
      setForm({ name: "", slug: "", code: "", contactEmail: "", description: "", maxUsers: "", maxClassrooms: "" });
      setPage(1);
      void load();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to create institution",
        description: extractAdminError(err),
      });
    } finally {
      setCreating(false);
    }
  };

  const totalPages = Math.max(Math.ceil(total / limit), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Institutions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage registered schools, colleges, and organizations.
          </p>
        </div>
        <Button className="gap-2" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Institution
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name, code, slug, or email..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(value) => {
            setPage(1);
            setStatusFilter(value as InstitutionStatus | "all");
          }}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
            <SelectItem value="suspended">Suspended</SelectItem>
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
              <Building2 className="h-10 w-10 text-muted-foreground" />
              <h3 className="mt-3 text-lg font-semibold">No institutions found</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {search || statusFilter !== "all"
                  ? "Try clearing your search or status filter."
                  : "Register your first institution to organize users and classrooms."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Institution</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Users</TableHead>
                    <TableHead className="text-right">Admins</TableHead>
                    <TableHead className="text-right">Classrooms</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((inst) => (
                    <TableRow key={inst.id}>
                      <TableCell>
                        <div className="font-medium text-foreground">{inst.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {inst.contactEmail || inst.slug}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{inst.code}</TableCell>
                      <TableCell>
                        <InstitutionStatusBadge status={inst.status} />
                      </TableCell>
                      <TableCell className="text-right">{inst.counts?.users ?? 0}</TableCell>
                      <TableCell className="text-right">{inst.counts?.admins ?? 0}</TableCell>
                      <TableCell className="text-right">{inst.counts?.classrooms ?? 0}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/admin/institutions/${inst.id}`)}
                        >
                          Manage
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

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {page} of {totalPages} ({total} total)
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Create Institution Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Register Institution</DialogTitle>
            <DialogDescription>
              Create a new institution workspace. Slug and code are generated automatically if left blank.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="inst-name">Name *</Label>
              <Input
                id="inst-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Springfield High School"
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="inst-slug">Slug (optional)</Label>
                <Input
                  id="inst-slug"
                  value={form.slug}
                  onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                  placeholder="springfield-high"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="inst-code">Code (optional)</Label>
                <Input
                  id="inst-code"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder="SHS-2026"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="inst-email">Contact Email</Label>
              <Input
                id="inst-email"
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))}
                placeholder="admin@springfield.edu"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="inst-max-users">Max Users</Label>
                <Input
                  id="inst-max-users"
                  type="number"
                  min={1}
                  value={form.maxUsers}
                  onChange={(e) => setForm((f) => ({ ...f, maxUsers: e.target.value }))}
                  placeholder="Default"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="inst-max-classes">Max Classrooms</Label>
                <Input
                  id="inst-max-classes"
                  type="number"
                  min={1}
                  value={form.maxClassrooms}
                  onChange={(e) => setForm((f) => ({ ...f, maxClassrooms: e.target.value }))}
                  placeholder="Default"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="inst-desc">Description</Label>
              <Textarea
                id="inst-desc"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? "Creating..." : "Create Institution"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { FileText, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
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
import { AuditLogItem } from "@/types/admin";
import { useToast } from "@/hooks/use-toast";

export default function AdminAuditLogs() {
  const { toast } = useToast();
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 25;
  const [actionFilter, setActionFilter] = useState("");
  const [resourceFilter, setResourceFilter] = useState("all");
  const [actorIdFilter, setActorIdFilter] = useState("");
  const [institutionIdFilter, setInstitutionIdFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AuditLogItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listAuditLogs({
        action: actionFilter.trim() || undefined,
        resourceType: resourceFilter === "all" ? undefined : resourceFilter,
        actorId: actorIdFilter.trim() || undefined,
        institutionId: institutionIdFilter.trim() || undefined,
        from: fromDate ? new Date(fromDate).toISOString() : undefined,
        to: toDate ? new Date(toDate).toISOString() : undefined,
        page,
        limit,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load audit logs",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [actionFilter, actorIdFilter, fromDate, institutionIdFilter, page, resourceFilter, toDate, toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(timer);
  }, [load]);

  const totalPages = Math.max(Math.ceil(total / limit), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Audit Logs</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Immutable, append-only record of sensitive platform operations.
          </p>
        </div>
        <Button variant="outline" size="icon" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Input
          placeholder="Filter by exact action (e.g. USER_ROLE_CHANGED)"
          value={actionFilter}
          onChange={(e) => {
            setPage(1);
            setActionFilter(e.target.value);
          }}
          className="max-w-xs"
        />
        <Input
          placeholder="Actor UUID..."
          value={actorIdFilter}
          onChange={(e) => {
            setPage(1);
            setActorIdFilter(e.target.value);
          }}
          className="max-w-[200px]"
        />
        <Input
          placeholder="Institution UUID..."
          value={institutionIdFilter}
          onChange={(e) => {
            setPage(1);
            setInstitutionIdFilter(e.target.value);
          }}
          className="max-w-[200px]"
        />
        <Input
          type="date"
          value={fromDate}
          onChange={(e) => {
            setPage(1);
            setFromDate(e.target.value);
          }}
          className="w-40"
        />
        <Input
          type="date"
          value={toDate}
          onChange={(e) => {
            setPage(1);
            setToDate(e.target.value);
          }}
          className="w-40"
        />
        <Select
          value={resourceFilter}
          onValueChange={(value) => {
            setPage(1);
            setResourceFilter(value);
          }}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All resources" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All resources</SelectItem>
            <SelectItem value="institution">Institution</SelectItem>
            <SelectItem value="user">User</SelectItem>
            <SelectItem value="classroom">Classroom</SelectItem>
            <SelectItem value="platform_settings">Platform Settings</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="rounded-2xl overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-6">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <FileText className="h-10 w-10 text-muted-foreground" />
              <h3 className="mt-3 text-lg font-semibold">No audit logs found</h3>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Resource</TableHead>
                    <TableHead className="text-right">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{log.actorEmail || "system"}</div>
                        <div className="text-xs text-muted-foreground">{log.actorRole || "SYSTEM"}</div>
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        {log.resourceType}
                        {log.resourceId ? `:${log.resourceId.slice(0, 8)}` : ""}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => setSelected(log)}>
                          Inspect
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

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-mono text-base">{selected?.action}</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-lg border p-3">
                <div><span className="text-muted-foreground">Actor:</span> {selected.actorEmail || "system"}</div>
                <div><span className="text-muted-foreground">Role:</span> {selected.actorRole || "SYSTEM"}</div>
                <div><span className="text-muted-foreground">Resource:</span> {selected.resourceType}</div>
                <div><span className="text-muted-foreground">IP:</span> {selected.ipAddress || "—"}</div>
                <div className="col-span-2"><span className="text-muted-foreground">Time:</span> {new Date(selected.createdAt).toLocaleString()}</div>
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg bg-muted p-3 text-[11px]">
                {JSON.stringify(selected.metadata, null, 2)}
              </pre>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

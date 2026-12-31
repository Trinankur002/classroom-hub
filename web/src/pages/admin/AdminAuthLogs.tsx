import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { AuthEventItem } from "@/types/admin";
import { useToast } from "@/hooks/use-toast";

export default function AdminAuthLogs() {
  const { toast } = useToast();
  const [items, setItems] = useState<AuthEventItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 30;
  const [emailFilter, setEmailFilter] = useState("");
  const [eventTypeFilter, setEventTypeFilter] = useState("");
  const [successFilter, setSuccessFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listAuthLogs({
        email: emailFilter.trim() || undefined,
        eventType: eventTypeFilter.trim() || undefined,
        success: successFilter === "all" ? "" : successFilter === "success",
        page,
        limit,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load authentication logs",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [emailFilter, eventTypeFilter, page, successFilter, toast]);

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
          <h1 className="text-3xl font-bold text-foreground">Authentication Logs</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Immutable record of logins, failures, lockouts, password resets, and session revocations.
          </p>
        </div>
        <Button variant="outline" size="icon" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          placeholder="Filter by email..."
          value={emailFilter}
          onChange={(e) => {
            setPage(1);
            setEmailFilter(e.target.value);
          }}
          className="max-w-xs"
        />
        <Input
          placeholder="Event type (e.g. LOGIN_FAILURE)"
          value={eventTypeFilter}
          onChange={(e) => {
            setPage(1);
            setEventTypeFilter(e.target.value);
          }}
          className="max-w-xs"
        />
        <Select
          value={successFilter}
          onValueChange={(value) => {
            setPage(1);
            setSuccessFilter(value);
          }}
        >
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All outcomes</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="failure">Failure</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="rounded-2xl overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <ShieldCheck className="h-10 w-10 text-muted-foreground" />
              <h3 className="mt-3 text-lg font-semibold">No authentication events found</h3>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Event</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>IP</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((ev) => (
                    <TableRow key={ev.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {new Date(ev.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {ev.eventType}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">{ev.email || "—"}</TableCell>
                      <TableCell>
                        <Badge variant={ev.success ? "secondary" : "destructive"}>
                          {ev.success ? "Success" : "Failed"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {ev.reason || "—"}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {ev.ipAddress || "—"}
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
    </div>
  );
}

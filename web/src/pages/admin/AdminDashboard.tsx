import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Building2,
  GraduationCap,
  RefreshCw,
  ShieldCheck,
  TvMinimalPlay,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import adminService, { extractAdminError } from "@/services/adminService";
import { AdminDashboardSummary } from "@/types/admin";
import { useToast } from "@/hooks/use-toast";

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [days, setDays] = useState("30");
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminService.getDashboardSummary(Number(days));
      setSummary(data);
    } catch (err) {
      const message = extractAdminError(err);
      setError(message);
      toast({
        variant: "destructive",
        title: "Failed to load admin dashboard",
        description: message,
      });
    } finally {
      setLoading(false);
    }
  }, [days, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const trendSeries = useMemo(() => {
    if (!summary) return [];
    const map = new Map<string, { date: string; users: number; institutions: number }>();
    for (const row of summary.trends.usersByDay) {
      map.set(row.date, { date: row.date, users: row.count, institutions: 0 });
    }
    for (const row of summary.trends.institutionsByDay) {
      const existing = map.get(row.date) ?? { date: row.date, users: 0, institutions: 0 };
      existing.institutions = row.count;
      map.set(row.date, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [summary]);

  const statCards = summary
    ? [
        {
          title: "Institutions",
          value: summary.totals.institutions,
          sub: `${summary.totals.activeInstitutions} active · ${summary.totals.suspendedInstitutions} suspended`,
          icon: Building2,
          href: "/admin/institutions",
        },
        {
          title: "Total Users",
          value: summary.totals.users,
          sub: `${summary.totals.activeUsers} active · ${summary.totals.inactiveUsers} inactive`,
          icon: Users,
          href: "/admin/users",
        },
        {
          title: "Classrooms",
          value: summary.totals.classrooms,
          sub: `${summary.totals.teachers} teachers · ${summary.totals.students} students`,
          icon: GraduationCap,
          href: "/admin/institutions",
        },
        {
          title: "Live Sessions",
          value: summary.totals.activeLiveSessions,
          sub: `${summary.totals.superAdmins} super admins · ${summary.totals.institutionAdmins} inst. admins`,
          icon: TvMinimalPlay,
          href: "/admin/system",
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Super Admin Overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Real-time platform metrics, trends, and administrative activity.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {error && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="flex items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {loading && !summary
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)
          : statCards.map((card) => (
              <button
                key={card.title}
                type="button"
                onClick={() => navigate(card.href)}
                className="text-left"
              >
                <Card className="h-full rounded-2xl transition hover:border-primary/40">
                  <CardContent className="flex items-start justify-between p-5">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">{card.title}</p>
                      <p className="mt-2 text-3xl font-bold text-foreground">{card.value}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
                    </div>
                    <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
                      <card.icon className="h-5 w-5" />
                    </div>
                  </CardContent>
                </Card>
              </button>
            ))}
      </div>

      {/* Charts + Pending Actions */}
      <div className="grid gap-6 xl:grid-cols-[1.6fr,1fr]">
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle>Registration Trends</CardTitle>
            <CardDescription>
              Daily new users and institutions over the last {days} days.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading && !summary ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : trendSeries.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                No registration activity in the selected window.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="users"
                    name="Users"
                    stroke="hsl(var(--primary))"
                    fill="hsl(var(--primary) / 0.15)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="institutions"
                    name="Institutions"
                    stroke="#22c55e"
                    fill="rgba(34,197,94,0.12)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Pending Actions
            </CardTitle>
            <CardDescription>Items requiring platform oversight.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading && !summary ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate("/admin/institutions")}
                  className="flex w-full items-center justify-between rounded-xl border border-border p-3 text-left transition hover:border-primary/40"
                >
                  <span className="text-sm font-medium">Suspended institutions</span>
                  <Badge variant={summary?.pendingActions.suspendedInstitutions ? "destructive" : "secondary"}>
                    {summary?.pendingActions.suspendedInstitutions ?? 0}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/admin/institutions")}
                  className="flex w-full items-center justify-between rounded-xl border border-border p-3 text-left transition hover:border-primary/40"
                >
                  <span className="text-sm font-medium">Inactive institutions</span>
                  <Badge variant="secondary">
                    {summary?.pendingActions.inactiveInstitutions ?? 0}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/admin/users")}
                  className="flex w-full items-center justify-between rounded-xl border border-border p-3 text-left transition hover:border-primary/40"
                >
                  <span className="text-sm font-medium">Deactivated user accounts</span>
                  <Badge variant="secondary">
                    {summary?.pendingActions.inactiveUsers ?? 0}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/admin/admins")}
                  className="flex w-full items-center justify-between rounded-xl border border-border p-3 text-left transition hover:border-primary/40"
                >
                  <span className="text-sm font-medium">Legacy SystemUser accounts</span>
                  <Badge variant={summary?.pendingActions.legacySystemUsers ? "destructive" : "secondary"}>
                    {summary?.pendingActions.legacySystemUsers ?? 0}
                  </Badge>
                </button>
                <Button
                  variant="outline"
                  className="w-full gap-2"
                  onClick={() => navigate("/admin/system")}
                >
                  <Activity className="h-4 w-4" />
                  Inspect System Health
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Audit Activity */}
      <Card className="rounded-2xl">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Administrative Activity</CardTitle>
            <CardDescription>Latest immutable audit log records.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/audit-logs")}>
            View all
          </Button>
        </CardHeader>
        <CardContent>
          {loading && !summary ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
            </div>
          ) : !summary?.recentAuditLogs?.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No administrative actions recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {summary.recentAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col gap-1 rounded-xl border border-border/70 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {log.action}
                      </Badge>
                      <span className="text-sm text-foreground">
                        {log.resourceType}
                        {log.resourceId ? `:${log.resourceId.slice(0, 8)}` : ""}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      By {log.actorEmail || "system"} ({log.actorRole || "SYSTEM"})
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { Activity, Database, HardDrive, Mail, RefreshCw, Server, Video } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import adminService, { extractAdminError } from "@/services/adminService";
import type { AdminSystemHealth as SystemHealthData } from "@/types/admin";
import { useToast } from "@/hooks/use-toast";

function StatusBadge({ status }: { status: string }) {
  if (status === "online" || status === "healthy") {
    return <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white capitalize">{status}</Badge>;
  }
  if (status === "degraded") {
    return <Badge className="bg-amber-600 hover:bg-amber-600 text-white capitalize">{status}</Badge>;
  }
  if (status === "not_configured") {
    return <Badge variant="secondary">Not configured</Badge>;
  }
  return <Badge variant="destructive" className="capitalize">{status}</Badge>;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m ${seconds % 60}s`;
}

export default function AdminSystemHealth() {
  const { toast } = useToast();
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminService.getSystemHealth();
      setHealth(data);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load system health",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const serviceCards = health
    ? [
        {
          name: "PostgreSQL Database",
          icon: Database,
          status: health.services.database.status,
          detail:
            health.services.database.latencyMs !== undefined
              ? `Latency: ${health.services.database.latencyMs} ms`
              : health.services.database.error || "—",
        },
        {
          name: "Redis / Queue",
          icon: Server,
          status: health.services.redis.status,
          detail:
            health.services.redis.host
              ? `${health.services.redis.host}${
                  health.services.redis.latencyMs !== undefined
                    ? ` · ${health.services.redis.latencyMs} ms`
                    : ""
                }`
              : health.services.redis.error || "Optional service",
        },
        {
          name: "LiveKit Server",
          icon: Video,
          status: health.services.livekit.status,
          detail: health.services.livekit.url
            ? `${health.services.livekit.url}${
                health.services.livekit.latencyMs !== undefined
                  ? ` · ${health.services.livekit.latencyMs} ms`
                  : ""
              }`
            : health.services.livekit.error || "Not configured",
        },
        {
          name: "Cloud Storage (GCS)",
          icon: HardDrive,
          status: health.services.storage.status,
          detail: health.services.storage.bucket
            ? `Bucket: ${health.services.storage.bucket} · Key: ${
                health.services.storage.keyFileFound ? "Found" : "Missing"
              }`
            : "Not configured",
        },
        {
          name: "SMTP Email",
          icon: Mail,
          status: health.services.email.status,
          detail: health.services.email.provider || "SMTP",
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">System Health</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live infrastructure diagnostics restricted to Super Admins.
          </p>
        </div>
        <Button variant="outline" className="gap-2" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {loading && !health ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
        </div>
      ) : health ? (
        <>
          <Card className="rounded-2xl">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="h-5 w-5 text-primary" />
                  Overall Platform Status
                </CardTitle>
                <CardDescription>
                  Environment: {health.environment} · Last checked{" "}
                  {new Date(health.timestamp).toLocaleTimeString()}
                </CardDescription>
              </div>
              <StatusBadge status={health.status} />
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-border p-3">
                <p className="text-xs text-muted-foreground">Uptime</p>
                <p className="mt-1 text-lg font-semibold">{formatUptime(health.uptimeSeconds)}</p>
              </div>
              <div className="rounded-xl border border-border p-3">
                <p className="text-xs text-muted-foreground">Active Live Sessions</p>
                <p className="mt-1 text-lg font-semibold">{health.metrics.activeLiveSessions}</p>
              </div>
              <div className="rounded-xl border border-border p-3">
                <p className="text-xs text-muted-foreground">Memory (RSS / Heap)</p>
                <p className="mt-1 text-lg font-semibold">
                  {health.system.memoryRssMB} MB / {health.system.memoryHeapUsedMB} MB
                </p>
              </div>
              <div className="rounded-xl border border-border p-3">
                <p className="text-xs text-muted-foreground">Node Runtime</p>
                <p className="mt-1 text-lg font-semibold">{health.system.nodeVersion}</p>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {serviceCards.map((service) => (
              <Card key={service.name} className="rounded-2xl">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <div className="flex items-center gap-2">
                    <service.icon className="h-4 w-4 text-primary" />
                    <CardTitle className="text-base">{service.name}</CardTitle>
                  </div>
                  <StatusBadge status={service.status} />
                </CardHeader>
                <CardContent>
                  <p className="break-all text-xs text-muted-foreground">{service.detail}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

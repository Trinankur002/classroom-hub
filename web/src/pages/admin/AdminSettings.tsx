import { useCallback, useEffect, useState } from "react";
import { Save, Settings } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import adminService, { extractAdminError } from "@/services/adminService";
import { PlatformSettingsMap } from "@/types/admin";
import { useToast } from "@/hooks/use-toast";

export default function AdminSettings() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<PlatformSettingsMap | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminService.getPlatformSettings();
      setSettings(data.settings);
      setUpdatedAt(data.updatedAt);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load platform settings",
        description: extractAdminError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const data = await adminService.updatePlatformSettings(settings);
      setSettings(data.settings);
      setUpdatedAt(data.updatedAt);
      toast({ title: "Platform settings saved", description: "Changes were logged in Audit Logs." });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to save settings",
        description: extractAdminError(err),
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="space-y-4 max-w-3xl">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold text-foreground">
            <Settings className="h-7 w-7 text-primary" />
            Platform Settings
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Global configuration stored in PostgreSQL and audited on every update.
            {updatedAt ? ` Last updated ${new Date(updatedAt).toLocaleString()}.` : ""}
          </p>
        </div>
        <Button className="gap-2" onClick={() => void handleSave()} disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Changes"}
        </Button>
      </div>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle>Registration Policies</CardTitle>
          <CardDescription>Control who can create accounts through public signup.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label className="text-base">Allow Public Registration</Label>
              <p className="text-xs text-muted-foreground">
                When disabled, only administrators can provision new accounts.
              </p>
            </div>
            <Switch
              checked={settings.allowPublicRegistration}
              onCheckedChange={(checked) =>
                setSettings((s) => (s ? { ...s, allowPublicRegistration: checked } : s))
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <Label className="text-base">Allow Teacher Self-Registration</Label>
              <p className="text-xs text-muted-foreground">
                When disabled, public signups can register only as Students.
              </p>
            </div>
            <Switch
              checked={settings.allowTeacherRegistration}
              onCheckedChange={(checked) =>
                setSettings((s) => (s ? { ...s, allowTeacherRegistration: checked } : s))
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <Label className="text-base">Require Email Verification</Label>
              <p className="text-xs text-muted-foreground">
                When enabled, users must verify their email before signing in.
              </p>
            </div>
            <Switch
              checked={Boolean(settings.requireEmailVerification)}
              onCheckedChange={(checked) =>
                setSettings((s) => (s ? { ...s, requireEmailVerification: checked } : s))
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle>Maintenance & Announcements</CardTitle>
          <CardDescription>Platform-wide notices displayed to users.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label className="text-base">Maintenance Mode</Label>
              <p className="text-xs text-muted-foreground">
                Temporarily blocks non-SuperAdmin logins and signups. Super Admins retain access.
              </p>
            </div>
            <Switch
              checked={settings.maintenanceMode}
              onCheckedChange={(checked) =>
                setSettings((s) => (s ? { ...s, maintenanceMode: checked } : s))
              }
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="maint-msg">Maintenance Message</Label>
            <Textarea
              id="maint-msg"
              rows={2}
              value={settings.maintenanceMessage}
              onChange={(e) =>
                setSettings((s) => (s ? { ...s, maintenanceMessage: e.target.value } : s))
              }
              placeholder="Scheduled maintenance is underway. Please check back shortly."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="platform-ann">Platform Announcement Banner</Label>
            <Textarea
              id="platform-ann"
              rows={2}
              value={settings.platformAnnouncement}
              onChange={(e) =>
                setSettings((s) => (s ? { ...s, platformAnnouncement: e.target.value } : s))
              }
              placeholder="Leave empty to hide banner."
            />
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle>Default Institution Quotas</CardTitle>
          <CardDescription>Applied automatically to newly registered institutions.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="max-users">Default Max Users</Label>
            <Input
              id="max-users"
              type="number"
              min={1}
              value={settings.defaultMaxUsersPerInstitution}
              onChange={(e) =>
                setSettings((s) =>
                  s ? { ...s, defaultMaxUsersPerInstitution: Number(e.target.value) || 1 } : s,
                )
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="max-classes">Default Max Classrooms</Label>
            <Input
              id="max-classes"
              type="number"
              min={1}
              value={settings.defaultMaxClassroomsPerInstitution}
              onChange={(e) =>
                setSettings((s) =>
                  s ? { ...s, defaultMaxClassroomsPerInstitution: Number(e.target.value) || 1 } : s,
                )
              }
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

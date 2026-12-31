import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Sun, Moon, Camera, CheckCircle2, MailWarning } from "lucide-react";
import { IClassroomUser } from "@/types/user";
import AuthService from "@/services/authservice";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/AuthContext";

interface BasicsProps {
  user: IClassroomUser | null;
  theme: string;
  toggleTheme: () => void;
  handleAvatarButtonClick: () => void;
  logout: () => void;
}

export default function Basics({
  user,
  theme,
  toggleTheme,
  handleAvatarButtonClick,
  logout,
}: BasicsProps) {
  const { toast } = useToast();
  const { refreshUser } = useAuth();
  const [editingName, setEditingName] = useState(false);
  const [nextName, setNextName] = useState(user?.name || "");
  const [savingName, setSavingName] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);

  const handleSaveName = async () => {
    if (!nextName.trim() || nextName.trim().length < 2) {
      toast({ variant: "destructive", title: "Name must be at least 2 characters" });
      return;
    }
    setSavingName(true);
    try {
      await AuthService.updateProfile(nextName.trim());
      await refreshUser();
      setEditingName(false);
      toast({ title: "Profile updated" });
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Failed to update name";
      toast({ variant: "destructive", title: "Update failed", description: Array.isArray(msg) ? msg.join(", ") : msg });
    } finally {
      setSavingName(false);
    }
  };

  const handleResendVerification = async () => {
    setSendingVerify(true);
    try {
      const res = await AuthService.resendVerification();
      toast({ title: "Verification email", description: res.message });
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Could not send verification email";
      toast({ variant: "destructive", title: "Failed", description: Array.isArray(msg) ? msg.join(", ") : msg });
    } finally {
      setSendingVerify(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Profile Card */}
      <Card className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-primary/5"></div>
        <CardContent className="relative p-8">
          <div className="flex flex-col sm:flex-row items-center sm:space-y-0 sm:space-x-8 space-y-6">
            <div className="relative">
              <Avatar className="h-32 w-32 border-4 border-background shadow-xl">
                <AvatarImage src={user?.avatarUrl || undefined} />
                <AvatarFallback className="text-2xl font-bold bg-gradient-to-br from-primary to-primary/80 text-white">
                  {user?.name?.slice(0, 2).toUpperCase() || "?"}
                </AvatarFallback>
              </Avatar>
              <Button
                size="sm"
                onClick={handleAvatarButtonClick}
                className="absolute -bottom-2 -right-2 rounded-full h-10 w-10 p-0 shadow-lg"
              >
                <Camera className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex-1 space-y-3 text-center sm:text-left">
              {editingName ? (
                <div className="flex flex-col sm:flex-row gap-2 max-w-sm">
                  <Input
                    value={nextName}
                    onChange={(e) => setNextName(e.target.value)}
                    placeholder="Full name"
                  />
                  <Button size="sm" disabled={savingName} onClick={() => void handleSaveName()}>
                    {savingName ? "Saving..." : "Save"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingName(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <h2 className="text-3xl font-bold">{user?.name || "User Name"}</h2>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setNextName(user?.name || "");
                      setEditingName(true);
                    }}
                  >
                    Edit name
                  </Button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center sm:space-x-3 gap-2">
                <p className="text-lg text-muted-foreground">{user?.email || "user@example.com"}</p>
                <Badge variant="secondary" className="capitalize text-sm px-3 py-1">
                  {user?.role || "Student"}
                </Badge>
                {user?.emailVerifiedAt ? (
                  <Badge variant="outline" className="gap-1 text-emerald-600 border-emerald-600/30">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                  </Badge>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={sendingVerify}
                    onClick={() => void handleResendVerification()}
                  >
                    <MailWarning className="h-3.5 w-3.5 text-amber-600" />
                    {sendingVerify ? "Sending..." : "Verify email"}
                  </Button>
                )}
              </div>

              {user?.institution && (
                <p className="text-xs text-muted-foreground">
                  Institution: {user.institution.name} ({user.institution.code})
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Appearance */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            {theme === "light" ? <Sun className="h-5 w-5 text-primary" /> : <Moon className="h-5 w-5 text-primary" />}
            <span>Appearance</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-base font-medium">Dark Mode</Label>
              <p className="text-sm text-muted-foreground">Switch between light and dark themes</p>
            </div>
            <Switch checked={theme === "dark"} onCheckedChange={toggleTheme} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end sm:hidden">
        <Button variant="destructive" size="lg" className="w-full" onClick={logout}>
          Logout
        </Button>
      </div>
    </div>
  );
}

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Shield } from "lucide-react";

interface PrivacyProps {
  onOpenChangePassword: () => void;
  passwordChangedAt?: string | Date | null;
}

export default function Privacy({ onOpenChangePassword, passwordChangedAt }: PrivacyProps) {
  const formattedLastChanged = passwordChangedAt
    ? `Last changed ${new Date(passwordChangedAt).toLocaleDateString([], {
        year: "numeric",
        month: "short",
        day: "numeric",
      })}`
    : "Password change date not recorded";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Shield className="h-5 w-5 text-primary" />
          <span>Privacy & Security</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label className="text-base font-medium">Password</Label>
          <p className="text-sm text-muted-foreground">{formattedLastChanged}</p>
          <Button variant="outline" onClick={onOpenChangePassword}>
            Change Password
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

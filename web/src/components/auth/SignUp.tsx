import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, Eye, EyeOff } from "lucide-react";
import adminService from "@/services/adminService";
import { PublicPlatformSettings } from "@/types/admin";

export function SignUp() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    role: "student",
  });
  const [policy, setPolicy] = useState<PublicPlatformSettings | null>(null);
  const { signup, isLoading } = useAuth();
  const { toast } = useToast();
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    adminService
      .getPublicSettings()
      .then((settings) => {
        setPolicy(settings);
        if (!settings.allowTeacherRegistration) {
          setFormData((prev) => ({ ...prev, role: "student" }));
        }
      })
      .catch(() => {});
  }, []);

  const registrationBlocked = policy ? !policy.allowPublicRegistration : false;
  const maintenanceBlocked = policy ? policy.maintenanceMode : false;
  const teacherAllowed = policy ? policy.allowTeacherRegistration : true;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (registrationBlocked || maintenanceBlocked) {
      return;
    }

    if (!formData.name || !formData.email || !formData.password) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Please fill in all fields",
      });
      return;
    }

    if (formData.password.length < 8) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Password must be at least 8 characters long",
      });
      return;
    }

    await signup(formData);
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground">Create Account</h2>
        <p className="text-muted-foreground mt-2">
          Join ClassHub to get started
        </p>
      </div>

      {maintenanceBlocked && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {policy?.maintenanceMessage ||
              "Platform maintenance is in progress. New registrations are paused."}
          </span>
        </div>
      )}

      {!maintenanceBlocked && registrationBlocked && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Public registration is currently disabled. Contact an administrator to get an account.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="fullName">Full Name</Label>
          <Input
            id="fullName"
            type="text"
            placeholder="John Doe"
            value={formData.name}
            onChange={(e) => handleInputChange("name", e.target.value)}
            disabled={registrationBlocked || maintenanceBlocked}
            className="transition-all duration-200 focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            placeholder="john@example.com"
            value={formData.email}
            onChange={(e) => handleInputChange("email", e.target.value)}
            disabled={registrationBlocked || maintenanceBlocked}
            className="transition-all duration-200 focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="space-y-2 relative">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            placeholder="At least 8 characters"
            value={formData.password}
            onChange={(e) => handleInputChange("password", e.target.value)}
            disabled={registrationBlocked || maintenanceBlocked}
            className="transition-all duration-200 focus:ring-2 focus:ring-primary pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-9 text-muted-foreground"
          >
            {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>

        {teacherAllowed && (
          <div className="space-y-3">
            <Label>I am a...</Label>
            <RadioGroup
              value={formData.role}
              onValueChange={(value) => handleInputChange("role", value)}
              className="grid grid-cols-2 gap-4"
              disabled={registrationBlocked || maintenanceBlocked}
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="teacher" id="teacher" />
                <Label htmlFor="teacher" className="font-medium">
                  Teacher
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="student" id="student" />
                <Label htmlFor="student" className="font-medium">
                  Student
                </Label>
              </div>
            </RadioGroup>
          </div>
        )}

        <Button
          type="submit"
          variant="default"
          size="lg"
          className="w-full"
          disabled={isLoading || registrationBlocked || maintenanceBlocked}
        >
          {isLoading ? "Creating Account..." : "Create Account"}
        </Button>
      </form>

      <div className="text-center">
        <p className="text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            to="/login"
            className="text-primary hover:underline font-medium transition-colors duration-200"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

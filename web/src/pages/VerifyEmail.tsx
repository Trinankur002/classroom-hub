import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import AuthService from "@/services/authservice";

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("Verifying your email address...");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Verification token is missing.");
      return;
    }

    AuthService.verifyEmail(token)
      .then((res) => {
        setStatus("success");
        setMessage(res.message || "Your email address has been verified.");
      })
      .catch((err: any) => {
        setStatus("error");
        const apiMsg = err?.response?.data?.message;
        setMessage(
          Array.isArray(apiMsg)
            ? apiMsg.join(", ")
            : apiMsg || "Invalid or expired verification link.",
        );
      });
  }, [token]);

  return (
    <div className="space-y-6 text-center">
      {status === "loading" && <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />}
      {status === "success" && <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />}
      {status === "error" && <XCircle className="mx-auto h-10 w-10 text-destructive" />}

      <div>
        <h2 className="text-2xl font-bold text-foreground">
          {status === "loading"
            ? "Verifying Email"
            : status === "success"
              ? "Email Verified"
              : "Verification Failed"}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      </div>

      <Button asChild className="w-full">
        <Link to="/login">Continue to Sign In</Link>
      </Button>
    </div>
  );
}

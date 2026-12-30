import { getDefaultRouteForRole, useAuth } from "@/hooks/AuthContext";
import { Navigate, Outlet } from "react-router-dom";

interface ProtectedRouteProps {
  allowedRoles?: string[];
}

const ProtectedRoute = ({ allowedRoles }: ProtectedRouteProps) => {
  const { isAuthenticated, isVerifying, user } = useAuth();

  if (isVerifying) {
    return (
      <div className="flex items-center justify-center h-screen">
        <span className="text-lg font-medium text-muted-foreground">
          Checking authentication...
        </span>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles?.length) {
    const userRole = (user.role || "").toString().toLowerCase();
    const isAllowed = allowedRoles.some((r) => r.toLowerCase() === userRole);
    if (!isAllowed) {
      return <Navigate to={getDefaultRouteForRole(user.role)} replace />;
    }
  }

  return <Outlet />;
};

export default ProtectedRoute;

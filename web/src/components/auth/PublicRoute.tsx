import { Navigate, Outlet } from "react-router-dom";
import { getDefaultRouteForRole, useAuth } from "@/hooks/AuthContext";

const PublicRoute = () => {
  const { isAuthenticated, isVerifying, user } = useAuth();

  if (isVerifying) {
    return (
      <div className="flex items-center justify-center h-screen">
        <span className="text-lg font-medium text-muted-foreground">Loading...</span>
      </div>
    );
  }

  if (isAuthenticated && user) {
    return <Navigate to={getDefaultRouteForRole(user.role)} replace />;
  }

  return <Outlet />;
};

export default PublicRoute;

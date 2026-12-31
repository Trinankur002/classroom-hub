import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "./use-toast";
import { useNavigate } from "react-router-dom";
import AuthService from "@/services/authservice";
import { IClassroomUser } from "@/types/user";
import { disconnectGlobalSocket } from "@/services/socketService";
import { disconnectNotificationSocket } from "@/features/notifications/socket";
import { liveSessionSocketService } from "@/services/live-session.socket.service";

export function getDefaultRouteForRole(role?: string): string {
  const normalized = (role || "").toString().toLowerCase();
  if (normalized === "superadmin") {
    return "/admin";
  }
  if (normalized === "institutionadmin") {
    return "/institution";
  }
  return "/dashboard";
}

function disconnectAllSockets() {
  disconnectGlobalSocket();
  disconnectNotificationSocket();
  liveSessionSocketService.disconnect();
}

function extractApiError(error: unknown): string {
  const err = error as {
    response?: { data?: { message?: string | string[] } };
    message?: string;
  };
  const msg = err?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(", ");
  if (typeof msg === "string" && msg.trim()) return msg;
  return err?.message || "Something went wrong";
}

interface AuthContextType {
  isLoading: boolean;
  isVerifying: boolean;
  isAuthenticated: boolean;
  user: IClassroomUser | null;
  login: (data: { email: string; password: string }) => Promise<void>;
  signup: (data: { name: string; email: string; password: string; role: string }) => Promise<void>;
  loginWithToken: (token: string, userData?: IClassroomUser | null) => Promise<void>;
  updateUser: (userData: IClassroomUser | null) => void;
  refreshUser: () => Promise<IClassroomUser | null>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [isVerifying, setIsVerifying] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<IClassroomUser | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const updateUser = useCallback((userData: IClassroomUser | null) => {
    setUser(userData);
    if (userData) {
      localStorage.setItem("user", JSON.stringify(userData));
    } else {
      localStorage.removeItem("user");
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<IClassroomUser | null> => {
    const userData = await AuthService.me();
    updateUser(userData);
    return userData;
  }, [updateUser]);

  useEffect(() => {
    const verifyToken = async () => {
      const token = localStorage.getItem("token");

      if (!token) {
        setIsAuthenticated(false);
        setUser(null);
        setIsVerifying(false);
        return;
      }

      try {
        const userData = await AuthService.me();
        updateUser(userData);
        setIsAuthenticated(true);
      } catch (error) {
        console.error("Token verification failed", error);
        localStorage.removeItem("token");
        updateUser(null);
        setIsAuthenticated(false);
      } finally {
        setIsVerifying(false);
      }
    };

    void verifyToken();
  }, [updateUser]);

  // Cross-tab logout synchronization
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === "token" && !event.newValue) {
        disconnectAllSockets();
        setUser(null);
        setIsAuthenticated(false);
        queryClient.clear();
        navigate("/login");
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [navigate, queryClient]);

  const login = async (data: { email: string; password: string }) => {
    setIsLoading(true);
    try {
      const { access_token } = await AuthService.login(data.email, data.password);
      localStorage.setItem("token", access_token);

      const userData = await AuthService.me();
      updateUser(userData);
      setIsAuthenticated(true);

      toast({
        title: "Welcome back!",
        description: "Successfully signed in",
      });
      navigate(getDefaultRouteForRole(userData?.role));
    } catch (error) {
      localStorage.removeItem("token");
      setIsAuthenticated(false);
      toast({
        variant: "destructive",
        title: "Sign in failed",
        description: extractApiError(error),
      });
    } finally {
      setIsLoading(false);
    }
  };

  const signup = async (data: { name: string; email: string; password: string; role: string }) => {
    setIsLoading(true);
    try {
      const { access_token } = await AuthService.signup(data);
      localStorage.setItem("token", access_token);

      const userData = await AuthService.me();
      updateUser(userData);
      setIsAuthenticated(true);

      toast({
        title: "Welcome!",
        description: "Account created. You're now signed in.",
      });
      navigate(getDefaultRouteForRole(userData?.role));
    } catch (error) {
      localStorage.removeItem("token");
      setIsAuthenticated(false);
      toast({
        variant: "destructive",
        title: "Registration failed",
        description: extractApiError(error),
      });
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithToken = async (token: string, userData?: IClassroomUser | null) => {
    setIsLoading(true);
    try {
      localStorage.setItem("token", token);
      const resolvedUser = userData ?? (await AuthService.me());
      updateUser(resolvedUser);
      setIsAuthenticated(true);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    void AuthService.logout().catch(() => {});
    disconnectAllSockets();
    localStorage.removeItem("token");
    updateUser(null);
    queryClient.clear();
    setIsAuthenticated(false);
    toast({
      title: "Goodbye!",
      description: "You've been signed out.",
    });
    navigate("/login");
  };

  return (
    <AuthContext.Provider
      value={{
        login,
        signup,
        loginWithToken,
        updateUser,
        refreshUser,
        logout,
        isLoading,
        isVerifying,
        isAuthenticated,
        user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

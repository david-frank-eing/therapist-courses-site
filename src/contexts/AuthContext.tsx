import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { FEATURES, isAllowed, type AccessRow, type Feature } from "@/lib/tiers";

type SubscriptionTier = "free" | "basic" | "premium" | "vip";

interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  subscription_tier: SubscriptionTier;
  subscription_expires_at: string | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  isLoading: boolean;
  isAdmin: boolean;
  /** returnTo: a path on this site that the confirmation email leads back to. needsConfirm: the account was made but
   *  waits for the email to be confirmed (no session yet). */
  signUp: (email: string, password: string, fullName?: string, returnTo?: string) => Promise<{ error: Error | null; needsConfirm?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  canAccessTier: (requiredTier: SubscriptionTier) => boolean;
  /** at least one work tool is open (clients, reminders, bookings, content): set per tier in the admin "דרגות" tab */
  hasPaidTools: boolean;
  /** one work tool: set per tier in the admin "דרגות" tab (table tier_access); an admin can do everything */
  can: (feature: Feature) => boolean;
}

const tierOrder: SubscriptionTier[] = ["free", "basic", "premium", "vip"];

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [accessRows, setAccessRows] = useState<AccessRow[]>([]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        
        if (session?.user) {
          // keep "loading" until the profile AND the admin check are in: otherwise a signed-in admin is
          // briefly treated as a plain premium user (and was bounced to the dashboard)
          setIsLoading(true);
          setTimeout(async () => {
            await Promise.all([fetchProfile(session.user.id), checkAdminRole(session.user.id)]);
            setIsLoading(false);
          }, 0);
        } else {
          setProfile(null);
          setIsAdmin(false);
        }
      }
    );

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        await Promise.all([
          fetchProfile(session.user.id),
          checkAdminRole(session.user.id),
        ]);
      }
      setIsLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchProfile = async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    
    if (!error && data) {
      setProfile(data as Profile);
      // the permissions table; before its migration runs this fails and the old rule (premium/vip) applies
      const { data: rows, error: rowErr } = await (supabase as any)
        .from("tier_access")
        .select("feature,tier,allowed")
        .eq("tier", (data as Profile).subscription_tier);
      setAccessRows(!rowErr && rows ? rows : []);
    }
  };

  const checkAdminRole = async (userId: string) => {
    const { data, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();
    
    setIsAdmin(!error && !!data);
  };

  const signUp = async (email: string, password: string, fullName?: string, returnTo?: string) => {
    // only a path on this site (never "//other.site" or a full address)
    const path = returnTo && /^\/(?![\/\\])/.test(returnTo) ? returnTo : "/";
    const redirectUrl = `${window.location.origin}${path}`;

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: { full_name: fullName }
      }
    });

    return { error, needsConfirm: !error && !data.session };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });
    
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setProfile(null);
    setIsAdmin(false);
    setAccessRows([]);
  };

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { error };
  };

  const updatePassword = async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error };
  };

  const canAccessTier = (requiredTier: SubscriptionTier): boolean => {
    if (!profile) return requiredTier === "free";
    
    const userTierIndex = tierOrder.indexOf(profile.subscription_tier);
    const requiredTierIndex = tierOrder.indexOf(requiredTier);
    
    return userTierIndex >= requiredTierIndex;
  };

  const tier = profile?.subscription_tier ?? "";
  const can = (feature: Feature): boolean => isAdmin || (!!profile && isAllowed(accessRows, feature, tier));

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        isLoading,
        isAdmin,
        signUp,
        signIn,
        signOut,
        resetPassword,
        updatePassword,
        canAccessTier,
        hasPaidTools: FEATURES.some((f) => can(f.id)),
        can,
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

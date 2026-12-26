import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import Courses from "./pages/Courses";
import CoursePage from "./pages/CoursePage";
import Board from "./pages/Board";
import ListingPage from "./pages/ListingPage";
import MyListings from "./pages/MyListings";
import CRM from "./pages/CRM";
import ClientDetail from "./pages/ClientDetail";
import Admin from "./pages/Admin";
import BookingPage from "./pages/BookingPage";
import Pricing from "./pages/Pricing";
import CourseEditor from "./pages/CourseEditor";
import Home from "./pages/Home";
import Welcome from "./pages/Welcome";
import Join from "./pages/Join";
import Start from "./pages/Start";
import Workshop, { OFFER_WS2 } from "./pages/Workshop";
import WorkshopThanks from "./pages/WorkshopThanks";
import BusinessAssistant from "./pages/BusinessAssistant";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import Accessibility from "./pages/Accessibility";
import MyCourses from "./pages/MyCourses";
import Account from "./pages/Account";
import ComingSoon from "./pages/ComingSoon";
import PilotAssessment from "./pages/PilotAssessment";
import PilotFeedback from "./pages/PilotFeedback";
import ClinicIndexRemove from "./pages/ClinicIndexRemove";
import NotFound from "./pages/NotFound";
import { AreaNamesToggle } from "@/components/AreaNamesToggle";
import { ConfirmProvider } from "@/components/ConfirmDialog";

const queryClient = new QueryClient();

// flip to false when the site is ready to launch
const MAINTENANCE_MODE = true;

function AppRoutes() {
  const { isAdmin, isLoading } = useAuth();
  const location = useLocation();

  const isPublicRoute =
    location.pathname === "/auth" ||
    location.pathname === "/reset-password" ||
    location.pathname === "/welcome" ||
    location.pathname === "/join" ||
    location.pathname === "/start" ||
    location.pathname === "/workshop" ||
    location.pathname === "/workshop/thanks" ||
    location.pathname === "/workshop-2" ||
    location.pathname === "/assistant" ||
    location.pathname === "/privacy" ||
    location.pathname === "/terms" ||
    location.pathname === "/accessibility" ||
    location.pathname === "/clinic-index" ||
    location.pathname.startsWith("/clinic-index/") ||
    location.pathname === "/pilot/assessment" ||
    location.pathname === "/pilot/feedback" ||
    // the bulletin board, open to everyone since 21/12/2026 (its pages have their own header, with no link to the
    // closed parts of the site)
    location.pathname === "/board" ||
    location.pathname.startsWith("/board/") ||
    location.pathname.startsWith("/book/");

  if (MAINTENANCE_MODE && isLoading && !isPublicRoute) {
    return <div className="min-h-screen bg-background" />;
  }

  if (MAINTENANCE_MODE && !isAdmin && !isPublicRoute) {
    return <ComingSoon />;
  }

  return (
    <Routes>
      <Route path="/" element={<Index />} />
      <Route path="/auth" element={<Auth />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/courses" element={<Courses />} />
      <Route path="/course/:id" element={<CoursePage />} />
      <Route path="/board" element={<Board />} />
      <Route path="/board/mine" element={<MyListings />} />
      <Route path="/board/:id" element={<ListingPage />} />
      <Route path="/crm" element={<CRM />} />
      <Route path="/crm/:id" element={<ClientDetail />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="/admin/course/:id" element={<CourseEditor />} />
      <Route path="/home" element={<Home />} />
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/join" element={<Join />} />
      <Route path="/start" element={<Start />} />
      <Route path="/workshop" element={<Workshop />} />
      <Route path="/workshop/thanks" element={<WorkshopThanks />} />
      {/* a copy of /workshop with its own early-bird offer: 59 ₪ until Thursday 24.12 (David, 20/12/2026); not in any menu */}
      <Route path="/workshop-2" element={<Workshop offer={OFFER_WS2} />} />
      <Route path="/assistant" element={<BusinessAssistant />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/accessibility" element={<Accessibility />} />
      <Route path="/book/:slug" element={<BookingPage />} />
      <Route path="/pricing" element={<Pricing />} />
      {/* until there is a real "my courses" page (planned: progress per tier) */}
      <Route path="/my-courses" element={<MyCourses />} />
      <Route path="/account" element={<Account />} />
      {/* "מדד הקליניקה שלי": not in any menu. Since 27/12/2026 at /clinic-index (the old /pilot/... links are redirected
          in public/_redirects; the routes stay for safety) */}
      <Route path="/clinic-index" element={<PilotAssessment />} />
      <Route path="/clinic-index/feedback" element={<PilotFeedback />} />
      <Route path="/clinic-index/remove" element={<ClinicIndexRemove />} />
      <Route path="/pilot/assessment" element={<PilotAssessment />} />
      <Route path="/pilot/feedback" element={<PilotFeedback />} />
      {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <ConfirmProvider>
          <BrowserRouter>
            <AppRoutes />
            <AreaNamesToggle />
          </BrowserRouter>
        </ConfirmProvider>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;

import { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Login from "./pages/Login";
import ChecklistPage from "./pages/ChecklistPage";

type AdminAccount = {
  id: string;
  email: string;
  name: string;
  role: "super_admin" | "group_manager" | "checklist_admin";
  groups: string[];
};

function AdminEntry() {
  const [account, setAccount] = useState<AdminAccount | null>(null);
  const [state, setState] = useState<"loading" | "unauthorized" | "error" | "ready">("loading");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/auth/me", { credentials: "same-origin" })
      .then(async response => {
        if (response.status === 401) {
          if (active) setState("unauthorized");
          return;
        }
        if (!response.ok) throw new Error("Không thể kết nối PostgreSQL để kiểm tra phiên đăng nhập.");
        const currentAccount = (await response.json()) as AdminAccount;
        if (active) {
          setAccount(currentAccount);
          setState("ready");
        }
      })
      .catch(() => {
        if (active) setState("error");
      });
    return () => {
      active = false;
    };
  }, []);

  if (state === "loading") return <main className="login-page"><p>Đang kiểm tra phiên quản trị…</p></main>;
  if (state === "unauthorized") return <Login />;
  if (state === "error") {
    return (
      <main className="login-page">
        <section className="login-form-panel">
          <div className="login-form-wrap">
            <h2>Không thể kết nối hệ thống</h2>
            <p className="login-lede">Hãy kiểm tra server và cấu hình PostgreSQL, sau đó tải lại trang.</p>
            <button className="primary-btn login-submit" onClick={() => window.location.reload()}>Thử lại</button>
          </div>
        </section>
      </main>
    );
  }
  if (!account) return <Login />;

  return (
    <Home
      initialAdmin={{
        id: account.id,
        name: account.name,
        email: account.email,
        role: account.role === "super_admin" ? "Super Admin" : account.role === "checklist_admin" ? "Quản trị checklist" : "Phụ trách nhóm",
        groups: account.groups,
      }}
    />
  );
}

function PublicHome() {
  return <Home />;
}

// NOTE: About pages
// - When the app has many pages, lazy-load them instead of importing each one above:
//   `const Foo = lazy(() => import("./pages/Foo"))`, and wrap `<Switch>` in `<Suspense>`
// - A page imported above is fetched on every load, and Preview requests each source file
//   separately, so the number of requests grows with the number of pages

function Router() {
  // make sure to consider if you need authentication for certain routes
  return (
    <Switch>
      <Route path={"/"} component={PublicHome} />
      <Route path={"/login"} component={Login} />
      <Route path={"/admin"} component={AdminEntry} />
      <Route path={"/checklist/:token"} component={ChecklistPage} />
      <Route path={"/g/:slug"} component={PublicHome} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        // switchable
      >
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;

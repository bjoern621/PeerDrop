import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.scss";
import "./i18n/i18n.ts";
import {
    createBrowserRouter,
    createRoutesFromElements,
    Navigate,
    Route,
    RouterProvider,
} from "react-router";
import { PageNotFound } from "./components/PageNotFound/PageNotFound.tsx";
import { WorkInProgress } from "./components/WorkInProgress/WorkInProgress.tsx";
import { ConnectionProvider } from "./context/connection/ConnectionProvider.tsx";
import Landing from "./components/Landing/Landing.tsx";
import {
    applyStoredColorScheme,
    ThemeProvider,
} from "./context/ThemeContext.tsx";
import { AuthProvider } from "./context/AuthContext.tsx";
import Layout, { RouteHandle } from "./components/Layout/Layout.tsx";
import Dashboard from "./components/Dashboard/Dashboard.tsx";
import { loadRuntimeEnvVars } from "./util/RuntimeEnvVars.ts";
import { SettingsDialogProvider } from "./context/SettingsDialogContext.tsx";
import { listenForInstallOffer } from "./services/AppInstall.ts";
import { registerShareTarget } from "./services/ShareTarget.ts";
import { getSettings } from "./services/SettingsStore.ts";

// A device that sent or received a file or a text comes back to send again.
// The swap happens before the router reads the address, to keep the landing page from flashing.
if (location.pathname === "/" && getSettings().transferFinished) {
    history.replaceState(
        history.state,
        "",
        `/connect${location.search}${location.hash}`
    );
}

const router = createBrowserRouter(
    createRoutesFromElements(
        <Route
            path="/"
            element={
                <ConnectionProvider>
                    <Layout />
                </ConnectionProvider>
            }
            errorElement={<PageNotFound />}
        >
            <Route path="/" element={<Landing />} />
            <Route path="share" element={<Navigate to="/connect" replace />} />
            <Route
                path="connect"
                element={<Dashboard />}
                handle={
                    {
                        compactFooter: true,
                        fullHeight: true,
                    } satisfies RouteHandle
                }
            />
            <Route path="faq" element={<WorkInProgress />} />
            <Route path="inside" element={<WorkInProgress />} />
        </Route>
    )
);

applyStoredColorScheme();
listenForInstallOffer();
registerShareTarget();

void loadRuntimeEnvVars().then(() => {
    createRoot(document.getElementById("root")!).render(
        <StrictMode>
            <ThemeProvider>
                <AuthProvider>
                    <SettingsDialogProvider>
                        <RouterProvider router={router} />
                    </SettingsDialogProvider>
                </AuthProvider>
            </ThemeProvider>
        </StrictMode>
    );
});

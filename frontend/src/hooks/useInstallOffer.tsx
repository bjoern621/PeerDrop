import { useSyncExternalStore } from "react";
import { canInstall, subscribeToInstallOffer } from "../services/AppInstall";

/** Returns true while the browser offers to install PeerDrop as an app. */
export function useInstallOffer(): boolean {
    return useSyncExternalStore(subscribeToInstallOffer, canInstall);
}

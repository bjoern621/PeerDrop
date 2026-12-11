import errorAsValue from "../util/ErrorAsValue";
import { WebSocketService } from "./WebSocketService";
import { findSelectedCandidatePair, IceCandidateStats } from "./TransferStats";
import { Route } from "../types/telemetry/Route";
import { PeerConnectionReportMessage } from "../types/telemetry/PeerConnectionReportMessage";
import { TransferReportMessage } from "../types/telemetry/TransferReportMessage";

/**
 * Tells the server how a peer connection and its transfers went, for the
 * usage metrics. Reports carry outcome, route, duration and byte count;
 * never a token, file name or address.
 *
 * Exactly one of the two peers reports the connection, or the server would
 * count it twice. A connection closed before it ever connected counts as
 * failed. Each transfer is reported by its sender.
 */
export class UsageReporter {
    private readonly createdAt = performance.now();
    private wasConnected = false;
    private connectionReported = false;
    private route: Route | null = null;

    public constructor(
        private readonly peerConnection: RTCPeerConnection,
        private readonly signaling: WebSocketService,
        private readonly reportsConnection: boolean
    ) {}

    public handleConnectionState(state: RTCPeerConnectionState) {
        if (state === "connected") {
            this.wasConnected = true;
            void this.reportConnected();
        } else if (
            (state === "failed" || state === "closed") &&
            !this.wasConnected
        ) {
            this.reportConnection("failed", performance.now());
        }
    }

    public reportTransfer(outcome: "completed" | "failed", bytes: number) {
        this.signaling.sendMessage(
            new TransferReportMessage({ outcome, route: this.route, bytes })
        );
    }

    private async reportConnected() {
        const connectedAt = performance.now();
        this.route = await readRoute(this.peerConnection);
        this.reportConnection("connected", connectedAt);
    }

    private reportConnection(
        outcome: "connected" | "failed",
        settledAt: number
    ) {
        if (!this.reportsConnection || this.connectionReported) {
            return;
        }
        this.connectionReported = true;

        this.signaling.sendMessage(
            new PeerConnectionReportMessage({
                outcome,
                route: this.route,
                setupMs: Math.round(settledAt - this.createdAt),
            })
        );
    }
}

async function readRoute(
    peerConnection: RTCPeerConnection
): Promise<Route | null> {
    const [stats, err] = await errorAsValue(peerConnection.getStats());
    if (err) {
        return null;
    }

    const pair = findSelectedCandidatePair(stats);
    if (!pair) {
        return null;
    }

    const candidates = [pair.localCandidateId, pair.remoteCandidateId].map(
        id => stats.get(id) as IceCandidateStats | undefined
    );

    if (candidates.some(c => c?.candidateType === "relay")) {
        return "relay";
    }
    if (candidates.some(isReflexiveCandidate)) {
        return "reflexive";
    }
    return "host";
}

function isReflexiveCandidate(
    candidate: IceCandidateStats | undefined
): boolean {
    if (
        candidate?.candidateType !== "srflx" &&
        candidate?.candidateType !== "prflx"
    ) {
        return false;
    }

    const address = candidate.address ?? candidate.ip;
    if (!address) {
        return true;
    }

    const related = candidate.relatedAddress;
    if (related && address.toLowerCase() === related.toLowerCase()) {
        return false;
    }

    if (isIpv6Address(address)) {
        // Without resolvable mDNS host names, ICE falls back to srflx/prflx
        // candidates that carry the peer's own IPv6 address. Only treat an
        // IPv6 candidate as reflexive when a concrete relatedAddress shows
        // address translation.
        return (
            related !== undefined &&
            related !== "" &&
            related !== "::" &&
            !related.endsWith(".local") &&
            related.toLowerCase() !== address.toLowerCase()
        );
    }

    return true;
}

function isIpv6Address(address: string): boolean {
    return (
        address.includes(":") && !address.toLowerCase().startsWith("::ffff:")
    );
}

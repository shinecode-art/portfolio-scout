import "server-only";
import { Agent, setGlobalDispatcher } from "undici";

// This machine reaches the internet through a VPN, where opening a connection can take several seconds
// under load. Node's default 10s connect timeout then fails sites that are actually up.
const g = globalThis as unknown as { scoutDispatcher?: boolean };
if (!g.scoutDispatcher) {
  setGlobalDispatcher(new Agent({ connect: { timeout: 30_000 }, keepAliveTimeout: 10_000 }));
  g.scoutDispatcher = true;
}

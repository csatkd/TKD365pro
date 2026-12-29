import app from "./app";
import { logger } from "./lib/logger";
import { localReadiness } from "./lib/operations";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (!Number.isSafeInteger(port) || port <= 0 || port > 65535) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Existing hosting behavior is unchanged unless an explicit bind address is
// supplied. A VPS reverse proxy and isolated release rehearsal can use loopback.
const bindHost = process.env.TKD365_BIND_HOST;
if (bindHost !== undefined && !["127.0.0.1", "::1", "0.0.0.0", "::"].includes(bindHost)) {
  throw new Error("Invalid TKD365_BIND_HOST value.");
}

// Stop accepting writes during restart; allow already admitted requests to
// finish up to a bounded deadline. A forced interruption remains uncertain
// for the caller, especially score submissions; never auto-replay mutations.
const rawGrace=process.env.TKD365_SHUTDOWN_GRACE_MS;
const grace=rawGrace===undefined?150000:Number(rawGrace);
if(!Number.isSafeInteger(grace)||grace<1000||grace>180000)throw new Error("Invalid shutdown grace configuration.");
const server = app.listen({ port, ...(bindHost ? { host: bindHost } : {}) }, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

function shutdown(){
  if(!localReadiness.beginDrain())return;
  logger.info("Graceful shutdown started");
  const timer=setTimeout(()=>{
    logger.warn("Shutdown deadline reached; closing remaining connections");
    server.closeAllConnections();
    process.exit(1);
  },grace);
  timer.unref();
  server.close(error=>{
    clearTimeout(timer);
    if(error){logger.error("Server shutdown failed");process.exitCode=1;return;}
    logger.info("Graceful shutdown complete");
  });
}
process.on("SIGTERM",shutdown);
process.on("SIGINT",shutdown);

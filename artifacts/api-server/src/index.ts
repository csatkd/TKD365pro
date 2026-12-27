import app from "./app";
import { logger } from "./lib/logger";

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

app.listen({ port, ...(bindHost ? { host: bindHost } : {}) }, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

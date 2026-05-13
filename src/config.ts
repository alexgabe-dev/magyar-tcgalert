import "dotenv/config";

function parseNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Invalid numeric env var ${name}: ${raw}`);
  }
  return parsed;
}

function parseBoolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  return ["true", "1", "yes", "y"].includes(raw.toLowerCase());
}

export const config = {
  scanIntervalSeconds: parseNumber("SCAN_INTERVAL_SECONDS", 60),
  discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "file:./data/tcgalert.db",
  userAgent: process.env.USER_AGENT ?? "tcgalert/1.0",
  requestTimeoutMs: parseNumber("REQUEST_TIMEOUT_MS", 15000),
  requestMinDelayMs: parseNumber("REQUEST_MIN_DELAY_MS", 1200),
  requestRetries: parseNumber("REQUEST_RETRIES", 3),
  tcgboltScanDetailPages: parseBoolean("TCGBOLT_SCAN_DETAIL_PAGES", true),
  cobracardScanDetailPages: parseBoolean("COBRACARD_SCAN_DETAIL_PAGES", true),
  gamerunnerScanDetailPages: parseBoolean("GAMERUNNER_SCAN_DETAIL_PAGES", true),
  reflexshopScanDetailPages: parseBoolean("REFLEXSHOP_SCAN_DETAIL_PAGES", true),
  enabledStores: (process.env.ENABLED_STORES ?? "tcgbolt")
    .split(",")
    .map((store) => store.trim())
    .filter(Boolean),
  alertOnNewProducts: parseBoolean("ALERT_ON_NEW_PRODUCTS", true),
  pushoverApiToken: process.env.PUSHOVER_API_TOKEN ?? "",
  pushoverUserKey: process.env.PUSHOVER_USER_KEY ?? "",
  logLevel: process.env.LOG_LEVEL ?? "info"
};

import { config } from "./config.js";
import { logger } from "./logger.js";
import { prisma } from "./db/prisma.js";
import { getEnabledAdapters, getKnownStoreIds } from "./stores/index.js";
import { Scanner } from "./services/scanner.js";
import { sleep } from "./utils/sleep.js";

async function main(): Promise<void> {
  const once = process.argv.includes("--once");
  const adapters = getEnabledAdapters(config.enabledStores);
  const scanner = new Scanner();

  if (adapters.length === 0) {
    throw new Error(`No enabled store adapters. ENABLED_STORES=${config.enabledStores.join(",")} known=${getKnownStoreIds().join(",")}`);
  }

  logger.info(
    {
      enabledStores: adapters.map((adapter) => adapter.id),
      intervalSeconds: config.scanIntervalSeconds,
      once,
      discordConfigured: !!config.discordWebhookUrl,
      pushoverConfigured: !!config.pushoverApiToken && !!config.pushoverUserKey
    },
    "tcgalert starting"
  );

  do {
    for (const adapter of adapters) {
      await scanner.scanStore(adapter);
    }

    if (!once) {
      await sleep(config.scanIntervalSeconds * 1000);
    }
  } while (!once);
}

process.on("SIGINT", async () => {
  logger.info("SIGINT received, shutting down");
  await prisma.$disconnect();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  logger.info("SIGTERM received, shutting down");
  await prisma.$disconnect();
  process.exit(0);
});

main()
  .catch(async (error) => {
    logger.fatal({ err: error }, "Fatal application error");
    await prisma.$disconnect();
    process.exit(1);
  });

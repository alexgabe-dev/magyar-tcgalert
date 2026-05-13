import { logger } from "../logger.js";
import { ProductRepository } from "../repositories/productRepository.js";
import { EventRepository } from "../repositories/eventRepository.js";
import { ScanRunRepository } from "../repositories/scanRunRepository.js";
import type { StoreAdapter } from "../stores/StoreAdapter.js";
import { diffProduct, hasProductChanged } from "./diffEngine.js";
import { AlertService } from "./alertService.js";

export class Scanner {
  private readonly products = new ProductRepository();
  private readonly events = new EventRepository();
  private readonly scanRuns = new ScanRunRepository();
  private readonly alerts = new AlertService();
  private readonly storesWithCompletedInitialScan = new Set<string>();

  async scanStore(store: StoreAdapter): Promise<void> {
    const run = await this.scanRuns.create(store.id);
    logger.info({ storeId: store.id, scanRunId: run.id }, "Scan started");

    try {
      const scrapedProducts = await store.scan();
      let eventsCreated = 0;
      const suppressPushoverAlerts = !this.storesWithCompletedInitialScan.has(store.id);

      if (suppressPushoverAlerts) {
        logger.info({ storeId: store.id }, "Suppressing Pushover alerts during initial scan");
      }

      for (const scraped of scrapedProducts) {
        const existing = await this.products.findByStoreExternalId(scraped.storeId, scraped.externalId);
        const product = existing
          ? await this.products.updateFromScraped(existing.id, scraped, hasProductChanged(existing, scraped))
          : await this.products.createFromScraped(scraped);

        const changeEvents = diffProduct(existing, scraped, product.id);
        if (changeEvents.length > 0) {
          await this.events.createMany(changeEvents);
          eventsCreated += changeEvents.length;

          for (const event of changeEvents) {
            logger.info(
              { storeId: store.id, eventType: event.eventType, product: scraped.name, oldValue: event.oldValue, newValue: event.newValue },
              "Product change detected"
            );
            await this.alerts.sendAlerts(store, event, { suppressPushover: suppressPushoverAlerts });
          }
        }
      }

      this.storesWithCompletedInitialScan.add(store.id);
      await this.scanRuns.finishSuccess(run.id, scrapedProducts.length, eventsCreated);
      logger.info({ storeId: store.id, scanRunId: run.id, productsFound: scrapedProducts.length, eventsCreated }, "Scan finished");
    } catch (error) {
      logger.error({ err: error, storeId: store.id, scanRunId: run.id }, "Scan failed");
      await this.scanRuns.finishFailure(run.id, error);
    }
  }
}

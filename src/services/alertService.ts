import axios from "axios";
import { config } from "../config.js";
import { logger } from "../logger.js";
import type { ProductChangeEvent } from "../types.js";
import type { StoreAdapter } from "../stores/StoreAdapter.js";
import { ProductEventType, type ProductEventType as ProductEventTypeValue } from "../constants.js";

const eventColors: Record<ProductEventTypeValue, number> = {
  NEW_PRODUCT: 0x2ecc71,
  RESTOCK: 0x1abc9c,
  OUT_OF_STOCK: 0xe74c3c,
  PRICE_CHANGE: 0xf1c40f,
  STOCK_QUANTITY_CHANGE: 0x3498db,
  PRODUCT_UPDATED: 0x95a5a6
};

export class AlertService {
  async sendDiscordAlert(store: StoreAdapter, event: ProductChangeEvent): Promise<void> {
    if (!config.discordWebhookUrl) {
      logger.debug({ storeId: store.id, eventType: event.eventType }, "Discord webhook not configured, skipping alert");
      return;
    }

    if (event.eventType === ProductEventType.NEW_PRODUCT && !config.alertOnNewProducts) {
      return;
    }

    const payload = this.buildDiscordPayload(store, event);
    try {
      await axios.post(config.discordWebhookUrl, payload, {
        timeout: config.requestTimeoutMs,
        headers: { "Content-Type": "application/json", "User-Agent": config.userAgent }
      });
      logger.info({ storeId: store.id, eventType: event.eventType, product: event.product.name }, "Discord alert sent");
    } catch (error) {
      logger.error({ err: error, storeId: store.id, eventType: event.eventType }, "Failed to send Discord alert");
    }
  }

  buildDiscordPayload(store: StoreAdapter, event: ProductChangeEvent): Record<string, unknown> {
    const product = event.product;
    const fields = [
      { name: "Bolt", value: store.name, inline: true },
      { name: "Esemény", value: event.eventType, inline: true },
      { name: "Ár", value: product.price !== null ? `${product.price.toLocaleString("hu-HU")} ${product.currency ?? ""}` : "Ismeretlen", inline: true },
      { name: "Régi érték", value: formatJson(event.oldValue), inline: false },
      { name: "Új érték", value: formatJson(event.newValue), inline: false }
    ];

    return {
      embeds: [
        {
          title: product.name,
          url: product.url,
          color: eventColors[event.eventType],
          timestamp: product.scrapedAt.toISOString(),
          fields,
          image: product.imageUrl ? { url: product.imageUrl } : undefined,
          footer: { text: "tcgalert" }
        }
      ]
    };
  }
}

function formatJson(value: Record<string, unknown> | null): string {
  if (!value) return "-";
  return `\`\`\`json\n${JSON.stringify(value, null, 2).slice(0, 900)}\n\`\`\``;
}

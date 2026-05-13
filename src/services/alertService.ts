import axios from "axios";
import { config } from "../config.js";
import { logger } from "../logger.js";
import type { ProductChangeEvent } from "../types.js";
import type { StoreAdapter } from "../stores/StoreAdapter.js";
import { ProductEventType, type ProductEventType as ProductEventTypeValue } from "../constants.js";

interface AlertOptions {
  suppressPushover?: boolean;
}

const eventColors: Record<ProductEventTypeValue, number> = {
  NEW_PRODUCT: 0x2ecc71,
  RESTOCK: 0x1abc9c,
  OUT_OF_STOCK: 0xe74c3c,
  PRICE_CHANGE: 0xf1c40f,
  STOCK_QUANTITY_CHANGE: 0x3498db,
  PRODUCT_UPDATED: 0x95a5a6
};

const eventLabels: Record<ProductEventTypeValue, string> = {
  NEW_PRODUCT: "Új termék",
  RESTOCK: "Újra készleten",
  OUT_OF_STOCK: "Elfogyott",
  PRICE_CHANGE: "Árváltozás",
  STOCK_QUANTITY_CHANGE: "Készletváltozás",
  PRODUCT_UPDATED: "Termékfrissítés"
};

export class AlertService {
  async sendAlerts(store: StoreAdapter, event: ProductChangeEvent, options: AlertOptions = {}): Promise<void> {
    await Promise.all([this.sendDiscordAlert(store, event), this.sendPushoverAlert(store, event, options)]);
  }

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

  async sendPushoverAlert(store: StoreAdapter, event: ProductChangeEvent, options: AlertOptions = {}): Promise<void> {
    if (!config.pushoverApiToken || !config.pushoverUserKey) {
      logger.debug({ storeId: store.id, eventType: event.eventType }, "Pushover not configured, skipping alert");
      return;
    }

    if (options.suppressPushover) {
      logger.debug({ storeId: store.id, eventType: event.eventType }, "Pushover suppressed for this scan, skipping alert");
      return;
    }

    if (event.eventType === ProductEventType.NEW_PRODUCT && !config.alertOnNewProducts) {
      return;
    }

    const product = event.product;
    const message = buildPushoverMessage(store, event);

    const payload = new URLSearchParams({
      token: config.pushoverApiToken,
      user: config.pushoverUserKey,
      title: truncate(`tcgalert - ${eventLabels[event.eventType]}`, 250),
      message,
      url: product.url ?? "",
      url_title: `Megnyitás: ${store.name}`,
      html: "1",
      priority: "0"
    });

    if (!product.url) {
      payload.delete("url");
    }

    try {
      await axios.post("https://api.pushover.net/1/messages.json", payload.toString(), {
        timeout: config.requestTimeoutMs,
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": config.userAgent }
      });
      logger.info({ storeId: store.id, eventType: event.eventType, product: product.name }, "Pushover alert sent");
    } catch (error) {
      logger.error({ err: error, storeId: store.id, eventType: event.eventType }, "Failed to send Pushover alert");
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

function buildPushoverMessage(store: StoreAdapter, event: ProductChangeEvent): string {
  const product = event.product;
  const lines = [
    `<b>${escapeHtml(product.name)}</b>`,
    `${escapeHtml(store.name)} - ${escapeHtml(eventLabels[event.eventType])}`,
    "",
    `<b>Változás</b>`,
    escapeHtml(formatChange(event)),
    "",
    `<b>Jelenlegi állapot</b>`,
    `Ár: ${escapeHtml(formatPrice(product.price, product.currency))}`,
    `Státusz: ${escapeHtml(formatAvailability(product.availabilityStatus))}`,
    `Készlet: ${escapeHtml(formatStock(product.stockQuantity))}`
  ];

  return lines.join("\n");
}

function formatChange(event: ProductChangeEvent): string {
  if (event.eventType === ProductEventType.NEW_PRODUCT) {
    return "Új termék került a figyelőbe.";
  }

  const field = firstChangedField(event);
  if (!field) {
    return "A termék adatai frissültek.";
  }

  const oldValue = event.oldValue?.[field];
  const newValue = event.newValue?.[field];
  return `${formatFieldName(field)}: ${formatFieldValue(field, oldValue, event.product.currency)} -> ${formatFieldValue(field, newValue, event.product.currency)}`;
}

function firstChangedField(event: ProductChangeEvent): string | null {
  return Object.keys(event.newValue ?? event.oldValue ?? {}).at(0) ?? null;
}

function formatFieldName(field: string): string {
  const labels: Record<string, string> = {
    availabilityStatus: "Státusz",
    price: "Ár",
    stockQuantity: "Készlet",
    rawHtmlHash: "Oldal tartalma"
  };
  return labels[field] ?? field;
}

function formatFieldValue(field: string, value: unknown, currency: string | null): string {
  if (field === "price" && typeof value === "number") {
    return formatPrice(value, currency);
  }
  if (field === "stockQuantity") {
    return typeof value === "number" ? formatStock(value) : "Ismeretlen";
  }
  if (field === "availabilityStatus" && typeof value === "string") {
    return formatAvailability(value);
  }
  if (value === null || value === undefined) return "Ismeretlen";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function formatPrice(price: number | null, currency: string | null): string {
  if (price === null) return "Ismeretlen";
  return `${price.toLocaleString("hu-HU")} ${currency ?? "HUF"}`.trim();
}

function formatStock(stockQuantity: number | null): string {
  return stockQuantity === null ? "Ismeretlen" : `${stockQuantity.toLocaleString("hu-HU")} db`;
}

function formatAvailability(status: string): string {
  const labels: Record<string, string> = {
    IN_STOCK: "Készleten",
    OUT_OF_STOCK: "Elfogyott",
    UNKNOWN: "Ismeretlen"
  };
  return labels[status] ?? status;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength - 3)}...`;
}

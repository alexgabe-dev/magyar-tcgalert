import assert from "node:assert/strict";
import { test } from "node:test";
import axios from "axios";
import { config } from "../src/config.js";
import { AlertService } from "../src/services/alertService.js";
import type { StoreAdapter } from "../src/stores/StoreAdapter.js";
import type { ProductChangeEvent } from "../src/types.js";
import { ProductEventType } from "../src/constants.js";

test("Pushover alert is sent with expected payload", async () => {
  const originalPost = axios.post;
  const called: { url?: string; data?: string; headers?: Record<string, string> } = {};

  config.pushoverApiToken = "test-token";
  config.pushoverUserKey = "test-user";
  config.alertOnNewProducts = true;
  config.requestTimeoutMs = 5000;
  config.userAgent = "tcgalert-test-agent";

  try {
    axios.post = async (url, data, options) => {
      called.url = url as string;
      called.data = typeof data === "string" ? data : data.toString();
      called.headers = (options as any)?.headers;
      return { status: 200, data: {} };
    };

    await new AlertService().sendPushoverAlert(testStore, priceChangeEvent);

    assert.strictEqual(called.url, "https://api.pushover.net/1/messages.json");
    assert.strictEqual(called.headers?.["Content-Type"], "application/x-www-form-urlencoded");
    assert.strictEqual(called.headers?.["User-Agent"], "tcgalert-test-agent");

    const params = new URLSearchParams(called.data);
    assert.strictEqual(params.get("token"), "test-token");
    assert.strictEqual(params.get("user"), "test-user");
    assert.strictEqual(params.get("title"), "tcgalert - Árváltozás");
    assert.strictEqual(params.get("url"), "https://example.com/product");
    assert.strictEqual(params.get("url_title"), "Megnyitás: TCGbolt");
    assert.strictEqual(params.get("html"), "1");

    const message = params.get("message");
    assert.ok(message, "Pushover message should be present");
    assert.ok(message.includes("<b>Test Product</b>"));
    assert.ok(message.includes("TCGbolt - Árváltozás"));
    assert.ok(message.includes("<b>Változás</b>"));
    assert.ok(message.includes("Ár: 2990 HUF -&gt; 3190 HUF"));
    assert.ok(message.includes("<b>Jelenlegi állapot</b>"));
    assert.ok(message.includes("Státusz: Készleten"));
    assert.ok(message.includes("Készlet: 5 db"));
  } finally {
    axios.post = originalPost;
  }
});

test("Pushover alert can be suppressed for initial scan", async () => {
  const originalPost = axios.post;
  let called = false;

  config.pushoverApiToken = "test-token";
  config.pushoverUserKey = "test-user";

  try {
    axios.post = async () => {
      called = true;
      return { status: 200, data: {} };
    };

    await new AlertService().sendPushoverAlert(testStore, priceChangeEvent, { suppressPushover: true });

    assert.strictEqual(called, false);
  } finally {
    axios.post = originalPost;
  }
});

const testStore: StoreAdapter = {
  id: "tcgbolt",
  name: "TCGbolt",
  baseUrl: "https://tcgbolt.hu",
  async scan() {
    return [];
  }
};

const priceChangeEvent: ProductChangeEvent = {
  productId: "1",
  storeId: "tcgbolt",
  eventType: ProductEventType.PRICE_CHANGE,
  oldValue: { price: 2990 },
  newValue: { price: 3190 },
  product: {
    storeId: "tcgbolt",
    externalId: "test-product",
    name: "Test Product",
    url: "https://example.com/product",
    price: 3190,
    currency: "HUF",
    imageUrl: "https://example.com/image.png",
    availabilityStatus: "IN_STOCK",
    stockQuantity: 5,
    category: "Pokemon",
    rawHtmlHash: "hash",
    scrapedAt: new Date("2026-05-13T12:00:00Z")
  }
};

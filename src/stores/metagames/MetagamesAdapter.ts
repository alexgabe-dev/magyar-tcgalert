import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import { AvailabilityStatus, type AvailabilityStatus as AvailabilityStatusType } from "../../constants.js";
import { logger } from "../../logger.js";
import {
  absoluteUrl,
  normalizeWhitespace,
  parseHungarianForint,
  stableExternalIdFromUrl
} from "../../services/productNormalizer.js";
import type { ScrapedProduct } from "../../types.js";
import { sha256 } from "../../utils/hash.js";
import { HttpClient } from "../../utils/httpClient.js";
import type { StoreAdapter } from "../StoreAdapter.js";

export class MetagamesAdapter implements StoreAdapter {
  readonly id = "metagames";
  readonly name = "Metagames";
  readonly baseUrl = "https://www.metagames.hu/";
  private readonly pokemonCategoryUrl = "https://www.metagames.hu/gyujtogetos-kartyajatekok/pokemon-tcg";
  private readonly http = new HttpClient(this.id, this.baseUrl);

  async scan(): Promise<ScrapedProduct[]> {
    const products = new Map<string, ScrapedProduct>();
    const seenPageUrls = new Set<string>();
    let nextUrl: string | null = this.pokemonCategoryUrl;
    let page = 1;

    while (nextUrl) {
      if (seenPageUrls.has(nextUrl)) {
        logger.warn({ storeId: this.id, url: nextUrl }, "Stopping pagination because the next page was already fetched");
        break;
      }
      seenPageUrls.add(nextUrl);

      logger.info({ storeId: this.id, page, url: nextUrl }, "Fetching Metagames category page");
      const html = await this.http.getText(nextUrl);
      const $ = cheerio.load(html);

      for (const element of $(".webshop-list-item").toArray()) {
        const product = this.parseProductCard($, element);
        if (product) products.set(product.externalId, product);
      }

      nextUrl = absoluteUrl($("a[title*='következő'], a[title*='kovetkezo']").first().attr("href"), this.baseUrl);
      page += 1;

      if (page > 35) {
        logger.warn({ storeId: this.id }, "Stopping pagination after 35 pages to avoid runaway crawling");
        break;
      }
    }

    return [...products.values()];
  }

  private parseProductCard($: cheerio.CheerioAPI, element: AnyNode): ScrapedProduct | null {
    const card = $(element);
    const link = card.find(".webshop-list-item-name a[href]").first();
    const url = absoluteUrl(link.attr("href"), this.baseUrl);
    if (!url) return null;

    const name = normalizeWhitespace(link.text());
    if (!name) return null;

    const text = normalizeWhitespace(card.text()).toLowerCase();
    const image = card.find(".product-list-image img").first();
    const parsedProduct = {
      storeId: this.id,
      externalId: stableExternalIdFromUrl(url),
      name,
      url,
      price: parseHungarianForint(card.find("h5").first().text() || card.text()),
      currency: "HUF",
      imageUrl: absoluteUrl(image.attr("src"), this.baseUrl),
      availabilityStatus: this.parseAvailability(text),
      stockQuantity: null,
      category: "Pokémon TCG",
      rawHtmlHash: "",
      scrapedAt: new Date()
    };

    parsedProduct.rawHtmlHash = buildStableHash(parsedProduct);
    return parsedProduct;
  }

  private parseAvailability(text: string): AvailabilityStatusType {
    if (text.includes("nincs készleten") || text.includes("készletértesítő")) return AvailabilityStatus.OUT_OF_STOCK;
    if (text.includes("készleten") || text.includes("előrendelhető") || text.includes("kosárba")) return AvailabilityStatus.IN_STOCK;
    return AvailabilityStatus.UNKNOWN;
  }
}

function buildStableHash(product: Omit<ScrapedProduct, "rawHtmlHash" | "scrapedAt">): string {
  return sha256(
    JSON.stringify({
      externalId: product.externalId,
      name: product.name,
      url: product.url,
      price: product.price,
      currency: product.currency,
      imageUrl: product.imageUrl,
      availabilityStatus: product.availabilityStatus,
      stockQuantity: product.stockQuantity,
      category: product.category
    })
  );
}

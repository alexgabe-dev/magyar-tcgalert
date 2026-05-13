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

export class PottyoszebraAdapter implements StoreAdapter {
  readonly id = "pottyoszebra";
  readonly name = "Pöttyös Zebra";
  readonly baseUrl = "https://pottyoszebra.hu/";
  private readonly pokemonCategoryUrl = "https://pottyoszebra.hu/termekkategoria/gyujtogetos-kartyajatekok-tcg/pokemon-trading-card-game-tcg/";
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

      logger.info({ storeId: this.id, page, url: nextUrl }, "Fetching Pöttyös Zebra category page");
      const html = await this.http.getText(nextUrl);
      const $ = cheerio.load(html);

      for (const element of $("ul.products li.product, li.product").toArray()) {
        const product = this.parseProductCard($, element);
        if (product) products.set(product.externalId, product);
      }

      nextUrl = absoluteUrl($("link[rel='next'], a.next, a.next.page-numbers").first().attr("href"), this.baseUrl);
      page += 1;

      if (page > 30) {
        logger.warn({ storeId: this.id }, "Stopping pagination after 30 pages to avoid runaway crawling");
        break;
      }
    }

    return [...products.values()];
  }

  private parseProductCard($: cheerio.CheerioAPI, element: AnyNode): ScrapedProduct | null {
    const card = $(element);
    const link = card.find("a.woocommerce-LoopProduct-link, a.woocommerce-loop-product__link, a[href*='/termek/']").first();
    const url = absoluteUrl(link.attr("href"), this.baseUrl);
    if (!url) return null;

    const name = normalizeWhitespace(card.find(".woocommerce-loop-product__title, h2, h3").first().text() || link.attr("aria-label") || "");
    if (!name) return null;

    const image = card.find("img").first();
    const srcSetFirst = image.attr("srcset")?.split(",").at(0)?.trim().split(/\s+/).at(0);
    const parsedProduct = {
      storeId: this.id,
      externalId: stableExternalIdFromUrl(url),
      name,
      url,
      price: parseHungarianForint(card.find(".price").text() || card.text()),
      currency: "HUF",
      imageUrl: absoluteUrl(image.attr("data-src") ?? image.attr("src") ?? srcSetFirst, this.baseUrl),
      availabilityStatus: this.parseAvailability((card.attr("class") ?? "").toLowerCase(), normalizeWhitespace(card.text()).toLowerCase()),
      stockQuantity: null,
      category: "Pokémon TCG",
      rawHtmlHash: "",
      scrapedAt: new Date()
    };

    parsedProduct.rawHtmlHash = buildStableHash(parsedProduct);
    return parsedProduct;
  }

  private parseAvailability(classes: string, text: string): AvailabilityStatusType {
    if (classes.includes("outofstock") || text.includes("elfogyott") || text.includes("nincs készleten")) return AvailabilityStatus.OUT_OF_STOCK;
    if (classes.includes("instock") || text.includes("kosárba")) return AvailabilityStatus.IN_STOCK;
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

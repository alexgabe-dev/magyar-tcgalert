import { execFile } from "node:child_process";
import { promisify } from "node:util";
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
import type { StoreAdapter } from "../StoreAdapter.js";

const execFileAsync = promisify(execFile);

export class CardempireAdapter implements StoreAdapter {
  readonly id = "cardempire";
  readonly name = "Card Empire";
  readonly baseUrl = "https://www.cardempire.hu/";
  private readonly pokemonCategoryUrl = "https://www.cardempire.hu/product-category/pokemon/";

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

      logger.info({ storeId: this.id, page, url: nextUrl }, "Fetching Card Empire category page");
      const html = await this.getText(nextUrl);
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

  private async getText(url: string): Promise<string> {
    const curl = process.platform === "win32" ? "curl.exe" : "curl";
    try {
      const { stdout } = await execFileAsync(
        curl,
        [
          "-L",
          "--fail",
          "--silent",
          "--show-error",
          "--max-time",
          "20",
          "-A",
          "tcgalert/1.0 (+https://example.com/contact)",
          "-H",
          "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "-H",
          "Accept-Language: hu-HU,hu;q=0.9,en;q=0.7",
          url
        ],
        { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
      );
      return stdout;
    } catch (error) {
      logger.warn({ err: serializeProcessError(error), storeId: this.id, url }, "Card Empire curl request failed");
      throw error;
    }
  }

  private parseProductCard($: cheerio.CheerioAPI, element: AnyNode): ScrapedProduct | null {
    const card = $(element);
    const link = card.find("a.woocommerce-LoopProduct-link, a.woocommerce-loop-product__link, a[href*='/product/']").first();
    const url = absoluteUrl(link.attr("href"), this.baseUrl);
    if (!url) return null;

    const name = normalizeWhitespace(card.find(".woocommerce-loop-product__title, h2, h3").first().text() || link.attr("aria-label") || "");
    if (!name) return null;

    const image = card.find("img").first();
    const srcSetFirst = image.attr("data-lazy-srcset")?.split(",").at(0)?.trim().split(/\s+/).at(0) ?? image.attr("srcset")?.split(",").at(0)?.trim().split(/\s+/).at(0);
    const parsedProduct = {
      storeId: this.id,
      externalId: stableExternalIdFromUrl(url),
      name,
      url,
      price: parseHungarianForint(card.find(".price").text() || card.text()),
      currency: "HUF",
      imageUrl: absoluteUrl(image.attr("data-lazy-src") ?? image.attr("data-src") ?? image.attr("src") ?? srcSetFirst, this.baseUrl),
      availabilityStatus: this.parseAvailability((card.attr("class") ?? "").toLowerCase(), normalizeWhitespace(card.text()).toLowerCase()),
      stockQuantity: null,
      category: "Pokémon",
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

function serializeProcessError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message
    };
  }

  return { message: String(error) };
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

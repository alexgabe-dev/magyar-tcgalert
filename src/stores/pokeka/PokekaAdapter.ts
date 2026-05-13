import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import { AvailabilityStatus, type AvailabilityStatus as AvailabilityStatusType } from "../../constants.js";
import { logger } from "../../logger.js";
import { absoluteUrl, normalizeWhitespace, stableExternalIdFromUrl } from "../../services/productNormalizer.js";
import type { ScrapedProduct } from "../../types.js";
import { sha256 } from "../../utils/hash.js";
import { HttpClient } from "../../utils/httpClient.js";
import type { StoreAdapter } from "../StoreAdapter.js";

export class PokekaAdapter implements StoreAdapter {
  readonly id = "pokeka";
  readonly name = "Pokéka";
  readonly baseUrl = "https://pokeka.hu/";
  private readonly pokemonCategoryUrl = "https://pokeka.hu/collections/angol-termekek";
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

      logger.info({ storeId: this.id, page, url: nextUrl }, "Fetching Pokéka category page");
      const html = await this.http.getText(nextUrl);
      const $ = cheerio.load(html);

      for (const element of $("#product-grid li.grid__item").toArray()) {
        const product = this.parseProductCard($, element);
        if (product) products.set(product.externalId, product);
      }

      nextUrl = absoluteUrl($("a.pagination__item--prev[aria-label*='Következő'], a[aria-label*='Következő oldal']").first().attr("href"), this.baseUrl);
      page += 1;

      if (page > 20) {
        logger.warn({ storeId: this.id }, "Stopping pagination after 20 pages to avoid runaway crawling");
        break;
      }
    }

    return [...products.values()];
  }

  private parseProductCard($: cheerio.CheerioAPI, element: AnyNode): ScrapedProduct | null {
    const card = $(element);
    const link = card.find(".card__heading a[href]").last();
    const url = absoluteUrl(link.attr("href"), this.baseUrl);
    if (!url) return null;

    const name = normalizeWhitespace(link.text() || card.find("img").first().attr("alt") || "");
    if (!name) return null;

    const image = card.find("img").first();
    const srcSetFirst = image.attr("srcset")?.split(",").at(0)?.trim().split(/\s+/).at(0);
    const parsedProduct = {
      storeId: this.id,
      externalId: stableExternalIdFromUrl(url),
      name,
      url,
      price: parseShopifyForint(card.find(".price").text() || card.text()),
      currency: "HUF",
      imageUrl: absoluteUrl(image.attr("src") ?? srcSetFirst, this.baseUrl),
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
    if (classes.includes("sold-out") || text.includes("elfogyott")) return AvailabilityStatus.OUT_OF_STOCK;
    return AvailabilityStatus.IN_STOCK;
  }
}

function parseShopifyForint(input: string): number | null {
  const matches = [...input.matchAll(/(\d[\d\s.,]*)(?:Ft|HUF)/gi)];
  const last = matches.at(-1)?.[1];
  if (!last) return null;
  const withoutDecimal = last.trim().replace(/[,.]00$/, "");
  const normalized = withoutDecimal.replace(/[.,\s]/g, "");
  const parsed = Number.parseInt(normalized, 10);
  return Number.isFinite(parsed) ? parsed : null;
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

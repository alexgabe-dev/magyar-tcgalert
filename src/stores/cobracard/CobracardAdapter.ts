import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import { config } from "../../config.js";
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
import { selectors } from "./selectors.js";

export class CobracardAdapter implements StoreAdapter {
  readonly id = "cobracard";
  readonly name = "CobraCard";
  readonly baseUrl = "https://cobracard.hu/";
  private readonly pokemonCategoryUrl = "https://cobracard.hu/kartya-kateg%C3%B3ria/non-sport-kartya-dobozok/pokemon/";
  private readonly http = new HttpClient(this.id, this.baseUrl);

  async scan(): Promise<ScrapedProduct[]> {
    const products = new Map<string, ScrapedProduct>();
    let nextUrl: string | null = this.pokemonCategoryUrl;
    let page = 1;

    while (nextUrl) {
      logger.info({ storeId: this.id, page, url: nextUrl }, "Fetching CobraCard category page");
      const html = await this.http.getText(nextUrl);
      const $ = cheerio.load(html);

      for (const element of $(selectors.productCard).toArray()) {
        const product = this.parseProductCard($, element);
        if (!product) continue;

        const shouldFetchDetail =
          config.cobracardScanDetailPages && product.availabilityStatus === AvailabilityStatus.IN_STOCK;
        const enrichedProduct = shouldFetchDetail ? await this.enrichFromProductPage(product) : product;
        products.set(enrichedProduct.externalId, enrichedProduct);
      }

      const nextHref = $(selectors.nextPage).first().attr("href");
      nextUrl = absoluteUrl(nextHref, this.baseUrl);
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
    const link = card.find(selectors.productLink).first();
    const url = absoluteUrl(link.attr("href") ?? card.find("a").first().attr("href"), this.baseUrl);
    if (!url) return null;

    const name = normalizeWhitespace(card.find(selectors.title).first().text() || link.attr("aria-label") || "");
    if (!name) return null;

    const classes = (card.attr("class") ?? "").toLowerCase();
    const text = normalizeWhitespace(card.text()).toLowerCase();
    const image = card.find(selectors.image).first();
    const srcSetFirst = image.attr("srcset")?.split(",").at(0)?.trim().split(/\s+/).at(0);
    const imageUrl = absoluteUrl(image.attr("data-src") ?? image.attr("src") ?? srcSetFirst, this.baseUrl);

    const parsedProduct = {
      storeId: this.id,
      externalId: stableExternalIdFromUrl(url),
      name,
      url,
      price: parseHungarianForint(card.find(selectors.price).text() || card.text()),
      currency: "HUF",
      imageUrl,
      availabilityStatus: this.parseAvailability(classes, text, card.find(selectors.addToCart).length > 0),
      stockQuantity: null,
      category: "Pokemon",
      rawHtmlHash: "",
      scrapedAt: new Date()
    };
    parsedProduct.rawHtmlHash = buildStableHash(parsedProduct);
    return parsedProduct;
  }

  private async enrichFromProductPage(product: ScrapedProduct): Promise<ScrapedProduct> {
    try {
      logger.debug({ storeId: this.id, product: product.name, url: product.url }, "Fetching CobraCard product detail page");
      const html = await this.http.getText(product.url);
      const $ = cheerio.load(html);
      const productRoot = $(selectors.detailProduct).first();
      const stockText = normalizeWhitespace($(selectors.detailStock).first().text());
      const rootClasses = (productRoot.attr("class") ?? "").toLowerCase();
      const enrichedProduct = {
        ...product,
        availabilityStatus: this.parseDetailAvailability(rootClasses, stockText),
        stockQuantity: parseStockQuantity(stockText),
        rawHtmlHash: ""
      };
      enrichedProduct.rawHtmlHash = buildStableHash(enrichedProduct);
      return enrichedProduct;
    } catch (error) {
      logger.warn({ err: error, storeId: this.id, product: product.name, url: product.url }, "Product detail fetch failed, using category data");
      return product;
    }
  }

  private parseAvailability(classes: string, text: string, hasAddToCartButton: boolean): AvailabilityStatusType {
    if (classes.includes("outofstock") || text.includes("elfogyott") || text.includes("out of stock")) {
      return AvailabilityStatus.OUT_OF_STOCK;
    }
    if (classes.includes("instock") || hasAddToCartButton || text.includes("kosárba teszem")) {
      return AvailabilityStatus.IN_STOCK;
    }
    return AvailabilityStatus.UNKNOWN;
  }

  private parseDetailAvailability(classes: string, stockText: string): AvailabilityStatusType {
    const normalizedStock = stockText.toLowerCase();
    if (classes.includes("outofstock") || normalizedStock.includes("elfogyott") || normalizedStock.includes("out of stock")) {
      return AvailabilityStatus.OUT_OF_STOCK;
    }
    if (classes.includes("instock") || normalizedStock.includes("készleten")) {
      return AvailabilityStatus.IN_STOCK;
    }
    return AvailabilityStatus.UNKNOWN;
  }
}

function parseStockQuantity(stockText: string): number | null {
  const match = stockText.match(/(\d+)\s*készleten/i);
  if (!match?.[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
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

import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import { HttpClient } from "../../utils/httpClient.js";
import { sha256 } from "../../utils/hash.js";
import type { ScrapedProduct } from "../../types.js";
import {
  absoluteUrl,
  normalizeWhitespace,
  parseHungarianForint,
  stableExternalIdFromUrl
} from "../../services/productNormalizer.js";
import type { StoreAdapter } from "../StoreAdapter.js";
import { selectors } from "./selectors.js";
import { logger } from "../../logger.js";
import { AvailabilityStatus, type AvailabilityStatus as AvailabilityStatusType } from "../../constants.js";
import { config } from "../../config.js";

export class TcgboltAdapter implements StoreAdapter {
  readonly id = "tcgbolt";
  readonly name = "TCGbolt";
  readonly baseUrl = "https://tcgbolt.hu/";
  private readonly pokemonCategoryUrl = "https://tcgbolt.hu/termekkategoria/pokemon/";
  private readonly http = new HttpClient(this.id, this.baseUrl);

  async scan(): Promise<ScrapedProduct[]> {
    const products = new Map<string, ScrapedProduct>();
    let nextUrl: string | null = this.pokemonCategoryUrl;
    let page = 1;

    while (nextUrl) {
      logger.info({ storeId: this.id, page, url: nextUrl }, "Fetching TCGbolt category page");
      const html = await this.http.getText(nextUrl);
      const $ = cheerio.load(html);

      for (const element of $(selectors.productCard).toArray()) {
        const product = this.parseProductCard($, element);
        if (product) {
          const enrichedProduct = config.tcgboltScanDetailPages ? await this.enrichFromProductPage(product) : product;
          products.set(enrichedProduct.externalId, enrichedProduct);
        }
      }

      const nextHref = $(selectors.nextPage).first().attr("href");
      nextUrl = absoluteUrl(nextHref, this.baseUrl);
      page += 1;

      if (page > 20) {
        logger.warn({ storeId: this.id }, "Stopping pagination after 20 pages to avoid runaway crawling");
        break;
      }
    }

    return [...products.values()];
  }

  private async enrichFromProductPage(product: ScrapedProduct): Promise<ScrapedProduct> {
    try {
      logger.debug({ storeId: this.id, product: product.name, url: product.url }, "Fetching TCGbolt product detail page");
      const html = await this.http.getText(product.url);
      const $ = cheerio.load(html);
      const productRoot = $(selectors.detailProduct).first();
      const summary = $(selectors.detailSummary).first();
      const stockText = normalizeWhitespace($(selectors.detailStock).first().text());
      const rootClasses = (productRoot.attr("class") ?? "").toLowerCase();
      const summaryHtml = summary.length > 0 ? $.html(summary) : html;
      const detailAvailability = this.parseDetailAvailability(rootClasses, stockText);

      return {
        ...product,
        availabilityStatus: detailAvailability,
        stockQuantity: parseStockQuantity(stockText),
        rawHtmlHash: sha256(`${product.rawHtmlHash}:${summaryHtml}`)
      };
    } catch (error) {
      logger.warn({ err: error, storeId: this.id, product: product.name, url: product.url }, "Product detail fetch failed, using category data");
      return product;
    }
  }

  private parseProductCard($: cheerio.CheerioAPI, element: AnyNode): ScrapedProduct | null {
    const card = $(element);
    const link = card.find(selectors.productLink).first();
    const url = absoluteUrl(link.attr("href"), this.baseUrl);
    if (!url) return null;

    const name = normalizeWhitespace(card.find(selectors.title).first().text() || link.attr("aria-label") || "");
    if (!name) return null;

    const cardHtml = $.html(card);
    const classes = (card.attr("class") ?? "").toLowerCase();
    const text = normalizeWhitespace(card.text()).toLowerCase();
    const priceText = card.find(selectors.price).text() || card.text();
    const image = card.find(selectors.image).first();
    const srcSetFirst = image.attr("srcset")?.split(",").at(0)?.trim().split(/\s+/).at(0);
    const imageUrl = absoluteUrl(image.attr("data-src") ?? image.attr("src") ?? srcSetFirst, this.baseUrl);

    return {
      storeId: this.id,
      externalId: stableExternalIdFromUrl(url),
      name,
      url,
      price: parseHungarianForint(priceText),
      currency: "HUF",
      imageUrl,
      availabilityStatus: this.parseAvailability(classes, text, card.find(selectors.addToCart).length > 0),
      stockQuantity: null,
      category: "Pokémon",
      rawHtmlHash: sha256(cardHtml),
      scrapedAt: new Date()
    };
  }

  private parseAvailability(classes: string, text: string, hasAddToCartButton: boolean): AvailabilityStatusType {
    if (classes.includes("outofstock") || text.includes("elfogyott")) {
      return AvailabilityStatus.OUT_OF_STOCK;
    }
    if (hasAddToCartButton || text.includes("kosárba teszem")) {
      return AvailabilityStatus.IN_STOCK;
    }
    if (text.includes("tovább olvasom")) {
      return AvailabilityStatus.OUT_OF_STOCK;
    }
    return AvailabilityStatus.UNKNOWN;
  }

  private parseDetailAvailability(classes: string, stockText: string): AvailabilityStatusType {
    const normalizedStock = stockText.toLowerCase();
    if (classes.includes("outofstock") || normalizedStock.includes("elfogyott")) {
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

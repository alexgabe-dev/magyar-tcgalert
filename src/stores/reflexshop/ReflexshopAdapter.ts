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

export class ReflexshopAdapter implements StoreAdapter {
  readonly id = "reflexshop";
  readonly name = "Reflexshop";
  readonly baseUrl = "https://reflexshop.hu/";
  private readonly pokemonCategoryUrl = "https://reflexshop.hu/Tarsasjatekok/Gyujtoi-kartyak/Pokemon";
  private readonly http = new HttpClient(this.id, this.baseUrl);

  async scan(): Promise<ScrapedProduct[]> {
    const products = new Map<string, ScrapedProduct>();
    let nextUrl: string | null = this.pokemonCategoryUrl;
    let page = 1;

    while (nextUrl) {
      logger.info({ storeId: this.id, page, url: nextUrl }, "Fetching Reflexshop category page");
      const html = await this.http.getText(nextUrl);
      const $ = cheerio.load(html);

      for (const element of $(selectors.productCard).toArray()) {
        const product = this.parseProductCard($, element);
        if (!product) continue;

        const shouldFetchDetail =
          config.reflexshopScanDetailPages && product.availabilityStatus !== AvailabilityStatus.OUT_OF_STOCK;
        const enrichedProduct = shouldFetchDetail ? await this.enrichFromProductPage(product) : product;
        products.set(enrichedProduct.externalId, enrichedProduct);
      }

      const nextHref = $(selectors.nextPage).first().attr("href");
      nextUrl = absoluteUrl(normalizeHref(nextHref), this.baseUrl);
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
    const url = absoluteUrl(normalizeHref(link.attr("href")), this.baseUrl);
    if (!url) return null;

    const name = normalizeWhitespace(
      card.find(selectors.title).first().text() ||
        link.attr("title") ||
        card.find(selectors.image).first().attr("alt") ||
        ""
    );
    if (!name) return null;

    const image = card.find(selectors.image).first();
    const srcSetFirst = image.attr("data-srcset")?.split(",").at(0)?.trim().split(/\s+/).at(0);
    const imageUrl = absoluteUrl(
      image.attr("data-src") ?? image.attr("data-src-orig") ?? srcSetFirst ?? image.attr("src"),
      this.baseUrl
    );
    const stockText = normalizeWhitespace(card.find(selectors.stock).first().text());
    const classes = (card.attr("class") ?? "").toLowerCase();
    const hasAddToCartButton = card.find(selectors.addToCart).length > 0;
    const parsedProduct = {
      storeId: this.id,
      externalId: stableExternalIdFromUrl(url),
      name,
      url,
      price: parseHungarianForint(card.find(selectors.price).text() || card.text()),
      currency: "HUF",
      imageUrl,
      availabilityStatus: this.parseAvailability(classes, stockText, hasAddToCartButton),
      stockQuantity: parseStockQuantity(card),
      category: "Pokémon",
      rawHtmlHash: "",
      scrapedAt: new Date()
    };

    parsedProduct.rawHtmlHash = buildStableHash(parsedProduct);
    return parsedProduct;
  }

  private async enrichFromProductPage(product: ScrapedProduct): Promise<ScrapedProduct> {
    try {
      logger.debug({ storeId: this.id, product: product.name, url: product.url }, "Fetching Reflexshop product detail page");
      const html = await this.http.getText(product.url);
      const $ = cheerio.load(html);
      const detailProduct = $(selectors.detailProduct).first();
      const stockText = normalizeWhitespace(detailProduct.find(selectors.detailStock).first().text());
      const classes = (detailProduct.attr("class") ?? "").toLowerCase();
      const price = parseHungarianForint(detailProduct.find(selectors.detailPrice).first().text()) ?? product.price;
      const enrichedProduct = {
        ...product,
        price,
        availabilityStatus: this.parseAvailability(classes, stockText, detailProduct.find(selectors.addToCart).length > 0),
        stockQuantity: parseStockQuantity(detailProduct) ?? product.stockQuantity,
        rawHtmlHash: ""
      };

      enrichedProduct.rawHtmlHash = buildStableHash(enrichedProduct);
      return enrichedProduct;
    } catch (error) {
      logger.warn({ err: error, storeId: this.id, product: product.name, url: product.url }, "Product detail fetch failed, using category data");
      return product;
    }
  }

  private parseAvailability(classes: string, stockText: string, hasAddToCartButton: boolean): AvailabilityStatusType {
    const normalizedStock = normalizeWhitespace(stockText).toLowerCase();
    if (
      classes.includes("not-orderable") ||
      normalizedStock.includes("nem rendelhető") ||
      normalizedStock.includes("elfogyott") ||
      normalizedStock.includes("nincs készleten")
    ) {
      return AvailabilityStatus.OUT_OF_STOCK;
    }
    if (normalizedStock.includes("raktáron") || hasAddToCartButton) {
      return AvailabilityStatus.IN_STOCK;
    }
    return AvailabilityStatus.UNKNOWN;
  }
}

function normalizeHref(href: string | undefined): string | undefined {
  return href?.trim();
}

function parseStockQuantity(scope: cheerio.Cheerio<AnyNode>): number | null {
  const max = scope.find("input.page_qty_input").first().attr("data-max");
  if (!max) return null;
  const parsed = Number.parseInt(max, 10);
  if (!Number.isFinite(parsed) || parsed >= 10) return null;
  return parsed;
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

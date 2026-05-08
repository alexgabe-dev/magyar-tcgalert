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

export class GamerunnerAdapter implements StoreAdapter {
  readonly id = "gamerunner";
  readonly name = "GameRunner";
  readonly baseUrl = "https://gamerunner.hu/";
  private readonly pokemonCategoryUrl = "https://gamerunner.hu/gyujtogetos-kartyajatekok/pokemon-tcg";
  private readonly http = new HttpClient(this.id, this.baseUrl);

  async scan(): Promise<ScrapedProduct[]> {
    const products = new Map<string, ScrapedProduct>();
    let nextUrl: string | null = this.pokemonCategoryUrl;
    let page = 1;

    while (nextUrl) {
      logger.info({ storeId: this.id, page, url: nextUrl }, "Fetching GameRunner category page");
      const html = await this.http.getText(nextUrl);
      const $ = cheerio.load(html);

      for (const element of $(selectors.productCard).toArray()) {
        const product = this.parseProductCard($, element);
        if (!product) continue;

        const shouldFetchDetail =
          config.gamerunnerScanDetailPages && product.availabilityStatus !== AvailabilityStatus.OUT_OF_STOCK;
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
    const link = findProductLink(card);
    const url = absoluteUrl(link.attr("href"), this.baseUrl);
    if (!url) return null;

    const name = normalizeWhitespace(
      card.find(".product-card-title, .product-title, h2, h3, h4").first().text() ||
      link.attr("title") ||
      card.find("[title]").first().attr("title") ||
      ""
    );
    if (!name) return null;

    const stockText = normalizeWhitespace(card.find(selectors.stock).first().text());
    const cartText = normalizeWhitespace(card.find(selectors.addToCart).first().text());
    const image = card.find(selectors.image).first();
    const imageUrl = absoluteUrl(image.attr("data-src") ?? image.attr("src"), this.baseUrl);
    const parsedProduct = {
      storeId: this.id,
      externalId: stableExternalIdFromUrl(url),
      name,
      url,
      price: parseHungarianForint(card.find(selectors.price).text() || card.text()),
      currency: "HUF",
      imageUrl,
      availabilityStatus: this.parseAvailability(stockText, cartText),
      stockQuantity: parseStockQuantity(stockText),
      category: "Pokémon TCG",
      rawHtmlHash: "",
      scrapedAt: new Date()
    };

    parsedProduct.rawHtmlHash = buildStableHash(parsedProduct);
    return parsedProduct;
  }

  private async enrichFromProductPage(product: ScrapedProduct): Promise<ScrapedProduct> {
    try {
      logger.debug({ storeId: this.id, product: product.name, url: product.url }, "Fetching GameRunner product detail page");
      const html = await this.http.getText(product.url);
      const $ = cheerio.load(html);
      const detailProduct = $(selectors.detailProduct).first();
      const stockText = normalizeWhitespace($(selectors.detailStock).first().text());
      const cartText = normalizeWhitespace(detailProduct.find(selectors.addToCart).first().text());
      const detailAvailability = this.parseAvailability(stockText, cartText);
      const detailStockQuantity = parseStockQuantity(stockText);
      const enrichedProduct = {
        ...product,
        availabilityStatus: detailAvailability,
        stockQuantity: detailStockQuantity ?? product.stockQuantity,
        rawHtmlHash: ""
      };

      enrichedProduct.rawHtmlHash = buildStableHash(enrichedProduct);
      return enrichedProduct;
    } catch (error) {
      logger.warn({ err: error, storeId: this.id, product: product.name, url: product.url }, "Product detail fetch failed, using category data");
      return product;
    }
  }

  private parseAvailability(stockText: string, cartText: string): AvailabilityStatusType {
    const combined = normalizeWhitespace(`${stockText} ${cartText}`).toLowerCase();

    // ShopRenter pages may contain "Értesítés kérhető" for related products too,
    // so only focused stock/cart texts are considered here.
    if (combined.includes("raktáron") || combined.includes("kosárba")) {
      return AvailabilityStatus.IN_STOCK;
    }
    if (combined.includes("értesítés kérhető") || combined.includes("nincs készleten") || combined.includes("elfogyott")) {
      return AvailabilityStatus.OUT_OF_STOCK;
    }
    return AvailabilityStatus.UNKNOWN;
  }
}

function findProductLink(card: cheerio.Cheerio<AnyNode>): cheerio.Cheerio<AnyNode> {
  const titleLink = card.find("a[title]").filter((_, element) => {
    const href = card.find(element).attr("href") ?? "";
    return !href.includes("wishlist") && !href.includes("cart");
  }).first();

  if (titleLink.length > 0) return titleLink;

  return card.find("a[href]").filter((_, element) => {
    const href = card.find(element).attr("href") ?? "";
    const text = normalizeWhitespace(card.find(element).text());
    return !href.includes("wishlist") && !href.includes("cart") && !/kosárba|értesítés/i.test(text);
  }).first();
}

function parseStockQuantity(stockText: string): number | null {
  const lastOne = stockText.match(/utolsó\s+(\d+)\s*db\s+raktáron/i);
  if (lastOne?.[1]) {
    const parsed = Number.parseInt(lastOne[1], 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const explicit = stockText.match(/(\d+)\s*db/i);
  if (explicit?.[1]) {
    const parsed = Number.parseInt(explicit[1], 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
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

import type { Product } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import type { ScrapedProduct } from "../types.js";

export class ProductRepository {
  findByStoreExternalId(storeId: string, externalId: string): Promise<Product | null> {
    return prisma.product.findUnique({
      where: {
        storeId_externalId: { storeId, externalId }
      }
    });
  }

  async createFromScraped(product: ScrapedProduct): Promise<Product> {
    return prisma.product.create({
      data: {
        storeId: product.storeId,
        externalId: product.externalId,
        name: product.name,
        url: product.url,
        price: product.price,
        currency: product.currency,
        imageUrl: product.imageUrl,
        availabilityStatus: product.availabilityStatus,
        stockQuantity: product.stockQuantity,
        category: product.category,
        firstSeenAt: product.scrapedAt,
        lastSeenAt: product.scrapedAt,
        lastChangedAt: product.scrapedAt,
        rawHtmlHash: product.rawHtmlHash
      }
    });
  }

  async updateFromScraped(id: string, product: ScrapedProduct, changed: boolean): Promise<Product> {
    return prisma.product.update({
      where: { id },
      data: {
        name: product.name,
        url: product.url,
        price: product.price,
        currency: product.currency,
        imageUrl: product.imageUrl,
        availabilityStatus: product.availabilityStatus,
        stockQuantity: product.stockQuantity,
        category: product.category,
        lastSeenAt: product.scrapedAt,
        lastChangedAt: changed ? product.scrapedAt : undefined,
        rawHtmlHash: product.rawHtmlHash
      }
    });
  }
}

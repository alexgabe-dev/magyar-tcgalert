import type { ProductEvent } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import type { ProductChangeEvent } from "../types.js";

export class EventRepository {
  createMany(events: ProductChangeEvent[]): Promise<{ count: number }> {
    return prisma.productEvent.createMany({
      data: events.map((event) => ({
        productId: event.productId,
        storeId: event.storeId,
        eventType: event.eventType,
        oldValue: event.oldValue ? JSON.stringify(event.oldValue) : undefined,
        newValue: event.newValue ? JSON.stringify(event.newValue) : undefined
      }))
    });
  }

  findRecent(limit = 20): Promise<ProductEvent[]> {
    return prisma.productEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: limit
    });
  }
}

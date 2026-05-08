export const AvailabilityStatus = {
  IN_STOCK: "IN_STOCK",
  OUT_OF_STOCK: "OUT_OF_STOCK",
  UNKNOWN: "UNKNOWN"
} as const;

export type AvailabilityStatus = (typeof AvailabilityStatus)[keyof typeof AvailabilityStatus];

export const ProductEventType = {
  NEW_PRODUCT: "NEW_PRODUCT",
  RESTOCK: "RESTOCK",
  OUT_OF_STOCK: "OUT_OF_STOCK",
  PRICE_CHANGE: "PRICE_CHANGE",
  STOCK_QUANTITY_CHANGE: "STOCK_QUANTITY_CHANGE",
  PRODUCT_UPDATED: "PRODUCT_UPDATED"
} as const;

export type ProductEventType = (typeof ProductEventType)[keyof typeof ProductEventType];

export const ScanRunStatus = {
  RUNNING: "RUNNING",
  SUCCESS: "SUCCESS",
  FAILED: "FAILED"
} as const;

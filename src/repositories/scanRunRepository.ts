import type { ScanRun } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { ScanRunStatus } from "../constants.js";

export class ScanRunRepository {
  create(storeId: string): Promise<ScanRun> {
    return prisma.scanRun.create({
      data: {
        storeId,
        status: ScanRunStatus.RUNNING
      }
    });
  }

  finishSuccess(id: string, productsFound: number, eventsCreated: number): Promise<ScanRun> {
    return prisma.scanRun.update({
      where: { id },
      data: {
        status: ScanRunStatus.SUCCESS,
        finishedAt: new Date(),
        productsFound,
        eventsCreated
      }
    });
  }

  finishFailure(id: string, error: unknown): Promise<ScanRun> {
    const message = error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error);
    return prisma.scanRun.update({
      where: { id },
      data: {
        status: ScanRunStatus.FAILED,
        finishedAt: new Date(),
        errorMessage: message
      }
    });
  }
}

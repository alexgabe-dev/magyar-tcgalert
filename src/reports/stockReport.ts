import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { prisma } from "../db/prisma.js";

interface StockRow {
  storeId: string;
  name: string;
  price: number | null;
  currency: string | null;
  stockQuantity: number | null;
  availabilityStatus: string;
  category: string | null;
  url: string;
  lastSeenAt: Date;
}

async function getStockRows(): Promise<StockRow[]> {
  return prisma.product.findMany({
    where: {
      availabilityStatus: "IN_STOCK"
    },
    orderBy: [
      { storeId: "asc" },
      { stockQuantity: "desc" },
      { name: "asc" }
    ],
    select: {
      storeId: true,
      name: true,
      price: true,
      currency: true,
      stockQuantity: true,
      availabilityStatus: true,
      category: true,
      url: true,
      lastSeenAt: true
    }
  });
}

function formatPrice(price: number | null, currency: string | null): string {
  if (price === null) return "-";
  return `${price.toLocaleString("hu-HU")} ${currency ?? ""}`.trim();
}

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat("hu-HU", {
    dateStyle: "short",
    timeStyle: "medium"
  }).format(value);
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}

function printTable(rows: StockRow[]): void {
  if (rows.length === 0) {
    console.log("Nincs jelenleg készleten lévő termék az adatbázisban.");
    return;
  }

  const displayRows = rows.map((row) => ({
    Bolt: row.storeId,
    Termék: truncate(row.name, 58),
    Készlet: row.stockQuantity ?? "?",
    Ár: formatPrice(row.price, row.currency),
    Kategória: row.category ?? "-",
    "Utolsó scan": formatDate(row.lastSeenAt)
  }));

  console.table(displayRows);
  console.log(`Összesen készleten: ${rows.length} termék`);
  console.log(`Excel exporthoz: npm run export:excel`);
}

async function exportExcel(rows: StockRow[]): Promise<string> {
  const exportDir = path.resolve(process.cwd(), "exports");
  fs.mkdirSync(exportDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(exportDir, `tcgalert-stock-${timestamp}.xlsx`);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "tcgalert";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Készleten");
  sheet.columns = [
    { header: "Bolt", key: "storeId", width: 14 },
    { header: "Termék", key: "name", width: 62 },
    { header: "Készlet", key: "stockQuantity", width: 12 },
    { header: "Ár", key: "price", width: 14 },
    { header: "Pénznem", key: "currency", width: 10 },
    { header: "Státusz", key: "availabilityStatus", width: 16 },
    { header: "Kategória", key: "category", width: 18 },
    { header: "Utolsó scan", key: "lastSeenAt", width: 22 },
    { header: "URL", key: "url", width: 85 }
  ];

  for (const row of rows) {
    sheet.addRow({
      ...row,
      lastSeenAt: formatDate(row.lastSeenAt)
    });
  }

  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1F2937" }
  };
  sheet.getRow(1).alignment = { vertical: "middle" };
  sheet.autoFilter = {
    from: "A1",
    to: "I1"
  };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  sheet.getColumn("stockQuantity").numFmt = "0";
  sheet.getColumn("price").numFmt = '#,##0 "Ft"';

  for (const row of sheet.getRows(2, sheet.rowCount - 1) ?? []) {
    const stockCell = row.getCell("stockQuantity");
    const stock = Number(stockCell.value);
    if (Number.isFinite(stock) && stock <= 3) {
      stockCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFFE4E6" }
      };
    }
  }

  await workbook.xlsx.writeFile(filePath);
  return filePath;
}

async function main(): Promise<void> {
  const rows = await getStockRows();
  if (process.argv.includes("--excel")) {
    const filePath = await exportExcel(rows);
    console.log(`Excel export elkészült: ${filePath}`);
    console.log(`Exportált készleten lévő termékek: ${rows.length}`);
  } else {
    printTable(rows);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

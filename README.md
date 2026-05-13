# tcgalert

Production-ready Node.js + TypeScript készletfigyelő magyar TCG webshopokhoz. A TCGbolt, CobraCard, GameRunner, Reflexshop, Metagames, Card Empire, Pokéka és Pöttyös Zebra Pokémon kategóriáit működő adapter figyeli.

## Funkciók

- Új termék, restock, elfogyás, ár-, készletmennyiség- és termékadat-változás detektálása.
- SQLite adatbázis Prisma klienssel és verziózott SQL migrációkkal.
- Adapter alapú webshop integráció TCGbolt, CobraCard, GameRunner, Reflexshop, Metagames, Card Empire, Pokéka és Pöttyös Zebra támogatással.
- Cheerio HTML parsing, Axios HTTP kliens, exponential backoff retry, rate limit és egyedi user-agent.
- Strukturált Pino log console-ra és `logs/app.log` fájlba.
- `product_events` adatbázis event log.
- Discord webhook embed alert.
- Docker és docker-compose támogatás.

## Gyors indítás

```bash
npm install
cp .env.example .env
npm run prisma:generate
npm run migrate
npm run scan:once
npm run dev
```

Production build:

```bash
npm run build
npm start
```

Docker:

```bash
cp .env.example .env
docker compose up --build -d
```

## Konfiguráció

`.env` példa:

```env
SCAN_INTERVAL_SECONDS=60
DISCORD_WEBHOOK_URL=
PUSHOVER_API_TOKEN=
PUSHOVER_USER_KEY=
DATABASE_URL=file:../data/tcgalert.db
USER_AGENT=tcgalert/1.0 (+https://example.com/contact)
REQUEST_TIMEOUT_MS=15000
ENABLED_STORES=tcgbolt,cobracard,gamerunner,reflexshop,metagames,cardempire,pokeka,pottyoszebra
REQUEST_MIN_DELAY_MS=1200
REQUEST_RETRIES=3
TCGBOLT_SCAN_DETAIL_PAGES=true
COBRACARD_SCAN_DETAIL_PAGES=true
GAMERUNNER_SCAN_DETAIL_PAGES=true
REFLEXSHOP_SCAN_DETAIL_PAGES=true
ALERT_ON_NEW_PRODUCTS=true
LOG_LEVEL=info
```

Fontos: a `DATABASE_URL` Prisma esetén a `prisma/schema.prisma` helyéhez képest relatív, ezért a helyi `data/` mappához `file:../data/tcgalert.db` kell.

## npm scriptek

- `npm run dev`: watch mód.
- `npm run build`: TypeScript fordítás.
- `npm start`: fordított app indítása.
- `npm run migrate`: SQL migrációk futtatása.
- `npm run lint`: ESLint.
- `npm run scan:once`: egyetlen scan kör.
- `npm run stock`: készleten lévő termékek formázott táblázata.
- `npm run export:excel`: készleten lévő termékek exportja `.xlsx` fájlba az `exports/` mappába.

## Készletlista és Excel export

Először futtass legalább egy scant:

```bash
npm run scan:once
```

Készleten lévő termékek megjelenítése terminálban:

```bash
npm run stock
```

Excel export:

```bash
npm run export:excel
```

Az exportált fájl neve például:

```text
exports/tcgalert-stock-2026-05-08T13-30-00-000Z.xlsx
```

Az Excel fájl tartalma:

- Bolt
- Termék
- Készlet
- Ár
- Pénznem
- Státusz
- Kategória
- Utolsó scan
- URL

## Architektúra

```text
src/
  index.ts
  config.ts
  logger.ts
  constants.ts
  db/
    prisma.ts
    migrate.ts
  stores/
    StoreAdapter.ts
    index.ts
    tcgbolt/
      TcgboltAdapter.ts
      selectors.ts
    cobracard/
      CobracardAdapter.ts
      selectors.ts
    gamerunner/
      GamerunnerAdapter.ts
      selectors.ts
  services/
    scanner.ts
    diffEngine.ts
    alertService.ts
    productNormalizer.ts
  repositories/
    productRepository.ts
    eventRepository.ts
    scanRunRepository.ts
  utils/
    httpClient.ts
    sleep.ts
    hash.ts
```

Az adapter interface:

```ts
interface StoreAdapter {
  id: string;
  name: string;
  baseUrl: string;
  scan(): Promise<ScrapedProduct[]>;
}
```

## Támogatott boltok

### TCGbolt

Az adapter a `https://tcgbolt.hu/termekkategoria/pokemon/` kategóriaoldalt olvassa, követi a WooCommerce pagination `next` linkeket, és termékkártyákból nyeri ki:

- terméknév,
- ár,
- elérhetőség,
- URL,
- kép URL,
- kategória,
- stabil externalId az URL slugból,
- raw HTML hash.

Ha `TCGBOLT_SCAN_DETAIL_PAGES=true`, akkor a termékoldalakat is lekéri, mert a pontos készletmennyiség jellemzően ott látszik, például `36 készleten`. Ilyenkor a `stockQuantity` mező is töltődik, és a `STOCK_QUANTITY_CHANGE` események működnek.

### CobraCard

Az adapter a `https://cobracard.hu/kartya-kateg%C3%B3ria/non-sport-kartya-dobozok/pokemon/` kategóriaoldalt olvassa, kezeli a lapozást, és a WooCommerce/Astra termékkártyákból nyeri ki:

- terméknév,
- ár,
- elérhetőség,
- URL,
- kép URL,
- kategória,
- stabil externalId az URL slugból.

Ha `COBRACARD_SCAN_DETAIL_PAGES=true`, akkor a készleten lévő termékeknél lekéri a termékoldalt is, és az `Availability: 24 készleten` jellegű mezőből tölti a `stockQuantity` értéket. A hash CobraCardnál stabil termékmezőkből képződik, mert az oldal HTML-je tartalmazhat dinamikus részeket.

### GameRunner

Az adapter a `https://gamerunner.hu/gyujtogetos-kartyajatekok/pokemon-tcg` kategóriaoldalt olvassa, követi a ShopRenter pagination `next` linkeket, és a termékkártyákból nyeri ki:

- terméknév,
- ár,
- elérhetőség,
- URL,
- kép URL,
- kategória,
- stabil externalId az URL slugból.

Ha `GAMERUNNER_SCAN_DETAIL_PAGES=true`, akkor a készleten lévő termékeknél lekéri a termékoldalt is. A GameRunner sok terméknél csak `Raktáron` státuszt mutat pontos mennyiség nélkül, ilyenkor a `stockQuantity` értéke `null`. Ha az oldal pontos mennyiséget ír, például `Utolsó 1 db raktáron`, akkor a rendszer ezt menti és később `STOCK_QUANTITY_CHANGE` eseményként figyeli.

## Új bolt hozzáadása

1. Hozz létre egy új mappát: `src/stores/ujbolt/`.
2. Készíts `UjboltAdapter.ts` fájlt, amely implementálja a `StoreAdapter` interfacet.
3. A `scan()` mindig `ScrapedProduct[]` tömböt adjon vissza.
4. Vedd fel az adaptert a `src/stores/index.ts` registrybe.
5. Add hozzá az `.env`-hez: `ENABLED_STORES=tcgbolt,ujbolt`.

A TCGbolt és CobraCard adapter ezt a mintát mutatja.

## Discord webhook

Discordban: Server Settings -> Integrations -> Webhooks -> New Webhook -> Copy Webhook URL. Ezt írd a `.env` fájlba:

```env
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
```

Példa alert payload:

```json
{
  "embeds": [
    {
      "title": "Pokémon Scarlet & Violet: Destined Rivals Booster",
      "url": "https://tcgbolt.hu/bolt/pokemon-scarlet-violet-destined-rivals-booster-preorder/",
      "color": 3066993,
      "timestamp": "2026-05-08T13:13:12.434Z",
      "fields": [
        { "name": "Bolt", "value": "TCGbolt", "inline": true },
        { "name": "Esemény", "value": "NEW_PRODUCT", "inline": true },
        { "name": "Ár", "value": "2 999 HUF", "inline": true },
        { "name": "Régi érték", "value": "-", "inline": false },
        { "name": "Új érték", "value": "```json\n{\"price\":2999}\n```", "inline": false }
      ],
      "image": {
        "url": "https://i0.wp.com/tcgbolt.hu/wp-content/uploads/2025/03/drb4.png?resize=300%2C300&ssl=1"
      },
      "footer": { "text": "tcgalert" }
    }
  ]
}
```

## Tesztelési javaslatok

- `npm run lint`
- `npm run build`
- `npm run migrate`
- `npm run scan:once`
- Futtass két egymást követő `scan:once` parancsot: az első seedeli az adatbázist `NEW_PRODUCT` eseményekkel, a másodiknak változatlan oldal mellett `eventsCreated: 0` eredményt kell adnia.
- Diff enginehez érdemes később unit teszteket hozzáadni fixture termékállapotokkal.
- Adapterhez érdemes HTML fixture alapú parser teszteket írni, hogy selector változásnál gyorsan látszódjon a törés.

## Etikai és technikai korlátok

- A rendszer csak figyel és alertet küld. Nincs automatikus vásárlás, kosárba rakás vagy checkout.
- Tartsd tiszteletben a `robots.txt`, ÁSZF és rate limit elvárásokat.
- Ne állíts túl alacsony polling intervallumot; a `60` másodperc MVP-hez ésszerű indulás.
- A webshop HTML-je bármikor változhat, ilyenkor selector frissítés kellhet.
- Ha pontos készletmennyiség nem jelenik meg publikus HTML-ben, a rendszer nem próbálja meg kitalálni.

import axios from "axios";
import "dotenv/config";

const apiToken = process.env.PUSHOVER_API_TOKEN;
const userKey = process.env.PUSHOVER_USER_KEY;

if (!apiToken || !userKey) {
  console.error("Hiba: PUSHOVER_API_TOKEN vagy PUSHOVER_USER_KEY nincs beallitva a .env-ben");
  process.exit(1);
}

const now = new Date();
const message = [
  "<b>tcgalert Pushover teszt</b>",
  "A telefonos ertesitesek mukodnek.",
  "",
  "<b>Allapot</b>",
  "Csatorna: Pushover",
  "Eredmeny: sikeres API kapcsolat",
  `Idopont: ${escapeHtml(now.toLocaleString("hu-HU", { timeZone: "Europe/Budapest" }))}`,
  "",
  "<b>Kovetkezo eles riasztas</b>",
  "Az app csak az indulaskori baseline scan utan torteno valtozasokrol kuld Pushover uzenetet."
].join("\n");

const payload = new URLSearchParams({
  token: apiToken,
  user: userKey,
  title: "tcgalert - Pushover teszt",
  message,
  html: "1",
  url: "https://reflexshop.hu/Tarsasjatekok/Gyujtoi-kartyak/Pokemon",
  url_title: "Pelda termeklista megnyitasa",
  priority: "0"
});

console.log("Pushover tesztuzenet kuldese...");
console.log(`   Token: ${apiToken.slice(0, 8)}...`);
console.log(`   User Key: ${userKey.slice(0, 8)}...`);

axios
  .post("https://api.pushover.net/1/messages.json", payload.toString(), {
    timeout: 5000,
    headers: { "Content-Type": "application/x-www-form-urlencoded" }
  })
  .then((response) => {
    console.log("Sikeres! Pushover uzenet elkuldve.");
    console.log(`   Response: ${JSON.stringify(response.data)}`);
    process.exit(0);
  })
  .catch((error) => {
    console.error("Hiba az uzenet kuldesenel:");
    if (error.response) {
      console.error(`   HTTP Status: ${error.response.status}`);
      console.error(`   Response: ${JSON.stringify(error.response.data)}`);
    } else if (error.code === "ECONNREFUSED") {
      console.error("   Kapcsolati hiba: A Pushover API nem erheto");
    } else if (error.code === "ENOTFOUND") {
      console.error("   DNS hiba: api.pushover.net nem talalhato");
    } else {
      console.error(`   Hiba: ${error.message}`);
    }
    process.exit(1);
  });

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

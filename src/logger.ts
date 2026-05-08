import fs from "node:fs";
import path from "node:path";
import pino from "pino";
import { config } from "./config.js";

const logDir = path.resolve(process.cwd(), "logs");
fs.mkdirSync(logDir, { recursive: true });

const streams = [
  {
    stream: pino.transport({
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:standard",
        ignore: "pid,hostname"
      }
    })
  },
  { stream: fs.createWriteStream(path.join(logDir, "app.log"), { flags: "a" }) }
];

export const logger = pino(
  {
    level: config.logLevel,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime
  },
  pino.multistream(streams)
);

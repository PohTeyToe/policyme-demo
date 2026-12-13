// Rewrites the Results section of README.md from public/data/index.json. Run: npm run readme
import { readFileSync, writeFileSync } from "node:fs";
import { readmeResults, spliceReadme } from "../src/lib/facts.ts";

const index = JSON.parse(readFileSync(new URL("../public/data/index.json", import.meta.url), "utf8"));
const file = new URL("../README.md", import.meta.url);
writeFileSync(file, spliceReadme(readFileSync(file, "utf8").replace(/\r\n/g, "\n"), readmeResults(index)));
console.log("README.md results section rewritten");

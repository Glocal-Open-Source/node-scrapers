import "dotenv/config";
import { scrapeBcMunicipal } from "./scrapeBcMunicipal";

void scrapeBcMunicipal().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

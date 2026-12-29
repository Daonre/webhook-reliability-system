import { existsSync } from "node:fs";

// Imported first, so .env is loaded before other modules read it.
if (existsSync(".env")) process.loadEnvFile();

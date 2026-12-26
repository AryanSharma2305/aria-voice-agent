import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
export default {
  // Pin the project root so Next never picks up a lockfile from a parent folder.
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
};

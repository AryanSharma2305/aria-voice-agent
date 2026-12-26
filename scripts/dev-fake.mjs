// Starts the app against the pretend Sarvam and temporary in-memory data.
import { spawn } from "node:child_process";
import "./copy-vad-assets.mjs";

spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev"], {
  stdio: "inherit",
  env: { ...process.env, SARVAM_BASE_URL: "http://localhost:4010", SARVAM_API_KEY: "pretend", SUPABASE_URL: "", SUPABASE_SECRET_KEY: "" },
});

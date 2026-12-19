import fs from "fs";
import path from "path";

// Env layout: .env.local (local testing; Next.js loads it automatically) and .env.prod (production).
// Next.js also loads .env.local during `next build`, so in production .env.prod must win over values
// that came from .env.local, while variables set by the platform (Docker build args, Vercel) still win.
function readEnvFile(file) {
  const full = path.resolve(process.cwd(), file);
  if (!fs.existsSync(full)) return {};
  const out = {};
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const raw = m[2];
    const quoted = raw.match(/^(['"])(.*)\1$/);
    out[m[1]] = quoted ? quoted[2] : raw.replace(/\s+#.*$/, "");
  }
  return out;
}

if ((process.env.NODE_ENV || "development") === "production") {
  const localEnv = readEnvFile(".env.local");
  for (const [key, value] of Object.entries(readEnvFile(".env.prod"))) {
    if (process.env[key] === undefined || process.env[key] === localEnv[key]) {
      process.env[key] = value;
    }
  }
}

const nextConfig = {
  output: "standalone",
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;


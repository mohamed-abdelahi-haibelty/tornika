import js from "@eslint/js";
import nextVitals from "eslint-config-next/core-web-vitals";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "**/node_modules/",
    "**/.next/",
    "**/out/",
    "**/dist/",
    "**/.wrangler/",
    "**/coverage/",
    ".verify/",
    ".lighthouseci/",
    "**/next-env.d.ts",
    "apps/server/worker-configuration.d.ts",
  ]),
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [nextVitals],
    settings: { next: { rootDir: "apps/web/" }, react: { version: "19" } },
    rules: {
      // A static export has no image optimisation; plain <img> with fixed sizes is the rule.
      "@next/next/no-img-element": "off",
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },
  {
    // The engine is pure: no imports outside itself, no clock, no ambient randomness, no
    // I/O. Time and randomness are injected (architecture, Key Mechanism 3).
    files: ["packages/engine/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { regex: "^(?!\\.{1,2}/)", message: "The engine depends on nothing outside itself." },
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        ...[
          "Date",
          "fetch",
          "setTimeout",
          "setInterval",
          "queueMicrotask",
          "performance",
          "process",
          "console",
          "WebSocket",
          "XMLHttpRequest",
          "localStorage",
          "sessionStorage",
          "indexedDB",
        ].map((name) => ({ name, message: "The engine is pure: inject time and I/O." })),
      ],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Inject an Rng instead." },
      ],
    },
  },
  {
    files: ["**/*.js"],
    extends: [js.configs.recommended],
  },
]);

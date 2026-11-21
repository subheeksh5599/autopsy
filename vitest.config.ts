import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Runs before each test file, in that file's own module scope.
    setupFiles: ["test/setup.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**"],
      // Entry points and the WebSocket client: exercised by test/server.test.ts as a real
      // process and by recorded sessions, which v8 coverage in this process cannot see.
      exclude: ["src/server.ts", "src/cli.ts", "src/watch.ts", "src/stream.ts"],
      reporter: ["text-summary", "text"],
      // The gate sits just under what the suite measures; CI fails if coverage drops.
      thresholds: { lines: 92, statements: 88, functions: 86, branches: 75 },
    },
  },
});

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Unmount rendered components between tests (globals are off, so this is not automatic).
afterEach(() => {
  cleanup();
});

import { expect, it } from "vitest";
import { isPushEndpoint } from "./endpoint";

it.each([
  "https://fcm.googleapis.com/fcm/send/token",
  "https://fcm.googleapis.com/wp/token",
  "https://updates.push.services.mozilla.com/wpush/v2/token",
  "https://web.push.apple.com/token",
  "https://region.push.apple.com/token",
])("accepts browser endpoint %s", (endpoint) => {
  expect(isPushEndpoint(endpoint)).toBe(true);
});

it.each([
  "no-url",
  "http://web.push.apple.com/token",
  "https://user@web.push.apple.com/token",
  "https://:password@web.push.apple.com/token",
  "https://web.push.apple.com:8443/token",
  "https://web.push.apple.com/token#hidden",
  "https://web.push.apple.com/",
  "https://web.push.apple.com.example.com/token",
  "https://fcm.googleapis.com/another-api",
  "https://updates.push.services.mozilla.com/other",
])("refuses unsupported endpoint %s", (endpoint) => {
  expect(isPushEndpoint(endpoint)).toBe(false);
});

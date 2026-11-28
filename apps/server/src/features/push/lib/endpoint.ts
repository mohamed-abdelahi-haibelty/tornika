/** A notification must go directly to one of the supported browser push services. */
export function isPushEndpoint(value: string): boolean {
  const url = URL.parse(value);
  if (
    url === null ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    url.pathname === "/"
  )
    return false;

  switch (url.hostname) {
    case "fcm.googleapis.com":
      return url.pathname.startsWith("/fcm/send/") || url.pathname.startsWith("/wp/");
    case "updates.push.services.mozilla.com":
      return url.pathname.startsWith("/wpush/");
    case "web.push.apple.com":
      return true;
    default:
      return false;
  }
}

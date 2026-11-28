import { decodeBase64Url, encodeBase64Url } from "../../../lib/base64url";
import { expect, it } from "vitest";
import { encryptPushRecord } from "./encryption";

it("matches RFC 8291 section 5, including the complete encrypted record header", async () => {
  const from = decodeBase64Url;
  const serverPublic = from(
    "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  );
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: encodeBase64Url(serverPublic.subarray(1, 33)),
      y: encodeBase64Url(serverPublic.subarray(33, 65)),
      d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
    },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  const result = await encryptPushRecord(
    from("V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24"),
    {
      publicKey: from(
        "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      ),
      secret: from("BTBZMqHH6r4Tts7J_aSIgg"),
    },
    { publicKey: serverPublic, privateKey },
    from("DGv6ra1nlYgDCS1FRnbzlw"),
  );
  expect(encodeBase64Url(result)).toBe(
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml" +
      "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT" +
      "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

it("refuses content beyond the service's single-record guarantee", async () => {
  const sender = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, [
    "deriveBits",
  ]);
  if (!("privateKey" in sender)) throw new Error("Expected an ECDH key pair");
  await expect(
    encryptPushRecord(
      new Uint8Array(3994),
      { publicKey: new Uint8Array(65), secret: new Uint8Array(16) },
      { publicKey: new Uint8Array(65), privateKey: sender.privateKey },
      new Uint8Array(16),
    ),
  ).rejects.toThrow(RangeError);
});

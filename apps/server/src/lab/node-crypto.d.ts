/**
 * The one `node:crypto` function the staging hash probe uses (workerd, `nodejs_compat`).
 * The server does not load Node's types, which would add Node globals to Worker code.
 */
declare module "node:crypto" {
  interface ScryptOptions {
    N: number;
    r: number;
    p: number;
    maxmem: number;
  }
  interface HexEncodable {
    toString(encoding: "hex"): string;
  }
  export function scrypt(
    password: string,
    salt: string,
    keylen: number,
    options: ScryptOptions,
    callback: (error: Error | null, key: HexEncodable) => void,
  ): void;
}

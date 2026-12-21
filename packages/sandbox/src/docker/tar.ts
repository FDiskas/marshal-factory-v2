/** Just enough ustar for Docker's archive endpoints: one regular file in, the first entry out. */

const BLOCK = 512;
const encoder = new TextEncoder();

function writeString(header: Uint8Array, offset: number, length: number, value: string) {
  const bytes = encoder.encode(value);
  if (bytes.length > length) throw new Error(`tar field of ${length} bytes cannot hold ${JSON.stringify(value)}`);
  header.set(bytes, offset);
}

const octal = (value: number, length: number) => `${value.toString(8).padStart(length - 1, "0")}\0`;

/** ustar keeps a name of up to 100 bytes, and up to 155 more in its prefix, split at a slash. */
function splitName(path: string): { name: string; prefix: string } {
  if (encoder.encode(path).length <= 100) return { name: path, prefix: "" };
  for (let cut = path.indexOf("/"); cut !== -1; cut = path.indexOf("/", cut + 1)) {
    const prefix = path.slice(0, cut);
    const name = path.slice(cut + 1);
    if (encoder.encode(prefix).length <= 155 && encoder.encode(name).length <= 100) return { name, prefix };
  }
  throw new Error(`path is too long for a tar entry: ${path}`);
}

/** A tar holding one root-owned file at `path`, relative to where Docker extracts it. */
export function tarFile(path: string, data: Uint8Array, mode = 0o644): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(BLOCK);
  const { name, prefix } = splitName(path);
  writeString(header, 0, 100, name);
  writeString(header, 100, 8, octal(mode, 8));
  writeString(header, 108, 8, octal(0, 8));
  writeString(header, 116, 8, octal(0, 8));
  writeString(header, 124, 12, octal(data.length, 12));
  writeString(header, 136, 12, octal(Math.floor(Date.now() / 1_000), 12));
  header.fill(0x20, 148, 156);
  header[156] = "0".charCodeAt(0);
  writeString(header, 257, 6, "ustar\0");
  writeString(header, 263, 2, "00");
  writeString(header, 345, 155, prefix);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  writeString(header, 148, 8, `${checksum.toString(8).padStart(6, "0")}\0 `);
  const padded = Math.ceil(data.length / BLOCK) * BLOCK;
  const out = new Uint8Array(BLOCK + padded + 2 * BLOCK);
  out.set(header, 0);
  out.set(data, BLOCK);
  return out;
}

const readString = (block: Uint8Array, offset: number, length: number) => {
  const field = block.subarray(offset, offset + length);
  const end = field.indexOf(0);
  return new TextDecoder().decode(end === -1 ? field : field.subarray(0, end));
};

export type TarEntry = { kind: "file"; data: Uint8Array } | { kind: "other"; type: string };

/** The first entry of a tar; Docker answers a GET on a file's path with a tar of that file alone. */
export function firstTarEntry(tar: Uint8Array): TarEntry {
  for (let offset = 0; offset + BLOCK <= tar.length; ) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    const size = Number.parseInt(readString(header, 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(header[156] ?? 0);
    const body = offset + BLOCK;
    // A pax or GNU long-name header describes the entry after it.
    if (type === "x" || type === "g" || type === "L") {
      offset = body + Math.ceil(size / BLOCK) * BLOCK;
      continue;
    }
    if (type === "0" || type === "\0") return { kind: "file", data: tar.slice(body, body + size) };
    return { kind: "other", type };
  }
  throw new Error("the archive holds no entry");
}

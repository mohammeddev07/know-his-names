/** In the Workers runtime, but not yet in this TypeScript version's library. */
interface Uint8Array {
  toHex(): string;
}

interface Uint8ArrayConstructor {
  fromHex(hex: string): Uint8Array<ArrayBuffer>;
}

/**
 * The network an address belongs to, for the daily creation limit. An IPv4
 * address counts as one network; IPv6 is grouped by /64, because one home or
 * phone is normally given a whole /64.
 */
export function networkOf(address: string): string {
  if (!address.includes(":")) return address;
  const [start, end] = address.toLowerCase().split("%")[0].split("::");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];

  const left = start ? start.split(":") : [];
  const right = end ? end.split(":") : [];
  // An embedded IPv4 ending (e.g. 64:ff9b::192.0.2.1) fills two groups.
  const width = right.length + (right.at(-1)?.includes(".") ? 1 : 0);
  const gap = Array<string>(Math.max(0, 8 - left.length - width)).fill("0");
  const groups = end === undefined ? left : [...left, ...gap, ...right];
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

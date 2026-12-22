export function isVirtualSubnet(value: string): boolean {
  const match = /^(\d+)\.(\d+)\.0\.0\/16$/.exec(value);
  if (!match) {return false;}
  const first = Number(match[1]);
  const second = Number(match[2]);
  return (first === 10 && second >= 0 && second <= 255) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168);
}

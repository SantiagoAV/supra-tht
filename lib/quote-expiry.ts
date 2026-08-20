export function quoteTimeRemaining(expiresAt: string, currentTime: number): number {
  const expiryTime = Date.parse(expiresAt);
  return Number.isFinite(expiryTime) ? expiryTime - currentTime : 0;
}

export function quoteHasExpired(expiresAt: string, currentTime: number): boolean {
  return quoteTimeRemaining(expiresAt, currentTime) <= 0;
}

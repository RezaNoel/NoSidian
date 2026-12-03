// Addresses that open the right app outside NoSidian: the dialer, the mail
// app, a map app, or a social app (their web links open the installed app on
// phones).

export function isAndroid(): boolean {
  try { return /android/i.test(navigator.userAgent); } catch { return false; }
}

/** A map search for a street address or a city. Phones open their own map app. */
export function mapUrl(place: string): string {
  const q = encodeURIComponent(place.trim());
  return isAndroid() ? `geo:0,0?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

/** A phone number with only the characters a dialer understands. */
export const telUrl = (v: string) => `tel:${v.replace(/[^\d+*#]/g, "")}`;

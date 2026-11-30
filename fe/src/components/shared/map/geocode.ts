/** Toạ độ gần đúng của một địa chỉ ở Việt Nam (Photon, dự phòng Nominatim — cùng nguồn với app). */
export async function geocodeAddress(
  address: string,
  signal?: AbortSignal,
): Promise<{ lat: number; lng: number } | null> {
  const query = address.trim();
  if (!query) return null;
  return (await fromPhoton(query, signal)) ?? (await fromNominatim(query, signal));
}

function point(lat: unknown, lng: unknown) {
  const p = { lat: Number(lat), lng: Number(lng) };
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null;
}

async function fromPhoton(query: string, signal?: AbortSignal) {
  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=10&lat=10.7769&lon=106.7009`,
      { signal },
    );
    if (!res.ok) return null;
    const features: {
      properties?: { countrycode?: string };
      geometry?: { coordinates?: unknown[] };
    }[] = (await res.json())?.features ?? [];
    const hit = features.find((f) => f.properties?.countrycode?.toUpperCase() === "VN");
    return point(hit?.geometry?.coordinates?.[1], hit?.geometry?.coordinates?.[0]);
  } catch {
    return null;
  }
}

async function fromNominatim(query: string, signal?: AbortSignal) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&countrycodes=vn&limit=1&q=${encodeURIComponent(query)}`,
      { signal },
    );
    if (!res.ok) return null;
    const hit = (await res.json())?.[0];
    return point(hit?.lat, hit?.lon);
  } catch {
    return null;
  }
}

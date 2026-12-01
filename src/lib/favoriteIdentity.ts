import type { ClothingItem, FavoriteRecord } from "./store";

/** Favorites are independent saves; several can share the same calendar date. */
export function favoriteRecordKey(record: Pick<FavoriteRecord, "date" | "favoritedAt">): string {
  return record.favoritedAt || `${record.date}T00:00:00.000Z`;
}

export function matchesFavorite(
  favorite: FavoriteRecord,
  items: ClothingItem[],
  scene = "",
  season = "",
): boolean {
  if (!items.length || favorite.items.length !== items.length) return false;
  if ((favorite.scene || "") !== scene || (favorite.season || "") !== season) return false;
  const selected = items.map(item => item.id).sort();
  return favorite.items.map(item => item.id).sort().every((id, index) => id === selected[index]);
}

const rank = { searching: 1, requested: 1, accepted: 2, arrived: 3, in_progress: 4 };

export function isOpenTrip(trip) {
  return Boolean(trip?.id && Object.hasOwn(rank, trip.status));
}

export function matchesRider(trip, rider) {
  if (!trip || !rider?.id) return false;
  if (trip.riderId === rider.id) return true;
  // Local-auth profiles can predate their database account ID.
  return rider.id.startsWith('rider_') && Boolean(rider.email &&
    trip.riderEmail?.toLowerCase() === rider.email.toLowerCase());
}

export function mergeTripSnapshot(previous, incoming) {
  if (!previous || previous.id !== incoming.id) return { ...incoming };
  if (!isOpenTrip(previous) || (isOpenTrip(incoming) &&
      (rank[incoming.status] < rank[previous.status] ||
       Date.parse(incoming.updatedAt) < Date.parse(previous.updatedAt)))) return previous;
  return { ...previous, ...incoming };
}

export function retainTripRoute(previous, incoming) {
  if (!Array.isArray(incoming) || !incoming.length) return previous;
  if (previous.length === incoming.length && previous.every(([lat, lng], index) => (
    lat === incoming[index]?.[0] && lng === incoming[index]?.[1]
  ))) return previous;
  return incoming;
}

export const TRIP_ROUTE_STEP_MS = 1200;

export function getTripRouteStep(trackingStartedAt, serverTime) {
  const start = Date.parse(trackingStartedAt);
  return Number.isFinite(start) ? Math.max(0, Math.floor((serverTime - start) / TRIP_ROUTE_STEP_MS)) : null;
}

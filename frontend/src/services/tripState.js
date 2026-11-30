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

const seen = new Set<string>();

export const claimEvent = (eventId: string): boolean => {
  if (seen.has(eventId)) return false;
  seen.add(eventId);
  return true;
};

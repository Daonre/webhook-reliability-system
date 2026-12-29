type Level = "info" | "warn" | "error";

// One JSON object per line, so logs can be searched and filtered.
export const log = (level: Level, message: string, fields: Record<string, unknown> = {}) => {
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
};

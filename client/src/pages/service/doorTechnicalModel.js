export function isRpDoor(model) {
  return /\bRP\b/i.test(String(model || "").trim());
}

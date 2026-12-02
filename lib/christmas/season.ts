export const christmasSeason = { timeZone: "America/Porto_Velho", month: 12 };
export const legacyPreferenceKey = "mural-christmas-v1";

const month = new Intl.DateTimeFormat("en", { timeZone: christmasSeason.timeZone, month: "numeric" });

export function isChristmas(now = new Date()) {
  return Number(month.format(now)) === christmasSeason.month;
}

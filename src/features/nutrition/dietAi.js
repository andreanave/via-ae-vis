import { aiReadReason, readWithAi } from "../../lib/aiRead.js";

// Lettura della dieta con l'IA, nella forma che si aspetta readDietSource. Accesa persona per persona (ai_access.diet).
export const dietAi = async (images, text) => {
  const res = await readWithAi("diet", images, { text });
  return res?.error ? { ...res, message: res.message || aiReadReason(res.reason) } : res;
};

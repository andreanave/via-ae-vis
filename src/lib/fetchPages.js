import { supabase } from "./supabase.js";

const PAGE = 1000;
// Supabase restituisce al massimo 1000 righe per volta: leggo a pagine finché ce ne sono.
export async function fetchAll(build) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
}
const chunks = (list, n = 150) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
export async function fetchIn(table, select, column, ids, extra = q => q) {
  const out = [];
  for (const part of chunks(ids)) out.push(...await fetchAll(() => extra(supabase.from(table).select(select).in(column, part))));
  return out;
}

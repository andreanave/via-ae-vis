import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { usePractice } from "../../lib/practice.js";
import { sameProduce, withExtraFruits } from "../../lib/seasons.js";

const COLUMNS = "id, athlete_id, name, grams, status, created_at";
const KEY = id => `app.fruits.${id}`;
const readCache = id => { try { return JSON.parse(localStorage.getItem(KEY(id))) || []; } catch { return []; } };
const writeCache = (id, list) => { try { localStorage.setItem(KEY(id), JSON.stringify(list)); } catch { /* spazio pieno */ } };

export const loadFruitRequests = async athleteId => {
  const { data, error } = await supabase.from("fruit_requests").select(COLUMNS).eq("athlete_id", athleteId).order("created_at");
  if (error) throw error;
  return data || [];
};
export const answerFruitRequest = async (id, patch) => {
  const { data, error } = await supabase.from("fruit_requests").update(patch).eq("id", id).select(COLUMNS);
  if (error || !data?.length) throw error || new Error("not_allowed");
  return data[0];
};

// Frutta dell'atleta (Nave 23/12): tabella del piano + frutti aggiunti dal coach, e le richieste per quelli fuori elenco.
// Le risposte restano sul telefono, così i grammi approvati valgono anche senza rete.
export default function useFruits(athleteId, planTable, readOnly = false) {
  const rules = usePractice().nutrition;
  const [requests, setRequests] = useState(() => readCache(athleteId));
  useEffect(() => {
    let active = true;
    setRequests(readCache(athleteId));
    loadFruitRequests(athleteId).then(list => { if (active) { setRequests(list); writeCache(athleteId, list); } }).catch(() => {});
    return () => { active = false; };
  }, [athleteId]);

  // Prima le porzioni decise per questo atleta, poi quelle del coach per tutti.
  const table = useMemo(() => withExtraFruits(planTable,
    [...requests.filter(r => r.status === "approved"), ...rules.extraFruits]), [planTable, requests, rules.extraFruits]);
  const requestFor = useCallback(name => requests.find(r => sameProduce(r.name, name)) || null, [requests]);
  const put = list => { setRequests(list); writeCache(athleteId, list); };
  const ask = async (name, grams) => {
    const { data, error } = await supabase.from("fruit_requests").insert({ athlete_id: athleteId, name, grams: grams || null }).select(COLUMNS).single();
    if (error?.code === "23505") { put(await loadFruitRequests(athleteId)); return; } // chiesta da un altro telefono
    if (error) throw error;
    put([...requests, data]);
  };
  const cancel = async request => {
    const { error } = await supabase.from("fruit_requests").delete().eq("id", request.id);
    if (error) throw error;
    put(requests.filter(r => r.id !== request.id));
  };
  return { table, requestFor, ask, cancel, onlyList: rules.offListFruit === "list", canAsk: !readOnly };
}

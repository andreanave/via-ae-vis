// Salva una riga identificata da una chiave: prima prova ad aggiornarla, se non c'è la crea.
// Non usa upsert perché su alcune tabelle (meal_logs, athlete_diet_notes, progress_notes) il ruolo
// authenticated può aggiornare solo alcune colonne, e l'upsert chiede il permesso anche sulle
// colonne della chiave: Postgres lo rifiuta con "permission denied".
export const saveRow = async (client, table, key, values, { insertOnly = {}, columns = "*" } = {}) => {
  const update = () => {
    let q = client.from(table).update(values);
    for (const [k, v] of Object.entries(key)) q = q.eq(k, v);
    return q.select(columns);
  };
  const first = await update();
  if (first.error) throw first.error;
  if (first.data?.length) return first.data[0];
  const ins = await client.from(table).insert({ ...key, ...insertOnly, ...values }).select(columns).single();
  if (!ins.error) return ins.data;
  // Creata nel frattempo da un altro dispositivo: la riga ora c'è, si aggiorna.
  if (ins.error.code === "23505") {
    const again = await update();
    if (again.error) throw again.error;
    if (again.data?.length) return again.data[0];
  }
  throw ins.error;
};

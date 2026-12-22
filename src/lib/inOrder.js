const queues = new Map(); // chiave -> ultimo lavoro in coda

// Esegue i lavori con la stessa chiave uno dopo l'altro, nell'ordine in cui sono chiesti. Chiavi diverse vanno insieme.
export function inOrder(key, job) {
  const next = (queues.get(key) || Promise.resolve()).catch(() => {}).then(job);
  queues.set(key, next);
  const done = () => { if (queues.get(key) === next) queues.delete(key); };
  next.then(done, done);
  return next;
}

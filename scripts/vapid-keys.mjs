// Crea una coppia di chiavi VAPID per le notifiche push e le stampa come VARIABILE=valore.
// La usa la action functions.yml solo se le chiavi non esistono ancora tra i segreti di Supabase.
import { generateVapidKeys } from "../supabase/functions/_shared/webpush.js";

const { publicKey, privateKey } = await generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);

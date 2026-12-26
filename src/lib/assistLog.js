import { AS_SELF, supabase } from "./supabase.js";

// Chi si apre con «Vedi la sua app» o dalla console di uno studio: solo quello che serve a costruire le schermate.
export const assistTarget = p => ({ id: p.id, full_name: p.full_name, nickname: p.nickname, role: p.role });

// La riga nel registro: a nome del master anche quando passa da uno studio all'altro mentre modifica.
export const logViewAs = target => supabase.rpc("master_view_as", { target }).setHeader(AS_SELF, "1").then(({ error }) => { if (error) throw error; });

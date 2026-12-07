-- Serie aggiunte dall'atleta durante la seduta (Nave 7/12, spunto da Rep Count):
-- oltre a quelle scritte nella scheda, con l'indicazione se sono allenanti o di riscaldamento.
-- extra = non prevista dalla scheda (il coach la vede in "Da rispondere"); kind = allenante o riscaldamento.
-- Le serie di riscaldamento non entrano in proposte, confronti e grafici.
alter table public.set_logs add column extra boolean not null default false;
alter table public.set_logs add column kind text not null default 'work' check (kind in ('work', 'warmup'));

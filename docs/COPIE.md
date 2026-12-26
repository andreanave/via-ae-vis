# Copie di sicurezza e ripristino

Ogni 6 ore la Action `copia-sicurezza.yml` salva il database e i file dello storage, cifrati, su Cloudflare R2: un fornitore diverso
da Supabase. In caso di guasto si perdono al massimo circa 6 ore (GitHub può far partire i lavori programmati con un po' di ritardo).

| Cosa | Come |
|---|---|
| Database | tabelle `public` e `auth`, quindi anche utenti e password cifrate |
| File | PDF, foto, etichette, vocali: ognuno si carica una volta sola, le versioni sostituite restano |
| Cifratura | AES-256 con `gpg` e la password `BACKUP_PASSWORD`; anche i nomi dei file sono nascosti |
| Quanto restano | tutte per 14 giorni, poi una al giorno fino a 90 giorni. Un atleta cancellato sparisce dalle copie entro 90 giorni |
| Controlli | ogni copia viene riscaricata e riletta; la domenica si ripristina per intero in un Supabase temporaneo |

Non sono nella copia: segreti delle functions e impostazioni dei pannelli (elenco in [OPERAZIONI.md](OPERAZIONI.md#servizi-e-segreti)).
Struttura, regole e lavori programmati stanno nelle migrazioni; `schema.sql` c'è come riserva.

## Attivazione, una volta sola

1. Cloudflare › Storage & databases › R2: attivare R2 (chiede un metodo di pagamento anche per la quota gratuita di 10 GB).
2. Create bucket: nome `navelab-copie`, Location › Specify jurisdiction › European Union. Non si può cambiare dopo.
3. R2 › API Tokens › Create: permesso «Object Read & Write», solo sul bucket `navelab-copie`.
4. GitHub › Settings › Secrets and variables › Actions › New repository secret:

| Segreto | Valore |
|---|---|
| `R2_ENDPOINT` | indirizzo S3 **europeo**, `https://<id account>.eu.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | mostrati una volta sola alla creazione del token |
| `BACKUP_PASSWORD` | una password lunga, conservata **anche fuori da GitHub** |

5. Actions › «Copia di sicurezza» › Run workflow: devono finire verdi `copia` e `ripristino`.
6. Consigliato: nel bucket, Settings › Bucket lock rules, 14 giorni. Nessuno può cancellare le copie recenti, nemmeno con il token.

**Senza `BACKUP_PASSWORD` le copie non si aprono e GitHub non la fa rileggere.** Va tenuta in un gestore di password.
Se la si cambia, la vecchia serve ancora per le copie già fatte **e per i file già caricati**: svuotare la cartella `coaching/file/`,
così il giro dopo li ricarica con la nuova.

## Tenerla d'occhio

- Se una copia fallisce, GitHub scrive a chi ha modificato per ultimo gli orari nel file della Action.
- Con la repository privata le Action hanno minuti contati (sotto): se finiscono si fermano anche le copie. Ogni copia ne usa 3, circa 370 al mese.
- In una repository pubblica GitHub spegne i lavori programmati dopo 60 giorni senza modifiche: si riaccendono da Actions.
- Ogni copia legge tutto il database e quel traffico conta nei 5 GB al mese del piano gratuito. Il registro dice quanto pesa.
  Oltre 10 MB a copia conviene passare a 2 copie al giorno, oppure al piano a pagamento.

## Ripristinare

Servono Node, Supabase CLI, `aws`, `gpg` e `psql`. In una cartella cifrata, fuori dalla repository:

```bash
export S3_ENDPOINT=<R2_ENDPOINT> S3_BUCKET=navelab-copie AWS_ACCESS_KEY_ID=<…> AWS_SECRET_ACCESS_KEY=<…> BACKUP_PASSWORD=<…>
node scripts/copia-sicurezza.mjs scarica ../ripristino                          # l'ultima
node scripts/copia-sicurezza.mjs scarica ../ripristino 2026-12-23T19-17-00Z     # oppure una precisa
```

- **Qualche riga cancellata per sbaglio**: si cerca in `../ripristino/data.sql` e si rimette solo quella, con l'OK del proprietario.
- **Database perso**: progetto Supabase nuovo e [MIGRAZIONE.md, sezione D](MIGRAZIONE.md#d-altro-progetto-supabase), saltando
  l'esportazione: `data.sql` è `../ripristino/data.sql` e i file si ricaricano da `../ripristino/storage`.
- Una singola copia si apre anche senza lo script: `gpg -d <file>.gpg > copia.tar.gz`.

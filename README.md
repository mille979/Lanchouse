# Lanchouse

App web per gestire la casa in due: spesa e menù, bollette, faccende, manutenzione e dispositivi smart, con la casa in 3D come mappa per arrivare a tutto. Gira nel browser di Android e iPhone e si può aggiungere alla schermata Home.

## Cosa c'è

| Sezione | Cosa fa |
|---|---|
| **Casa** | Mappa 3D: tocchi il frigo e apri la dispensa, tocchi una stanza e vedi luci e faccende di quella stanza. La mappa può essere una scansione LiDAR. |
| **Cucina** | Menù di quante ricette vuoi, per due persone, in base a gusti, tempo, numero di passi della ricetta e cibo già in casa. La lista della spesa contiene solo ciò che manca. |
| **Conti** | Scadenze, archivio di PDF e foto delle bollette con lettura automatica, spese divise in due, durata della bombola. |
| **Da fare** | Faccende a rotazione, interventi con preventivi a confronto, checklist. |
| **Dispositivi** | Luci, clima, robot e sensori tramite Home Assistant. |

I dati restano nel telefono (IndexedDB). Il repository non contiene, e non deve contenere, dati personali.

## Avvio

```bash
npm install
npm run dev      # sviluppo
npm test         # prove della logica
npm run build    # versione da pubblicare, in dist/
```

`dist/` è un sito statico e funziona anche in una sottocartella. Va servito in **https**: senza, il telefono blocca fotocamera e uso offline.

## Limiti attuali

- **Due telefoni**: si allineano a mano, esportando e unendo un file da Impostazioni. La sincronizzazione automatica richiede un server.
- **Pagamenti**: l'app prepara i dati e segna chi ha pagato, ma il pagamento si fa dalla banca o dall'app IO.
- **Avvisi**: passano dal calendario del telefono (file .ics). Le notifiche push richiedono un server.
- **Lettura delle bollette**: riconosce importo, scadenza, tipo e QR pagoPA, ma va sempre controllata.
- **Home Assistant**: provato con un server simulato, non ancora con un impianto vero.

## Dove mettere le mani

- `src/lib/`: logica senza interfaccia (menù, bollette, pagoPA, faccende, database, Home Assistant).
- `src/views/`: una pagina per sezione; `HouseScene.tsx` è la mappa 3D, `scan.ts` importa la scansione.
- `src/ui/`: pezzi comuni.

Collegamenti possibili, strade scartate e fonti: [docs/INTEGRAZIONI.md](docs/INTEGRAZIONI.md).

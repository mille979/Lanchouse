# Integrazioni

Ricerca di dicembre 2026. Dove una cosa non è stata verificata, è scritto.

## Google Home, IKEA e Roborock

**Un'app web non può comandare Google Home.** Le [Home API](https://developers.home.google.com/apis) di Google esistono solo come librerie per app native, [Android](https://developers.home.google.com/apis/android/oauth) e [iOS](https://developers.home.google.com/apis/ios/oauth). Non risulta una versione per il web.

**Strada scelta: Home Assistant accanto a Google Home.** Non si migra niente: i dispositivi restano dove sono e Home Assistant li vede in parallelo. L'app parla con lui.

| Dispositivo | Come si collega | Note |
|---|---|---|
| Luci IKEA | L'hub DIRIGERA è un [bridge Matter](https://www.ikea.com/global/en/newsroom/innovation/ikea-dirigera-matter-bridge-240911): si attiva Matter nell'app IKEA e si aggiunge l'hub a Home Assistant | Alcuni sensori [non vengono esposti](https://community.home-assistant.io/t/dirigera-matter/992376). Il vecchio hub TRÅDFRI non è stato verificato |
| Roborock | [Integrazione ufficiale](https://www.home-assistant.io/integrations/roborock) con email e codice | Comandi locali quando possibile, cloud Roborock per la configurazione |
| Altri Matter | In Google Home, impostazioni del dispositivo, «App e servizi Matter collegati», [codice di associazione](https://support.google.com/googlehome/answer/13127223) | Il dispositivo resta anche in Google Home |

Serve un apparecchio sempre acceso: un vecchio PC, un Raspberry, oppure [Home Assistant Green](https://www.nabucasa.com/news/2026-01-08-green-pricing-change/) (listino 179 €).

**Serve anche un indirizzo https per Home Assistant**, perché un sito https non può parlare con uno http. Le strade sono Nabu Casa (abbonamento) o Tailscale.

### Come collegarlo

1. Installa Home Assistant e aggiungi DIRIGERA e Roborock.
2. Assegna i dispositivi alle aree, con gli stessi nomi delle stanze nell'app.
3. Nell'app: Dispositivi, Collega, poi scegli cosa portare nella mappa.

### Alternativa senza apparecchio in più

Racchiudere questa app in un guscio nativo che usa le Home API. Serve codice Kotlin e Swift, un Mac e un account sviluppatore Apple. Per la prova Google ammette fino a 100 utenti senza certificazione. Non è verificato che il Roborock sia comandabile da lì.

## Scansione LiDAR

Serve un iPhone Pro (dal 12 Pro) o un iPad Pro: gli altri non hanno il sensore.

- **[Polycam](https://learn.poly.cam/hc/en-us/articles/27756102599572-What-File-Types-Can-Polycam-Export)**: il piano gratuito esporta GLTF, che è ciò che serve. Le planimetrie DXF e PDF sono nei piani Business.
- **[UGScan](https://apps.apple.com/app/id1635980027)**: alternativa che esporta GLB.

1. Scansiona tutta la casa in una volta sola, con le porte aperte e le luci accese, camminando piano.
2. Esporta in GLTF e salva il file `.glb` nell'app File.
3. Nell'app: Casa, matita, «Scansione LiDAR», Carica. Pavimento e inclinazione dei muri si trovano da soli.
4. Trascina la scansione sotto le stanze, poi tira le stanze finché combaciano: servono a sapere cosa hai toccato.

Provato con scansioni di esempio generate al computer (GLB semplice, Draco e Meshopt), non ancora con un'esportazione vera di Polycam.

## Bollette e pagamenti

- **Lettura**: avviene nel telefono (pdf.js, Tesseract, zxing). Nessun documento viene inviato a servizi esterni.
- **pagoPA**: il QR dell'avviso segue un [formato pubblico](https://docs.pagopa.it/avviso-pagamento/allegato-2/specifiche-tecniche/dati-per-il-pagamento/codice-qr). L'app lo legge e prepara codice avviso, ente e importo.
- **Pagare dall'app**: no. Avviare pagamenti richiede un'autorizzazione da prestatore di servizi di pagamento.
- **Leggere i movimenti del conto**: possibile più avanti con [Enable Banking](https://enablebanking.com/docs/api/linked-accounts/), gratuito per i propri conti. Richiede un server; la copertura delle banche italiane non è verificata.

## Cucina

- **Codici a barre**: [Open Food Facts](https://world.openfoodfacts.org), gratuito. Il collegamento è scritto ma non provato dal vivo.
- **Supermercati**: non risultano API ufficiali in Italia, quindi i prezzi arrivano dallo scontrino inserito a mano.
- **[Mealie, Tandoor e Grocy](https://sumguy.com/mealie-vs-tandoor-vs-grocy/)**: ottimi ma sono applicazioni complete con un proprio server. La logica che serviva (menù per due, dispensa, lista) è scritta qui.

## Mappa 3D

Valutati [Pascal Editor](https://github.com/pascalorg/editor) (MIT) e react-planner: sono editor per progettare case, più pesanti di quanto serva a una mappa da telefono. La scena è scritta con three.js e React Three Fiber.

## iPhone

- Le [notifiche push](https://webkit.org/?p=13878) funzionano solo se l'app è nella schermata Home e serve un server che le spedisca.
- Una app web non compare nel menu Condividi di iOS: le bollette si caricano dal bottone nell'app.

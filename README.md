# Helper Bilancio Agesci

Applicazione personale e non ufficiale per inserire operazioni di Prima Nota su `bilancio.agesci.it`.

## Uso

Apri l'app su HTTPS oppure avvia un server locale con `python3 -m http.server 8000` e visita `http://localhost:8000`. L'installazione PWA e il service worker richiedono HTTPS o localhost.

Accedi con le credenziali BuonaStrada, seleziona anno e incarico, quindi apri **Aggiungi entrata/uscita**. Sono disponibili modelli salvati nel browser e un selettore per il tema chiaro/scuro. Per modificare un modello, premi **Modifica**, aggiorna i campi nella schermata separata e premi **Salva modifiche**; usa il gesto o tasto indietro per annullare. Data e importo non vengono modificati da questa schermata. I menu di selezione mostrano le voci complete con testo compatto e un campo di ricerca; si chiudono con il pulsante Chiudi, Escape o il tasto indietro del dispositivo. Nella schermata operazione il tasto di sistema, il gesto indietro o il tasto Escape torna alla schermata precedente; le notifiche si chiudono dopo tre secondi o con uno swipe. L'accesso e il salvataggio delle operazioni richiedono una connessione a `bilancio.agesci.it`.

Per rinnovare automaticamente la sessione, il nome utente e la password vengono salvati in `localStorage`, sul dispositivo. Usa l'app solo su un dispositivo personale. Per rimuovere le credenziali salvate, elimina i dati del sito o dell'app dal browser; **Esci** interrompe la sessione ma non cancella la password salvata.

## Mappatura Tipologie

Dalla dashboard apri **Mappatura Tipologie**. I pulsanti **Grafo entrate** e **Grafo uscite** selezionano due layer separati: ciascuno mostra solo le proprie schede, i collegamenti e le tipologie Scout del relativo verso. Le categorie possono essere presenti in entrambi, con posizioni e collegamenti indipendenti. I pannelli ai lati del grafo contengono tipologie Scout e categorie. Tocca o trascina le voci nel grafo; trascina il punto di una scheda sul punto dell’altra per collegarle, oppure tocca i due punti in successione. Usa la rotellina del mouse, i pulsanti + e − o il gesto con due dita per ingrandire e ridurre il grafo. Trascina lo sfondo per spostarti liberamente, oppure usa **Centra** per ritrovare tutte le schede. Tieni premuto **Shift** e trascina sullo sfondo per selezionare più schede; poi trascina una scheda selezionata per spostarle insieme. Shift e clic su una scheda la aggiunge o rimuove dalla selezione. Un pallino accanto a ogni voce indica il numero di collegamenti. Dalla dashboard, **Gestione categorie** consente di aggiungere, modificare ed eliminare le categorie reali del Tool Bilancio nel contesto selezionato. La cancellazione richiede conferma; le associazioni locali alle categorie eliminate non vengono più applicate. In caso di esito incerto le modifiche vengono bloccate finché non verifichi sul Tool per evitare ripetizioni. Ogni nodo può avere più collegamenti; puoi eliminare una relazione toccando la linea nel grafo o rimuovere il nodo con tutti i suoi collegamenti. Trascina l'etichetta di un nodo per spostarlo. Sul telefono scorri il grafo orizzontalmente.

Il pulsante **Esporta** scarica un file JSON con nodi, collegamenti, nomi e identificativi, senza credenziali o dati dell’account. Il file è destinato alla revisione e a una futura integrazione nell’app: esportarlo non rende la mappatura automaticamente condivisa. Verifica le voci non più disponibili prima di usarlo.

Le associazioni sono salvate solo sul dispositivo, separate per socio, anno e contesto (incarico e unità); non vengono condivise con il Tool o con altri dispositivi e si perdono cancellando i dati del browser. Le voci non più disponibili nel contesto non vengono applicate. La mappatura usa solo tipologie Scout e distingue entrate da uscite; le tipologie Ministero non sono incluse nel grafo.

Nell'operazione manuale e nell'import PDF la selezione di una voce con un solo collegamento compila l'altra; con più collegamenti limita le opzioni alle voci collegate. Se non ci sono collegamenti non applica filtri, e la categoria resta facoltativa. Il PDF mostra la categoria su ogni riga: inizialmente viene proposta quando il nome della banca corrisponde esattamente e in modo univoco a una categoria del Tool. I giroconti non usano la mappatura. Controlla sempre tipologia e categoria prima di confermare il caricamento.

## Importazione estratto conto

Dalla dashboard apri **Carica operazioni da estratto conto** e scegli un PDF con testo selezionabile e il conto di destinazione. È supportato il formato dell'esempio fornito, con colonne Data contabile, Operazione, Contabilizzato, Categoria e Importo; PDF di altre banche, scansioni e file protetti potrebbero non essere riconosciuti. Il PDF viene analizzato localmente, non viene caricato sul server né conservato dall'app.

Per ogni riga modifica la descrizione direttamente e scegli la tipologia di entrata o uscita dal relativo menu. Per un trasferimento seleziona **Giroconto** e scegli l’altro conto abilitato: per un’uscita è la destinazione, per un’entrata è l’origine. La tipologia non è richiesta. Lo specchietto flottante conta le operazioni con tipologia o altro conto assegnato; il link sotto il conto porta alla prima operazione non contabilizzata. La categoria della banca viene proposta solo se il nome coincide in modo univoco; puoi selezionarla o lasciarla vuota. Le righe non contabilizzate dalla banca hanno un bordo rosso e possono essere rimosse dalla lista con una pressione prolungata e conferma, oppure con il pulsante Rimuovi dalla lista; non vengono eliminate dalla banca. Le date fuori dall'anno o dal periodo di attività del conto impediscono l'invio.

Dopo aver verificato tutte le righe, conferma il caricamento. Ogni operazione ordinaria importata riporta `HelperBA` nel campo note, senza modificare descrizione o categoria. I giroconti sono inviati separatamente come tali e riportano nelle note `HelperBA` e la descrizione (massimo 255 caratteri complessivi). Le operazioni sono inviate una alla volta; in caso di errore o risposta incerta l'invio si ferma, senza ritentare automaticamente. Controlla nel Tool Bilancio quelle già registrate prima di avviare un nuovo import, per evitare duplicati. La bozza con righe, modifiche e stato viene salvata automaticamente nella memoria locale del browser, associata a socio, anno e contesto selezionato; il PDF e le credenziali non fanno parte della bozza. Riaprendo l'app nello stesso browser e contesto viene ripristinata. Usa **Elimina bozza** per cancellarla; la sostituzione con un altro PDF richiede conferma. Se il caricamento era già iniziato, la bozza ripristinata resta bloccata: verifica le operazioni nel Tool prima di eliminarla e iniziare un nuovo estratto. Se il salvataggio locale non è disponibile l'app avvisa e blocca l'invio per proteggere dallo stato incerto. La cancellazione dei dati del browser elimina anche le bozze; chi usa lo stesso dispositivo e profilo browser potrebbe accedervi.

Il lettore PDF usa PDF.js 4.10.38 (licenza Apache 2.0, `vendor/pdfjs/LICENSE`).

## Sicurezza

L'app non è sviluppata da AGESCI e usa API che possono cambiare. Non condividere le credenziali o il token; verifica le operazioni sul sito ufficiale prima della chiusura dell'anno sociale.

Nel grafo, **Allinea alla griglia** allinea una volta le card del verso visualizzato. La casella accanto attiva l’allineamento automatico: allinea subito il grafo corrente e aggancia alla griglia le card aggiunte o spostate, anche in selezione multipla. La preferenza resta salvata sul dispositivo; l’altro grafo non viene modificato finché non lo si allinea o si spostano le sue card.

Su desktop i pulsanti **Indietro** nelle schermate di operazione, modifica modello e import PDF tornano alla schermata precedente; il grafo mantiene la freccia dedicata. Su mobile restano disponibili il gesto e il tasto indietro del dispositivo. Durante il caricamento delle operazioni l'uscita dall'import è bloccata per sicurezza.

Le conferme di rimozione nel grafo usano finestre integrate nell’app, con colori adattati al tema. Gli avvisi operativi sono centrali e non bloccano l’interazione.

Il carattere Roboto è incluso localmente nell’app (normale e corsivo, SIL Open Font License); è disponibile anche offline dopo l’installazione della cache. La licenza è in `vendor/roboto/OFL.txt`.

L'interfaccia usa i colori e la struttura del restyling Emergent, con superfici e ombre morbide; la modalità scura è predefinita e il selettore mantiene la preferenza chiara o scura sul dispositivo. Gli stili sono in `ui-emergent.css`, incluso nella cache offline. Il restyling non modifica le operazioni, le bozze o le mappature salvate.

## Prima nota

Dalla dashboard apri **Mostra prima nota** per consultare le operazioni restituite dal Tool Bilancio per anno e contesto selezionati. La schermata offre ricerca, aggiornamento, modifica ed eliminazione delle operazioni ordinarie quando consentito dal contesto. Alcune operazioni possono essere raggruppate dal Tool. È necessaria la connessione: le operazioni non vengono memorizzate offline.

### Ricevuta facoltativa
Nella nuova operazione si può scegliere una foto dalla fotocamera oppure un file immagine o PDF. Prima del salvataggio l’app cerca i codici R nella prima nota visibile e aggiunge il successivo alle note e al nome generato della ricevuta. Dopo il salvataggio confermato tenta la condivisione automatica; se il browser la blocca, sono disponibili un nuovo tentativo o il download. La numerazione è locale e non garantisce unicità tra dispositivi: gli utenti possono vedere solo una parte della prima nota e due salvataggi contemporanei possono scegliere lo stesso codice. La condivisione non è un allegato al Tool e l’app non può verificare il salvataggio su Drive. La ricevuta rimane temporaneamente in memoria: chiudendo o ricaricando la pagina non è conservata. Per la condivisione di file servono HTTPS e un browser compatibile; Drive deve comparire tra le destinazioni del dispositivo.

Le operazioni ordinarie modificabili nella prima nota possono essere modificate o eliminate con conferma. Saldi iniziali, movimenti raggruppati e casi speciali rimangono esclusi. Se l’esito non è verificabile, l’app blocca altre modifiche nello stesso contesto finché l’utente non controlla sul Tool.

# MetodiViz

Applicazione web locale per studiare le dimostrazioni del corso di Metodi Matematici attraverso grafici interattivi 3D, 2D e nel piano complesso. Funziona interamente nel browser, senza backend esterni.

Il progetto è alla versione `0.6.0`: oltre a tutte le 18 dimostrazioni del corso e ai 9 laboratori da lavagna (inclusi Taylor 2D, Schwarz/Peano, olomorfia conforme e singolarità), integra piano tangente e paraboloide di Taylor al 2° ordine in 3D, sezione direzionale rotante, mini-mappa 2D delle curve di livello, spettro ed errore L² di Fourier, somme di Darboux 1D, griglia conforme complessa, modalità esame orale con timer e mappa dei teoremi, note personali, Undo/Redo, misure visive in Sandbox, salvataggio automatico della bozza Sandbox, auto-aggiornatore con conferma utente, esportazione PNG/SVG e stampa PDF.

## Stato delle dimostrazioni

Tutte le 18 dimostrazioni dei quattro blocchi del corso e i 5 laboratori aggiuntivi sono attivi con passaggi sincronizzati e misure live:

| Blocco | Dimostrazioni incluse |
| :--- | :--- |
| 1. Calcolo differenziale in R^n | `06` Funzione implicita, `07` Funzione inversa |
| 2. Curve, superfici e integrali | `01` Rettificabilità e lunghezza di una curva, `02` Condizioni di integrabilità, `03` Formula di Gauss-Green, `04` Divergenza in 2D, `05` Stokes in 2D |
| 3. Serie di Fourier | `16` Seno cardinale, `17` Lemma di Riemann, `18` Teorema di Fourier |
| 4. Analisi complessa | `08` Numeri complessi, `09` Modulo e forma trigonometrica, `10` Formula di Eulero, `11` Cauchy-Riemann, `12` Teorema di Cauchy, `13` Formula integrale di Cauchy, `14` Teorema dei residui, `15` Lemma di Jordan |

Chi vuole aggiungere nuovi esempi o estendere i visualizzatori può leggere [CONTRIBUTING.md](CONTRIBUTING.md).

## Cosa puoi fare nell'app

La modalità Studio Dimostrazioni affianca enunciato, ipotesi e passaggi in KaTeX al visualizzatore grafico sincronizzato. Ogni passaggio aggiorna automaticamente parametri e sovrapposizioni sulla scena (poligonali inscritte, fetta verticale di Leibniz, tagli che si elidono, nucleo di Dirichlet). È disponibile anche una modalità lavagna che nasconde i passaggi successivi per esercitarsi a ricostruire la dimostrazione a voce.

La modalità Sandbox permette di costruire scene personali in due modi sincronizzati: tramite schede visive con input matematico MathLive (scrivi comandi LaTeX e vedi subito la formula tipografica) oppure scrivendo direttamente nel linguaggio testuale MathScene DSL. Le scene possono essere esportate e reimportate come file `.mmath`.

Tutti e tre i visualizzatori rispondono direttamente al mouse senza scrivere codice:

- Nella vista 3D puoi ruotare a 360 gradi, cambiare proiezione (`3D`, `XY`, `XZ`, `YZ`), attivare il wireframe, scegliere la modalità colore (`Altezza`, `Unico`, `Neutro`), tagliare la superficie con un piano orizzontale `z = c` o una sezione verticale direzionale `v`, affiancare la mini-mappa 2D delle curve di livello, confrontare piano tangente e paraboloide di Taylor al 2° ordine, ed esportare PNG.
- Nella vista 2D puoi fare pan e zoom sul cursore, attivare `Scala 1:1`, mappa rotore, rettangoli di Darboux / integrale su `[a, b]`, spettro delle armoniche e test su 4 segnali di Fourier, sonde su curve di livello e domini, ed esportare PNG o SVG vettoriale.
- Nella vista del piano complesso puoi alternare tra `Senza colori`, `Sfumato` e `Isolinee` (con legenda fase/modulo), attivare `Griglia f(z)` per osservare la conformità delle trasformazioni olomorfe, leggere `z` e `f(z)` con la sonda, aggiungere o trascinare poli e contorno `C`, ed esportare PNG o SVG.

## Requisiti e avvio

Serve `Node.js` (versione 20 o superiore) con `npm`.

```bash
git clone <url-del-repository>
cd MetodiMatematiciSoftware
npm install
npm run dev
```

Su Windows puoi fare doppio clic su `avvia.bat`, su macOS o Linux puoi eseguire `./avvia.sh`. Entrambi installano le dipendenze se mancanti e aprono l'applicazione nel browser. Durante `npm install`, lo script `postinstall` copia localmente i font e i suoni di MathLive in `public/mathlive/` in modo che l'editor funzioni anche offline.

## Comandi di sviluppo

| Comando | Scopo |
| :--- | :--- |
| `npm run dev` | Avvia il server di sviluppo Vite |
| `npm test` | Esegue la suite di test Vitest (parser LaTeX, numerica, DSL, integrità dimostrazioni) |
| `npm run typecheck` | Controlla i tipi TypeScript senza generare file |
| `npm run build` | Esegue il check dei tipi e genera il bundle statico in `dist/` |
| `npm run preview` | Avvia il server locale sul bundle compilato |
| `npm run update` | Verifica e applica aggiornamenti da GitHub da terminale |

## Struttura delle cartelle

```text
MetodiMatematiciSoftware/
├── docs/                 Documentazione DSL e architettura
├── scripts/              Script di supporto (copia asset MathLive in postinstall)
├── src/
│   ├── engine/
│   │   ├── dsl/          Parser, serializzatore, preset e runtime MathScene DSL
│   │   ├── latex/        Tokenizer e parser LaTeX verso AST
│   │   └── math/         Aritmetica complessa, valutatore AST e calcolo numerico
│   ├── proofs/           Definizione delle 4 dimostrazioni pilota e catalogo delle 18
│   ├── styles/           Variabili tema scuro/chiaro e layout
│   ├── ui/               Componenti React (Studio, Sandbox, input MathLive, KaTeX)
│   └── visualizers/      Motori grafici View3D, View2D e ViewComplex
├── tests/                Test unitari Vitest
├── avvia.bat             Avvio rapido su Windows
└── package.json
```

Documentazione aggiuntiva:

- Sintassi completa del linguaggio e dei comandi LaTeX supportati: [docs/GUIDA_DSL.md](docs/GUIDA_DSL.md)
- Panoramica tecnica del motore e delle scelte implementative: [docs/ARCHITETTURA.md](docs/ARCHITETTURA.md)
- Registro delle modifiche: [CHANGELOG.md](CHANGELOG.md)

## Contribuire

Le proposte di correzione, le segnalazioni di bug e le nuove dimostrazioni sono benvenute. Leggi [CONTRIBUTING.md](CONTRIBUTING.md) per capire come è strutturata una dimostrazione e quali verifiche eseguire prima di aprire una pull request.

## Licenza

Questo progetto è distribuito sotto licenza GNU AGPL-3.0. Vedi [LICENSE](LICENSE).

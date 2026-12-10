# Changelog

Tutte le modifiche rilevanti al progetto vengono documentate in questo file.

## 0.4.0 (2026-12-10)

Ottimizzazione colori e contrasto, sezioni 3D estratte, controlli Sandbox completi e miglioramento UX.

### Aggiunto
- Modulo `colorPalettes.ts` con palette percettive calibrate per superfici 3D (`Altezza`, `Unico`, `Neutro`), adattamento automatico del contrasto su tema chiaro (`adaptPlotColor`) ed estrattore Marching Squares condiviso (`extractLevelSegments2D`).
- Curva di livello 3D estratta dinamicamente sul piano di sezione `z = c` in `View3D`, pulsante `Salva PNG` in tutti e tre i visualizzatori (`3D`, `2D`, `Complesso`) e legenda fase/modulo nel piano complesso.
- Controllo `Scala 1:1` e toggle `Mappa rotore` in `View2D`, oltre a sonda estesa su `levelset` (valore e gradiente) e `domain` (`dentro`/`fuori`).
- Animazione `Play/Pause` sui parametri slider in `SceneViewport` e pulsante `Ripristina` nei passaggi delle dimostrazioni.
- Pannello laterale ridimensionabile tramite separatore trascinabile/da tastiera (`useSplitWidth`), barra di avanzamento visiva in `ProofStudio`, persistenza di tema e ultima dimostrazione selezionata.
- Modifica grafica completa in Sandbox: selettore colore su ogni oggetto, intervalli assi e parametri configurabili, aggiunta e modifica numerica di `point`, `pole` e `contour`, più condivisione tramite URL (`#scene=...` in `shareUrl.ts`).
- Supporto LaTeX per coniugato `\bar{z}` / `\overline{z}`, `\tanh(z)` complesso, `log10` e `atan2`, più 2 nuovi preset nella Sandbox (totale 10).

## 0.3.0 (2026-11-25)

Superfici parametriche, curve di livello, laboratori da lavagna e persistenza locale.

### Aggiunto
- Nuovi tipi oggetto `parametric` (superfici parametriche 3D in `(u, v)` su `View3D`) e `levelset` (curve di livello 2D con algoritmo Marching Squares su `View2D`) supportati da DSL parser, serializzatore e schede visive.
- Calcolo numerico della matrice Hessiana 2D (`hessian2D` e misure `hessianDet`, `hessianFxx`, `hessianClass`).
- Cinque laboratori da lavagna (`L1`..`L5`) su controesempio di differenziabilità, criterio di Sylvester, moltiplicatori di Lagrange, toro parametrico e Jacobiano polare, più 3 nuovi preset nella Sandbox.
- Ricerca e filtri per docente o stato nell'indice, salvataggio locale delle dimostrazioni ripassate (`localStorage`) e libreria personale `Le mie scene salvate` nella Sandbox.
- Script di avvio `avvia.sh` per macOS/Linux e separazione dei chunk di build (`react`, `three`, `katex`, `mathlive`) in `vite.config.ts`.

## 0.2.0 (2026-11-25)

Copertura completa di tutte le 18 dimostrazioni del corso e revisione UI/UX.

### Aggiunto
- Implementate tutte le 14 dimostrazioni restanti (`02`, `04`, `05`, `06`, `07`, `08`, `09`, `10`, `11`, `12`, `13`, `15`, `16`, `17`) sincronizzate con i visualizzatori 3D, 2D e complesso.
- Esteso il motore numerico (`src/engine/math/numerics.ts` e `runtime.ts`) con somme di Darboux 2D, verifica del teorema della divergenza, integrali 1D su plot, formula integrale di Cauchy e integrale sulla semicirconferenza di Jordan.
- File `DESIGN.md` con palette WCAG AA verificata, tipografia serif per teoremi e supporto responsive a tre breakpoint (desktop, tablet con drawer, mobile con switcher dedicato).

### Modificato
- Migliorata l'accessibilità da tastiera (skip link, focus visibile, bottoni nativi per passaggi e modali, `aria-pressed` / `aria-selected`) e corretto il contrasto di MathLive in tema scuro.
- Aggiornati i riferimenti di licenza a GNU AGPL-3.0.

## 0.1.0 (2026-11-25)

Prima release pubblica (MVP).

### Aggiunto
- Motore di parsing LaTeX verso AST e valutatore numerico reale e complesso in TypeScript (`src/engine/`).
- Linguaggio dichiarativo `MathScene DSL` con parser, serializzatore bidirezionale, 5 preset pronti e import/export `.mmath`.
- Visualizzatore `View3D` con orbita 360 gradi, viste rapide, wireframe, piano di sezione `z = c`, sonda gradiente e piano tangente al clic.
- Visualizzatore `View2D` con pan/zoom, sonda rotore/divergenza, punti trascinabili, linee di flusso RK4 e sovrapposizioni per Gauss-Green e Fourier.
- Visualizzatore `ViewComplex` con domain coloring, sonda complessa, aggiunta e trascinamento dei poli, contorno spostabile e ridimensionabile.
- Editor matematico visivo basato su MathLive con copia automatica degli asset locali in `postinstall`.
- Quattro dimostrazioni pilota interattive (`01`, `03`, `14`, `18`) con modalità lavagna per il ripasso orale e catalogo completo delle 18 dimostrazioni del corso.
- Suite di test Vitest (15 test in 4 file) e configurazione CI GitHub Actions.

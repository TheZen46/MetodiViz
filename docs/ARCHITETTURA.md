# Architettura tecnica

MetodiViz è una single-page application scritta in TypeScript con React e Vite. Tutto il parsing matematico, il calcolo numerico e il rendering grafico avvengono nel browser dell'utente.

## Flusso dei dati

1. Input dell'utente o definizione di una dimostrazione:
   - Le dimostrazioni guidate (`src/proofs/`) e i laboratori da lavagna (`src/proofs/labs.ts`, `EXAM_LABS`) forniscono oggetti `ProofDefinition` con una `SceneSpec` per ogni passaggio.
   - Nella Sandbox (`src/ui/SandboxWorkspace.tsx`) l'utente modifica la `SceneSpec` tramite le schede visive (con `<math-field>` di MathLive) oppure editando il testo DSL, e può salvare o ricaricare scene personalizzate.
   - `parseDsl` e `serializeSceneToDsl` (`src/engine/dsl/`) mantengono allineati testo DSL e stato strutturato `SceneSpec`.
2. Compilazione delle espressioni (`src/engine/latex/latexParser.ts`):
   - Le stringhe LaTeX vengono normalizzate e convertite in un albero sintattico (`ExprNode`).
   - Non viene mai usato `eval()` o `new Function()`, in modo da evitare rischi di esecuzione arbitraria e problemi con le Content Security Policy.
3. Valutazione e calcolo numerico (`src/engine/math/`):
   - `evaluator.ts` valuta gli AST sia su numeri reali (`evalReal`) sia su numeri complessi (`evalComplex`).
   - `numerics.ts` fornisce derivate parziali finite centrate, matrice Hessiana e classificazione 2D (`hessian2D`), quadratura di Simpson composita 1D, integrali doppi su domini normali per Gauss-Green, tracciamento RK4 per linee di flusso 2D, integrali di contorno e stima dei residui, coefficienti e nucleo di Dirichlet per Fourier.
   - `domainColoring.ts` calcola i bound conformi 1:1 (`getEffectiveComplexBounds`) e il buffer RGBA del piano complesso con tre modalità (`off`, `smooth` continuo senza salti a dente di sega, `contours` con isolinee antialiasate tramite gradiente screen-space).
   - `runtime.ts` combina `SceneSpec` e valori correnti degli slider per calcolare le misure mostrate nella barra inferiore (incluse `hessianDet`, `hessianFxx`, `hessianClass`).
4. Visualizzazione (`src/visualizers/`):
   - `View3D.tsx` usa Three.js con `camera.up.set(0, 0, 1)` per rispettare la convenzione matematica con asse `Z` verticale, `OrbitControls`, `Raycaster` per sonda e piano tangente, e `ResizeObserver` per adattarsi al pannello divisibile. Supporta sia superfici cartesiane `z = f(x, y)` sia superfici parametriche `parametric` su griglia `(u, v)` tramite `buildIndexedMesh`.
   - `View2D.tsx` usa un Canvas HTML5 scalato per `devicePixelRatio` per disegnare domini normali, frecce orientate sui bordi, curve di livello (`levelset`) estratte con Marching Squares su griglia 64x64, campi vettoriali, linee di flusso RK4 e somme di Fourier.
   - `ViewComplex.tsx` applica scala conforme 1:1 tra assi reali e immaginari e usa un buffer offscreen adattivo per il domain coloring (`Senza colori`, `Sfumato`, `Isolinee`) sovrapposto a un Canvas Hi-DPI con etichette dotate di alone di contrasto per contorno, poli trascinabili, circonferenze `C_k` e tagli `T_k`.

## Scelte implementative rilevanti

- Gestione offline di MathLive: invece di appoggiarsi a CDN esterni, `scripts/copy-mathlive-assets.mjs` copia `fonts/` e `sounds/` da `node_modules/mathlive/dist/` dentro `public/mathlive/` in fase di `postinstall`. `MathLatexInput.tsx` configura `MathfieldElement.fontsDirectory` e `soundsDirectory` su `/mathlive/...`.
- Pulizia delle risorse WebGL: `View3D.tsx` esegue `dispose()` su geometrie e materiali ad ogni ricostruzione della scena dinamica e del piano tangente per evitare memory leak quando si muovono gli slider rapidamente.
- Persistenza locale (`localStorage`): `ProofStudio.tsx` salva lo stato di avanzamento delle dimostrazioni studiate nella chiave `metodiviz.studied.v1`, `SandboxWorkspace.tsx` salva la libreria locale `Le mie scene salvate` nella chiave `metodiviz.savedScenes.v1` e `ViewComplex.tsx` salva la modalità di colorazione nella chiave `metodiviz.complexColorMode.v1`.
- Suddivisione del bundle (`vite.config.ts`): `build.rollupOptions.output.manualChunks` separa `react`, `three`, `katex` e `mathlive` in chunk dedicati (con `chunkSizeWarningLimit: 900`) per velocizzare caricamento e caching.
- Compatibilità dei test: tutta la directory `src/engine/` e i dati delle dimostrazioni in `src/proofs/` sono indipendenti dal DOM, così Vitest può testarli in ambiente Node puro senza browser headless.

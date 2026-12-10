import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { applyUpdate, checkForUpdates } from './updaterCore.mjs';

const cwd = process.cwd();
console.log('Verifica aggiornamenti MetodiViz su origin...');
const status = checkForUpdates(cwd);

if (!status.supported || status.status === 'offline') {
  console.log('Controllo non disponibile offline (nessuna connessione o origin non raggiungibile).');
  process.exit(0);
}

if (status.status === 'up-to-date') {
  console.log(`MetodiViz è già aggiornato (v${status.currentVersion}, commit ${status.localSha}).`);
  process.exit(0);
}

console.log(
  `Trovato aggiornamento: v${status.currentVersion} (${status.localSha}) -> v${status.latestVersion} (${status.remoteSha}), ${status.commitsBehind} commit indietro.`
);
if (status.changelog.length > 0) {
  console.log('Ultime modifiche:');
  for (const msg of status.changelog) {
    console.log(`  - ${msg}`);
  }
}

if (!status.canAutoApply) {
  console.log(
    'Sono presenti modifiche locali su file tracciati: aggiornamento automatico sospeso per proteggere il tuo lavoro.'
  );
  process.exit(1);
}

const rl = readline.createInterface({ input, output });
const answer = (await rl.question('Vuoi aggiornare ora mantenendo intatti i tuoi dati? [s/N] '))
  .trim()
  .toLowerCase();
rl.close();

if (answer !== 's' && answer !== 'si' && answer !== 'sì' && answer !== 'y' && answer !== 'yes') {
  console.log('Aggiornamento annullato dall’utente.');
  process.exit(0);
}

console.log('Applicazione aggiornamento in corso...');
const res = applyUpdate(cwd, { rebuildDist: false });
if (!res.ok) {
  console.error(`Errore: ${res.error}`);
  process.exit(1);
}

console.log(`Aggiornamento completato alla versione v${res.updatedVersion}!`);
if (res.depsUpdated) console.log('Dipendenze npm aggiornate.');

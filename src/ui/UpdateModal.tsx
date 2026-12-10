import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  UpdateApplyResult,
  UpdateCheckResult,
  applyAppUpdate,
  buildFullUserBackupJson,
  getUpdateTargetKey,
  skipUpdateTarget,
} from '../engine/updater/updateClient';

interface UpdateModalProps {
  open: boolean;
  onClose: () => void;
  info: UpdateCheckResult | null;
  checking: boolean;
  onRecheck: () => Promise<void>;
}

async function waitForServerAndReload() {
  for (let attempt = 0; attempt < 15; attempt++) {
    await new Promise((r) => window.setTimeout(r, 500));
    try {
      const res = await fetch('/', { cache: 'no-store' });
      if (res.ok) {
        window.location.reload();
        return;
      }
    } catch {
      // Wait for Vite dev/preview restart or build completion
    }
  }
  window.location.reload();
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  onClose,
  info,
  checking,
  onRecheck,
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [applying, setApplying] = useState(false);
  const [applyResult, setApplyResult] = useState<UpdateApplyResult | null>(null);

  useEffect(() => {
    if (!open) {
      setApplying(false);
      setApplyResult(null);
      return;
    }
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !applying) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previousFocusRef.current?.focus();
    };
  }, [open, applying, onClose]);

  if (!open) return null;

  const handleApply = async () => {
    setApplying(true);
    setApplyResult(null);
    try {
      const backupJson = buildFullUserBackupJson();
      const res = await applyAppUpdate(backupJson);
      setApplyResult(res);
      if (res.ok) {
        await waitForServerAndReload();
      } else {
        setApplying(false);
      }
    } catch (err) {
      setApplyResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Errore imprevisto durante aggiornamento.',
      });
      setApplying(false);
    }
  };

  const handleSkip = () => {
    if (info) {
      skipUpdateTarget(getUpdateTargetKey(info));
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={applying ? undefined : onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="update-modal-title">Aggiornamenti MetodiViz</h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn"
            disabled={applying}
            onClick={onClose}
            aria-label="Chiudi finestra aggiornamenti"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <div className="update-notice-box">
            <ShieldCheck size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Progressi di studio, note personali, scene salvate e il lavoro aperto nella Sandbox
              vengono salvati automaticamente prima di aggiornare e restano intatti.
            </span>
          </div>

          {checking ? (
            <div className="update-status-card" role="status">
              Verifica degli aggiornamenti in corso...
            </div>
          ) : applyResult?.ok ? (
            <div className="update-status-card" role="status">
              <strong>
                Aggiornamento completato alla v{applyResult.updatedVersion}!
              </strong>
              <p style={{ margin: '6px 0 0' }}>
                Ricaricamento automatico dell’applicazione con i tuoi dati mantenuti...
              </p>
            </div>
          ) : !info || info.status === 'offline' ? (
            <div className="update-status-card">
              <strong>Controllo offline non disponibile</strong>
              <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>
                Versione locale installata: v{info?.currentVersion ?? __APP_VERSION__}. Verifica la
                connessione internet oppure riprova tra poco.
              </p>
            </div>
          ) : info.status === 'up-to-date' ? (
            <div className="update-status-card">
              <strong>MetodiViz è aggiornato (v{info.currentVersion})</strong>
              <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>
                {info.localSha
                  ? `Stai usando l’ultima revisione disponibile (${info.localSha} su ${info.branch ?? 'main'}).`
                  : 'Non ci sono nuovi aggiornamenti disponibili su GitHub.'}
              </p>
            </div>
          ) : (
            <div className="update-status-card">
              <strong>
                Nuovo aggiornamento disponibile: v{info.currentVersion} -&gt; v{info.latestVersion}
              </strong>
              <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>
                {info.commitsBehind > 0
                  ? `${info.commitsBehind} nuovi commit rispetto alla tua versione locale${info.remoteSha ? ` (${info.remoteSha})` : ''}.`
                  : 'È presente una nuova versione su GitHub.'}
              </p>

              {info.changelog.length > 0 && (
                <ul className="update-changelog">
                  {info.changelog.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              )}

              {info.status === 'dirty-worktree' && (
                <div className="callout warning">
                  <strong>Modifiche locali rilevate:</strong> alcuni file del codice risultano
                  modificati localmente. Per non rischiare di sovrascriverli, l’aggiornamento con un
                  clic è disabilitato; puoi aggiornare manualmente dopo aver salvato le tue modifiche.
                </div>
              )}
            </div>
          )}

          {applyResult && !applyResult.ok && (
            <div className="diag-box" role="alert">
              <strong>Aggiornamento non completato:</strong> {applyResult.error}
            </div>
          )}

          <div className="modal-actions">
            {!checking && !applyResult?.ok && (
              <>
                {info &&
                  (info.status === 'update-available' || info.status === 'dirty-worktree') && (
                    <>
                      {info.canAutoApply ? (
                        <button
                          type="button"
                          className="primary-btn"
                          disabled={applying}
                          onClick={handleApply}
                        >
                          {applying ? 'Aggiornamento in corso...' : 'Aggiorna ora'}
                        </button>
                      ) : (
                        <a
                          href={info.releaseUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="primary-btn"
                          style={{ textDecoration: 'none' }}
                        >
                          Apri su GitHub
                        </a>
                      )}
                      <button
                        type="button"
                        className="ghost-btn"
                        disabled={applying}
                        onClick={handleSkip}
                      >
                        Salta questa versione
                      </button>
                      <button
                        type="button"
                        className="ghost-btn"
                        disabled={applying}
                        onClick={onClose}
                      >
                        Non ora
                      </button>
                    </>
                  )}

                {(!info || info.status === 'up-to-date' || info.status === 'offline') && (
                  <>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => void onRecheck()}
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      Ricontrolla
                    </button>
                    <button type="button" className="primary-btn" onClick={onClose}>
                      Chiudi
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

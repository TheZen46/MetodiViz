import React, { useCallback, useEffect, useState } from 'react';
import { HelpCircle, Moon, RefreshCw, Sun } from 'lucide-react';
import { parseDsl } from './engine/dsl/dslParser';
import { serializeSceneToDsl } from './engine/dsl/dslSerializer';
import { DSL_PRESETS } from './engine/dsl/presets';
import { decodeSceneFromHash } from './engine/dsl/shareUrl';
import { SceneSpec } from './engine/dsl/types';
import {
  UpdateCheckResult,
  checkAppUpdate,
  getUpdateTargetKey,
  isUpdateSkipped,
  restorePreUpdateSessionIfNeeded,
} from './engine/updater/updateClient';
import { DslGuideModal } from './ui/DslGuideModal';
import { ProofStudio } from './ui/ProofStudio';
import { SandboxWorkspace } from './ui/SandboxWorkspace';
import { ShortcutsModal } from './ui/ShortcutsModal';
import { UpdateModal } from './ui/UpdateModal';

const THEME_STORAGE_KEY = 'metodiviz.theme.v1';
const SANDBOX_DRAFT_KEY = 'metodiviz.sandboxDraft.v1';
const ACTIVE_MODE_KEY = 'metodiviz.activeMode.v1';

function loadSavedTheme(): 'dark' | 'light' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

function loadInitialModeAndScene(): { mode: 'proofs' | 'sandbox'; scene: SceneSpec } {
  restorePreUpdateSessionIfNeeded();

  const fallback = parseDsl(DSL_PRESETS[0].dsl).scene;
  try {
    const decoded = decodeSceneFromHash(window.location.hash);
    if (decoded) {
      const parsed = parseDsl(decoded);
      if (parsed.errors.length === 0) {
        return { mode: 'sandbox', scene: parsed.scene };
      }
    }
  } catch {
    // Ignore invalid hash
  }

  let initialScene = fallback;
  try {
    const draftDsl = window.localStorage.getItem(SANDBOX_DRAFT_KEY);
    if (draftDsl) {
      const parsed = parseDsl(draftDsl);
      if (parsed.errors.length === 0) {
        initialScene = parsed.scene;
      }
    }
  } catch {
    // Ignore invalid draft
  }

  let initialMode: 'proofs' | 'sandbox' = 'proofs';
  try {
    const savedMode = window.localStorage.getItem(ACTIVE_MODE_KEY);
    if (savedMode === 'sandbox' || savedMode === 'proofs') {
      initialMode = savedMode;
    }
  } catch {
    // Ignore storage errors
  }

  return { mode: initialMode, scene: initialScene };
}

export const App: React.FC = () => {
  const [initial] = useState(loadInitialModeAndScene);
  const [mode, setMode] = useState<'proofs' | 'sandbox'>(initial.mode);
  const [theme, setTheme] = useState<'dark' | 'light'>(loadSavedTheme);
  const [guideOpen, setGuideOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [sandboxScene, setSandboxScene] = useState<SceneSpec>(initial.scene);
  const [sandboxKey, setSandboxKey] = useState(0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_MODE_KEY, mode);
    } catch {
      // Ignore storage quota errors
    }
  }, [mode]);

  useEffect(() => {
    try {
      const dsl = serializeSceneToDsl(sandboxScene);
      window.localStorage.setItem(SANDBOX_DRAFT_KEY, dsl);
    } catch {
      // Ignore storage quota errors
    }
  }, [sandboxScene]);

  const runUpdateCheck = useCallback(async (autoOpenIfAvailable: boolean) => {
    setCheckingUpdate(true);
    const res = await checkAppUpdate(__APP_VERSION__);
    setUpdateInfo(res);
    setCheckingUpdate(false);
    if (
      autoOpenIfAvailable &&
      (res.status === 'update-available' || res.status === 'dirty-worktree') &&
      !isUpdateSkipped(getUpdateTargetKey(res))
    ) {
      setUpdateOpen(true);
    }
  }, []);

  useEffect(() => {
    void runUpdateCheck(true);
  }, [runUpdateCheck]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'MATH-FIELD')
      ) {
        return;
      }
      e.preventDefault();
      setShortcutsOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleOpenInSandbox = (scene: SceneSpec) => {
    setSandboxScene(structuredClone(scene));
    setSandboxKey((k) => k + 1);
    setMode('sandbox');
  };

  const hasPendingUpdate =
    updateInfo !== null &&
    (updateInfo.status === 'update-available' || updateInfo.status === 'dirty-worktree');

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Vai al contenuto principale
      </a>

      <header className="topbar">
        <div className="brand-group">
          <h1 className="brand-title">MetodiViz</h1>
          <span className="brand-subtitle">Metodi Matematici · v{__APP_VERSION__}</span>
        </div>

        <nav className="mode-nav" aria-label="Modalità principali">
          <button
            type="button"
            className="mode-tab"
            aria-pressed={mode === 'proofs'}
            onClick={() => setMode('proofs')}
          >
            Studio Dimostrazioni
          </button>
          <button
            type="button"
            className="mode-tab"
            aria-pressed={mode === 'sandbox'}
            onClick={() => setMode('sandbox')}
          >
            Sandbox e LaTeX
          </button>
        </nav>

        <div className="topbar-actions">
          <button type="button" className="ghost-btn" onClick={() => setGuideOpen(true)}>
            Guida DSL
          </button>
          <button
            type="button"
            className="icon-btn update-trigger-btn"
            onClick={() => {
              setUpdateOpen(true);
              if (!updateInfo || updateInfo.status === 'offline') {
                void runUpdateCheck(false);
              }
            }}
            aria-label={
              hasPendingUpdate
                ? 'Aggiornamento disponibile: controlla aggiornamenti'
                : 'Controlla aggiornamenti'
            }
            title="Controlla aggiornamenti"
          >
            <RefreshCw size={16} aria-hidden="true" />
            {hasPendingUpdate && <span className="update-badge-dot" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Scorciatoie da tastiera"
            title="Scorciatoie da tastiera (?)"
          >
            <HelpCircle size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro'}
            title={theme === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro'}
          >
            {theme === 'dark' ? (
              <Sun size={16} aria-hidden="true" />
            ) : (
              <Moon size={16} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main id="main-content" className="workspace-main">
        {mode === 'proofs' ? (
          <ProofStudio theme={theme} onOpenInSandbox={handleOpenInSandbox} />
        ) : (
          <SandboxWorkspace
            key={sandboxKey}
            theme={theme}
            scene={sandboxScene}
            onSceneChange={setSandboxScene}
            onOpenGuide={() => setGuideOpen(true)}
          />
        )}
      </main>

      <DslGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onLoadExample={(dsl) => {
          const parsed = parseDsl(dsl);
          setSandboxScene(parsed.scene);
          setSandboxKey((k) => k + 1);
          setMode('sandbox');
        }}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <UpdateModal
        open={updateOpen}
        onClose={() => setUpdateOpen(false)}
        info={updateInfo}
        checking={checkingUpdate}
        onRecheck={() => runUpdateCheck(false)}
      />
    </div>
  );
};

export default App;

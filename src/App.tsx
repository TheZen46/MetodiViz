import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { parseDsl } from './engine/dsl/dslParser';
import { DSL_PRESETS } from './engine/dsl/presets';
import { decodeSceneFromHash } from './engine/dsl/shareUrl';
import { SceneSpec } from './engine/dsl/types';
import { DslGuideModal } from './ui/DslGuideModal';
import { ProofStudio } from './ui/ProofStudio';
import { SandboxWorkspace } from './ui/SandboxWorkspace';

const THEME_STORAGE_KEY = 'metodiviz.theme.v1';

function loadSavedTheme(): 'dark' | 'light' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

function loadInitialSceneFromUrl(): { mode: 'proofs' | 'sandbox'; scene: SceneSpec } {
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
  return { mode: 'proofs', scene: fallback };
}

export const App: React.FC = () => {
  const [initial] = useState(loadInitialSceneFromUrl);
  const [mode, setMode] = useState<'proofs' | 'sandbox'>(initial.mode);
  const [theme, setTheme] = useState<'dark' | 'light'>(loadSavedTheme);
  const [guideOpen, setGuideOpen] = useState(false);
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

  const handleOpenInSandbox = (scene: SceneSpec) => {
    setSandboxScene(structuredClone(scene));
    setSandboxKey((k) => k + 1);
    setMode('sandbox');
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Vai al contenuto principale
      </a>

      <header className="topbar">
        <div className="brand-group">
          <h1 className="brand-title">MetodiViz</h1>
          <span className="brand-subtitle">Metodi Matematici</span>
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
    </div>
  );
};

export default App;

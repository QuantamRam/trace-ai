import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  Palette,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type { LLMProvider, WorkspaceSettings } from '../types';
import { api } from '../api';

export interface SessionApiKeys {
  openai: string;
  anthropic: string;
  gemini: string;
}

interface SettingsViewProps {
  initialTab?: string;
  settings: WorkspaceSettings;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  apiKeys: SessionApiKeys;
  onApiKeysChange: (keys: SessionApiKeys) => void;
  envStatus: {
    openaiConfigured: boolean;
    anthropicConfigured: boolean;
    geminiConfigured: boolean;
  };
  userName: string;
  userEmail: string;
  onUserProfileChange: (name: string, email: string) => void;
  docCount: number;
  maxDocuments: number;
  totalPages: number;
  onResetWorkspace: () => void;
}

type SettingsTab = 'general' | 'appearance' | 'api' | 'quality' | 'privacy' | 'plan';

const MODEL_OPTIONS: Record<LLMProvider, { value: string; label: string }[]> = {
  local: [{ value: 'extractive-closed-book-v1', label: 'Built-in Trace AI (No key needed)' }],
  openai: [
    { value: 'gpt-4o-mini', label: 'GPT-4o Mini (Fast)' },
    { value: 'gpt-4o', label: 'GPT-4o (Most capable)' },
    { value: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
  ],
  anthropic: [
    { value: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4' },
    { value: 'claude-3-5-haiku-latest', label: 'Claude Haiku (Fast)' },
  ],
  gemini: [
    { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Fast)' },
    { value: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  ],
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialTab,
  settings,
  onUpdateSettings,
  apiKeys,
  onApiKeysChange,
  envStatus,
  userName,
  userEmail,
  onUserProfileChange,
  docCount,
  maxDocuments,
  totalPages,
  onResetWorkspace,
}) => {
  const validInitial = (
    ['general', 'appearance', 'api', 'quality', 'privacy', 'plan'].includes(initialTab || '')
      ? initialTab
      : 'general'
  ) as SettingsTab;

  const [tab, setTab] = useState<SettingsTab>(validInitial);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(userName);
  const [draftEmail, setDraftEmail] = useState(userEmail);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const activeKey = settings.provider === 'local' ? '' : apiKeys[settings.provider] || '';

  const runKeyTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testApiKey(settings.provider, activeKey);
      setTestResult(res);
    } catch (err: any) {
      setTestResult({ ok: false, message: err.message });
    } finally {
      setTesting(false);
    }
  };

  const strictnessLabel =
    settings.abstainThreshold >= 0.78
      ? 'Very strict'
      : settings.abstainThreshold >= 0.68
        ? 'Strict (Recommended)'
        : 'Balanced';

  return (
    <section className="floating-panel view-animate" style={{ flex: 1 }}>
      <div className="settings-layout">
        {/* Left Nav (matches Agentra settings.png 256px sidebar!) */}
        <div className="settings-nav">
          <div className="settings-nav-heading">Settings</div>
          <button
            type="button"
            className={`nav-tab ${tab === 'general' ? 'active' : ''}`}
            onClick={() => setTab('general')}
          >
            <Settings2 size={17} />
            <span>General</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'appearance' ? 'active' : ''}`}
            onClick={() => setTab('appearance')}
          >
            <Palette size={17} />
            <span>Appearance</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'api' ? 'active' : ''}`}
            onClick={() => setTab('api')}
          >
            <KeyRound size={17} />
            <span>AI Connection</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'quality' ? 'active' : ''}`}
            onClick={() => setTab('quality')}
          >
            <Sliders size={17} />
            <span>Answer Quality</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'privacy' ? 'active' : ''}`}
            onClick={() => setTab('privacy')}
          >
            <ShieldCheck size={17} />
            <span>Privacy &amp; Safety</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'plan' ? 'active' : ''}`}
            onClick={() => setTab('plan')}
          >
            <CreditCard size={17} />
            <span>Plan &amp; Usage</span>
          </button>
        </div>

        {/* Right Content */}
        <div className="settings-content">
          {tab === 'general' && (
            <div className="view-animate">
              <h2 className="subview-title" style={{ fontSize: 22 }}>
                Profile
              </h2>
              <p className="subview-subtitle" style={{ marginBottom: 16 }}>
                Manage your personal workspace profile and default preferences.
              </p>

              {/* Profile Card (matches Agentra settings.png!) */}
              <div className="profile-card">
                <div className="profile-card-left">
                  <div className="avatar-circle lg">{getInitials(userName)}</div>
                  {editingProfile ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <input
                        id="profile-name-input"
                        name="profile-name"
                        aria-label="Display name"
                        className="settings-input"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                      />
                      <input
                        id="profile-email-input"
                        name="profile-email"
                        aria-label="Email address"
                        className="settings-input"
                        value={draftEmail}
                        onChange={(e) => setDraftEmail(e.target.value)}
                      />
                    </div>
                  ) : (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {userName}
                        </span>
                        <span className="plan-chip">Starter</span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-tertiary)', marginTop: 2 }}>
                        {userEmail}
                      </div>
                    </div>
                  )}
                </div>
                {editingProfile ? (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn-pill secondary sm"
                      onClick={() => {
                        setDraftName(userName);
                        setDraftEmail(userEmail);
                        setEditingProfile(false);
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn-pill primary sm"
                      onClick={() => {
                        onUserProfileChange(draftName.trim() || userName, draftEmail.trim() || userEmail);
                        setEditingProfile(false);
                      }}
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn-pill outline sm"
                    onClick={() => setEditingProfile(true)}
                  >
                    Edit
                  </button>
                )}
              </div>

              <h3 style={{ fontSize: 17, fontWeight: 600, margin: '8px 0 6px' }}>
                Default Behavior
              </h3>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Show Source Check Summary</span>
                  <span className="settings-row-desc">
                    Display an expandable “Checked sources” link above each answer.
                  </span>
                </div>
                <button
                  type="button"
                  className={`toggle-switch lg ${settings.showVerificationTrace ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateSettings({ showVerificationTrace: !settings.showVerificationTrace })
                  }
                  role="switch"
                  aria-checked={settings.showVerificationTrace}
                />
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Show Page Citations</span>
                  <span className="settings-row-desc">
                    Every factual sentence automatically links to its supporting page.
                  </span>
                </div>
                <span className="status-pill ok">Always on</span>
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Reset Sample Documents</span>
                  <span className="settings-row-desc">
                    Restore the default sample PDFs and starter conversation.
                  </span>
                </div>
                <button type="button" className="btn-pill secondary sm" onClick={onResetWorkspace}>
                  <RefreshCw size={13} />
                  Reset workspace
                </button>
              </div>
            </div>
          )}

          {tab === 'appearance' && (
            <div className="view-animate">
              <h2 className="subview-title" style={{ fontSize: 22 }}>
                Appearance
              </h2>
              <p className="subview-subtitle" style={{ marginBottom: 16 }}>
                Personalize how Trace AI looks across chat and document preview.
              </p>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Theme</span>
                  <span className="settings-row-desc">
                    Choose between light daylight mode and low-glare dark mode.
                  </span>
                </div>
                <div className="scope-control">
                  <button
                    type="button"
                    className={`scope-pill ${settings.theme === 'light' ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ theme: 'light' })}
                  >
                    Light
                  </button>
                  <button
                    type="button"
                    className={`scope-pill ${settings.theme === 'dark' ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ theme: 'dark' })}
                  >
                    Dark
                  </button>
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Highlight Color</span>
                  <span className="settings-row-desc">
                    Color used when jumping to a cited paragraph inside a PDF.
                  </span>
                </div>
                <select
                  id="settings-highlight-style"
                  name="settings-highlight-style"
                  aria-label="Highlight color"
                  className="settings-select"
                  value={settings.highlightStyle}
                  onChange={(e) =>
                    onUpdateSettings({
                      highlightStyle: e.target.value as 'yellow-indigo' | 'yellow' | 'indigo',
                    })
                  }
                >
                  <option value="yellow-indigo">Yellow &amp; Indigo (Default)</option>
                  <option value="yellow">Warm Yellow</option>
                  <option value="indigo">Soft Indigo</option>
                </select>
              </div>
            </div>
          )}

          {tab === 'api' && (
            <div className="view-animate">
              <h2 className="subview-title" style={{ fontSize: 22 }}>
                AI Connection
              </h2>
              <p className="subview-subtitle" style={{ marginBottom: 16 }}>
                Trace AI works right out of the box. Optionally connect your own OpenAI, Anthropic, or Google Gemini account anytime.
              </p>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Assistant</span>
                  <span className="settings-row-desc">
                    Choose which AI powers your document answers.
                  </span>
                </div>
                <select
                  id="settings-provider"
                  name="settings-provider"
                  aria-label="Assistant provider"
                  className="settings-select"
                  value={settings.provider}
                  onChange={(e) => {
                    const p = e.target.value as LLMProvider;
                    onUpdateSettings({ provider: p, model: MODEL_OPTIONS[p][0].value });
                    setTestResult(null);
                  }}
                >
                  <option value="local">Built-in Trace AI (Ready)</option>
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="gemini">Google Gemini</option>
                </select>
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Model</span>
                  <span className="settings-row-desc">
                    Pick between faster responses or deeper reasoning.
                  </span>
                </div>
                <select
                  id="settings-model"
                  name="settings-model"
                  aria-label="Model"
                  className="settings-select"
                  value={settings.model}
                  onChange={(e) => onUpdateSettings({ model: e.target.value })}
                >
                  {MODEL_OPTIONS[settings.provider].map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {settings.provider !== 'local' && (
                <div className="settings-row">
                  <div className="settings-row-text">
                    <span className="settings-row-title">API Key</span>
                    <span className="settings-row-desc">
                      {envStatus[`${settings.provider}Configured` as keyof typeof envStatus]
                        ? 'Already connected on your workspace server. Paste below only to override.'
                        : 'Used only for this session and never saved to disk.'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      id="settings-api-key"
                      name="settings-api-key"
                      aria-label="API key"
                      type="password"
                      className="settings-input"
                      placeholder="Paste your key…"
                      value={activeKey}
                      onChange={(e) =>
                        onApiKeysChange({
                          ...apiKeys,
                          [settings.provider]: e.target.value,
                        })
                      }
                    />
                    <button
                      type="button"
                      className="btn-pill secondary"
                      disabled={testing}
                      onClick={runKeyTest}
                    >
                      {testing ? <Loader2 size={14} className="spin" /> : 'Test'}
                    </button>
                  </div>
                </div>
              )}

              {testResult && (
                <div
                  className={`status-pill ${testResult.ok ? 'ok' : 'err'}`}
                  style={{ marginTop: 12, padding: '8px 14px' }}
                >
                  {testResult.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  <span>{testResult.message}</span>
                </div>
              )}
            </div>
          )}

          {tab === 'quality' && (
            <div className="view-animate">
              <h2 className="subview-title" style={{ fontSize: 22 }}>
                Answer Quality
              </h2>
              <p className="subview-subtitle" style={{ marginBottom: 16 }}>
                Control how cautious Trace AI is before answering a question from your files.
              </p>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Evidence Strictness</span>
                  <span className="settings-row-desc">
                    Higher strictness makes Trace AI say “Not found” sooner rather than answering from weak matches.
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    id="settings-abstain-threshold"
                    name="settings-abstain-threshold"
                    aria-label="Evidence strictness"
                    type="range"
                    min={0.55}
                    max={0.85}
                    step={0.01}
                    value={settings.abstainThreshold}
                    onChange={(e) => onUpdateSettings({ abstainThreshold: Number(e.target.value) })}
                    style={{ width: 160, accentColor: 'var(--ai-accent)' }}
                  />
                  <span className="plan-chip pro" style={{ minWidth: 118, justifyContent: 'center' }}>
                    {strictnessLabel}
                  </span>
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Search Style</span>
                  <span className="settings-row-desc">
                    Balance between exact phrases (like clause numbers) and broader meaning.
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>Exact</span>
                  <input
                    id="settings-hybrid-alpha"
                    name="settings-hybrid-alpha"
                    aria-label="Search style"
                    type="range"
                    min={0.25}
                    max={0.85}
                    step={0.05}
                    value={settings.hybridAlpha}
                    onChange={(e) => onUpdateSettings({ hybridAlpha: Number(e.target.value) })}
                    style={{ width: 130, accentColor: 'var(--ai-accent)' }}
                  />
                  <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>Meaning</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="view-animate">
              <h2 className="subview-title" style={{ fontSize: 22 }}>
                Privacy &amp; Safety
              </h2>
              <p className="subview-subtitle" style={{ marginBottom: 16 }}>
                Built-in safeguards protect your workspace from outside guesswork and unsafe document content.
              </p>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Sources-Only Mode</span>
                  <span className="settings-row-desc">
                    Trace AI never searches the web or fills in missing facts from outside sources.
                  </span>
                </div>
                <span className="status-pill ok">Protected</span>
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Document Safety Shield</span>
                  <span className="settings-row-desc">
                    Automatically ignores suspicious or hidden instructions inside uploaded PDFs.
                  </span>
                </div>
                <span className="status-pill ok">Active</span>
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">Session Key Privacy</span>
                  <span className="settings-row-desc">
                    Optional AI keys entered in Settings stay only in memory and are never written to disk.
                  </span>
                </div>
                <span className="status-pill info">Local only</span>
              </div>
            </div>
          )}

          {tab === 'plan' && (
            <div className="view-animate">
              <h2 className="subview-title" style={{ fontSize: 22 }}>
                Plan &amp; Usage
              </h2>
              <p className="subview-subtitle" style={{ marginBottom: 16 }}>
                Overview of your current workspace limits and usage.
              </p>

              <div className="metrics-grid" style={{ marginBottom: 18 }}>
                <div className="metric-card">
                  <span className="metric-label">Uploaded PDFs</span>
                  <span className="metric-value">
                    {docCount}/{maxDocuments}
                  </span>
                  <div className="progress-track" style={{ marginTop: 4 }}>
                    <div
                      className="progress-fill"
                      style={{ width: `${Math.min(100, (docCount / maxDocuments) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="metric-card">
                  <span className="metric-label">Total Pages Ready</span>
                  <span className="metric-value">{totalPages}</span>
                  <span className="metric-sub">Up to 25 MB per file</span>
                </div>
              </div>

              <div className="plan-grid">
                <div className="plan-card current">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 16, fontWeight: 700 }}>Starter</span>
                    <span className="plan-chip pro">Current plan</span>
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 700 }}>$0</div>
                  <div className="plan-feature-list">
                    <div className="plan-feature-item">
                      <Check size={14} color="var(--status-success)" /> Up to 5 PDFs (25 MB each)
                    </div>
                    <div className="plan-feature-item">
                      <Check size={14} color="var(--status-success)" /> Inline page citations &amp; highlights
                    </div>
                    <div className="plan-feature-item">
                      <Check size={14} color="var(--status-success)" /> Markdown &amp; PDF brief exports
                    </div>
                  </div>
                </div>

                <div className="plan-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 16, fontWeight: 700 }}>Team</span>
                    <span className="plan-chip">Coming soon</span>
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 700 }}>
                    $19 <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-tertiary)' }}>/ seat</span>
                  </div>
                  <div className="plan-feature-list">
                    <div className="plan-feature-item">
                      <Check size={14} color="var(--ai-accent)" /> Unlimited PDFs &amp; shared folders
                    </div>
                    <div className="plan-feature-item">
                      <Check size={14} color="var(--ai-accent)" /> Scanned PDF reading (OCR)
                    </div>
                    <div className="plan-feature-item">
                      <Check size={14} color="var(--ai-accent)" /> Team SSO &amp; audit logs
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

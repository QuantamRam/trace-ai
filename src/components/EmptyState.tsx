import React from 'react';
import {
  BookOpenCheck,
  FileSearch,
  HelpCircle,
  Scale,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type { DocumentRecord, QueryScope, WorkspaceSettings } from '../types';
import { Composer } from './Composer';

interface EmptyStateProps {
  query: string;
  onQueryChange: (v: string) => void;
  onSubmit: (overrideQuery?: string) => void;
  isStreaming: boolean;
  scope: QueryScope;
  onScopeChange: (s: QueryScope) => void;
  selectedDocId: string | null;
  onSelectedDocChange: (id: string | null) => void;
  documents: DocumentRecord[];
  settings: WorkspaceSettings;
  onOpenSettings: () => void;
  onUploadFile: (file: File) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}

const PROMPT_CHIPS = [
  {
    icon: ShieldCheck,
    label: 'Summarize uptime terms & credits',
    query: 'What is the minimum monthly uptime percentage guaranteed in Section 4.2 SLA and what penalty credit applies below 99.00%?',
    safeTest: false,
  },
  {
    icon: Scale,
    label: 'Check liability & breach notice',
    query: 'What is the general limitation of liability cap, the super-cap for data breach, and the GDPR breach notification timeline?',
    safeTest: false,
  },
  {
    icon: FileSearch,
    label: 'Review security & key rotation',
    query: 'How often are DEK and KEK encryption keys rotated, what MFA is mandatory, and how fast is offboarding revocation?',
    safeTest: false,
  },
  {
    icon: Sliders,
    label: 'Compare research findings',
    query: 'What setup performed best in the research paper and what accuracy did it achieve?',
    safeTest: false,
  },
  {
    icon: Scale,
    label: 'Verify data ownership rules',
    query: 'Does the vendor use uploaded PDFs or customer data to train shared AI models?',
    safeTest: false,
  },
  {
    icon: HelpCircle,
    label: 'Ask something not in my files',
    query: 'What is the monthly stipend for employee home office desks and ergonomic chairs?',
    safeTest: true,
  },
];

export const EmptyState: React.FC<EmptyStateProps> = ({
  query,
  onQueryChange,
  onSubmit,
  isStreaming,
  scope,
  onScopeChange,
  selectedDocId,
  onSelectedDocChange,
  documents,
  settings,
  onOpenSettings,
  onUploadFile,
  inputRef,
}) => {
  return (
    <div className="empty-state-wrapper">
      <div className="empty-ambient-glow" />

      <div className="hero-orb" aria-hidden>
        <BookOpenCheck size={36} color="#5631ec" strokeWidth={2} />
      </div>

      <div className="empty-hero-text">
        <h1 className="empty-hero-title">
          Ask your documents.
          <br />
          Verify every claim.
        </h1>
        <p className="empty-hero-subtitle">
          Get instant answers linked straight to the exact page in your files.
        </p>
      </div>

      <div className="prompt-chip-grid">
        {PROMPT_CHIPS.map((chip) => {
          const Icon = chip.icon;
          return (
            <button
              key={chip.label}
              type="button"
              className={`prompt-chip ${chip.safeTest ? 'abstain-demo' : ''}`}
              onClick={() => {
                onQueryChange(chip.query);
                onSubmit(chip.query);
              }}
            >
              <Icon
                size={15}
                color={chip.safeTest ? 'var(--status-warning)' : 'var(--text-tertiary)'}
              />
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>

      <Composer
        value={query}
        onChange={onQueryChange}
        onSubmit={() => onSubmit()}
        isStreaming={isStreaming}
        scope={scope}
        onScopeChange={onScopeChange}
        selectedDocId={selectedDocId}
        onSelectedDocChange={onSelectedDocChange}
        documents={documents}
        settings={settings}
        onOpenSettings={onOpenSettings}
        onUploadFile={onUploadFile}
        inputRef={inputRef}
      />
    </div>
  );
};

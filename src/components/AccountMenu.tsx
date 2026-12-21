import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  CreditCard,
  Moon,
  Search,
  Settings,
  Sun,
  User,
} from 'lucide-react';

interface AccountMenuProps {
  userName: string;
  userEmail: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSettings: (tab?: string) => void;
  onOpenSearch: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const AccountMenu: React.FC<AccountMenuProps> = ({
  userName,
  userEmail,
  theme,
  onToggleTheme,
  onOpenSettings,
  onOpenSearch,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div className="account-wrap" ref={wrapRef}>
      <button
        type="button"
        className="account-pill"
        onClick={() => setOpen((v) => !v)}
        aria-label="Workspace account menu"
        aria-expanded={open}
      >
        <span className="avatar-circle">{getInitials(userName)}</span>
        <ChevronDown size={14} color="var(--text-secondary)" />
      </button>

      {open && (
        <div className="account-menu" role="menu">
          <div className="account-menu-header">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                {userName}
              </span>
              <span className="plan-chip">Starter</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 2 }}>
              {userEmail}
            </div>
          </div>

          <button
            type="button"
            className="account-menu-item"
            onClick={() => {
              onOpenSettings('general');
              setOpen(false);
            }}
          >
            <span className="account-menu-item-left">
              <User size={15} color="var(--text-secondary)" />
              Profile &amp; Preferences
            </span>
          </button>

          <button
            type="button"
            className="account-menu-item"
            onClick={() => {
              onOpenSearch();
              setOpen(false);
            }}
          >
            <span className="account-menu-item-left">
              <Search size={15} color="var(--text-secondary)" />
              Quick Search
            </span>
            <span className="palette-kbd">⌘K</span>
          </button>

          <button
            type="button"
            className="account-menu-item"
            onClick={() => {
              onToggleTheme();
              setOpen(false);
            }}
          >
            <span className="account-menu-item-left">
              {theme === 'light' ? (
                <Moon size={15} color="var(--text-secondary)" />
              ) : (
                <Sun size={15} color="var(--text-secondary)" />
              )}
              {theme === 'light' ? 'Dark mode' : 'Light mode'}
            </span>
          </button>

          <button
            type="button"
            className="account-menu-item"
            onClick={() => {
              onOpenSettings('api');
              setOpen(false);
            }}
          >
            <span className="account-menu-item-left">
              <Settings size={15} color="var(--text-secondary)" />
              AI Connection &amp; Settings
            </span>
          </button>

          <button
            type="button"
            className="account-menu-item"
            onClick={() => {
              onOpenSettings('plan');
              setOpen(false);
            }}
          >
            <span className="account-menu-item-left">
              <CreditCard size={15} color="var(--ai-accent)" />
              Plan &amp; Usage
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

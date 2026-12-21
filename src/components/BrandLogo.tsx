import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  height?: number;
  theme?: 'light' | 'dark';
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  compact = false,
  height = 22,
  theme = 'light',
}) => {
  if (compact) {
    return (
      <div
        className="agent-avatar"
        style={{ width: 28, height: 28, borderRadius: 9 }}
        title="Trace AI"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 6h14" />
          <path d="M12 6v12" />
          <circle cx="18" cy="17" r="2.2" fill="currentColor" stroke="none" />
        </svg>
      </div>
    );
  }

  if (theme === 'dark') {
    return (
      <span
        className="brand-wordmark"
        style={{ fontSize: Math.round(height * 0.92), letterSpacing: '0.12em' }}
        aria-label="TRACE AI"
      >
        <span className="trace-part">TRACE</span>
        <span className="ai-part">AI</span>
      </span>
    );
  }

  return (
    <img
      src="/trace-ai-logo.png"
      alt="TRACE AI"
      className="brand-logo-img"
      style={{ height }}
      draggable={false}
    />
  );
};

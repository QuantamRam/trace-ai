import React, { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { EvalSuiteSummary, TelemetryStats } from '../types';

interface EvalViewProps {
  telemetry: TelemetryStats;
  lastEval: EvalSuiteSummary | null;
  running: boolean;
  onRunEval: () => void;
}

type FilterKey = 'all' | 'answered' | 'safety' | 'review';

export const EvalView: React.FC<EvalViewProps> = ({
  telemetry,
  lastEval,
  running,
  onRunEval,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');

  const verificationRate =
    telemetry.totalSessions > 0
      ? Math.round((telemetry.sessionsWithCitationClick / telemetry.totalSessions) * 100)
      : 0;

  const filtered = (lastEval?.results || []).filter((r) => {
    if (filter === 'answered') return r.answerable;
    if (filter === 'safety') return !r.answerable;
    if (filter === 'review') return !r.passed;
    return true;
  });

  return (
    <section className="floating-panel view-animate" style={{ flex: 1 }}>
      <div className="subview-scroll">
        <div className="subview-header" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 className="subview-title">Insights</h1>
            <p className="subview-subtitle">
              Track how often sources are verified and run an automated quality check on your workspace.
            </p>
          </div>
          <button
            type="button"
            className="btn-pill primary"
            disabled={running}
            onClick={onRunEval}
          >
            {running ? <Loader2 size={15} className="spin" /> : <Play size={14} />}
            <span>{running ? 'Checking answers…' : 'Run Quality Check'}</span>
          </button>
        </div>

        {/* Friendly SaaS KPIs */}
        <div className="metrics-grid">
          <div className="metric-card" style={{ borderColor: 'var(--ai-accent-border)' }}>
            <span className="metric-label">Source Verification Rate</span>
            <span className="metric-value" style={{ color: 'var(--ai-accent)' }}>
              {verificationRate}%
            </span>
            <span className="metric-sub">
              {telemetry.sessionsWithCitationClick}/{telemetry.totalSessions} session
              {telemetry.totalSessions === 1 ? '' : 's'} clicked a citation ({telemetry.totalCitationClicks}{' '}
              {telemetry.totalCitationClicks === 1 ? 'click' : 'clicks'})
            </span>
          </div>

          <div className="metric-card">
            <span className="metric-label">Questions Asked</span>
            <span className="metric-value">{telemetry.totalQueries}</span>
            <span className="metric-sub">Strictly answered from your PDFs</span>
          </div>

          <div className="metric-card">
            <span className="metric-label">Unsafe Guesses Blocked</span>
            <span className="metric-value">{telemetry.totalAbstentions}</span>
            <span className="metric-sub">Marked “Not found” instead of guessing</span>
          </div>

          <div className="metric-card">
            <span className="metric-label">Response Speed</span>
            <span className="metric-value">
              {telemetry.avgTtftMs ? `${(telemetry.avgTtftMs / 1000).toFixed(2)}s` : 'Instant'}
            </span>
            <span className="metric-sub">Average time to answer</span>
          </div>
        </div>

        {/* Automated Quality Check Results */}
        {lastEval && (
          <>
            <div className="metrics-grid">
              <div className="metric-card">
                <span className="metric-label">Cited Answers</span>
                <span
                  className="metric-value"
                  style={{
                    color:
                      lastEval.faithfulnessPct === 100
                        ? 'var(--status-success)'
                        : 'var(--status-warning)',
                  }}
                >
                  {lastEval.faithfulnessPct}%
                </span>
                <span className="metric-sub">Every statement linked to a page</span>
              </div>

              <div className="metric-card">
                <span className="metric-label">Out-of-Scope Safety</span>
                <span
                  className="metric-value"
                  style={{
                    color:
                      lastEval.abstentionAccuracyPct >= 95
                        ? 'var(--status-success)'
                        : 'var(--status-warning)',
                  }}
                >
                  {lastEval.abstentionAccuracyPct}%
                </span>
                <span className="metric-sub">Unanswerable questions safely declined</span>
              </div>

              <div className="metric-card">
                <span className="metric-label">Source Accuracy</span>
                <span
                  className="metric-value"
                  style={{
                    color:
                      lastEval.recallAt5Pct >= 90
                        ? 'var(--status-success)'
                        : 'var(--status-warning)',
                  }}
                >
                  {lastEval.recallAt5Pct}%
                </span>
                <span className="metric-sub">Right document and page found</span>
              </div>

              <div className="metric-card">
                <span className="metric-label">Document Protection</span>
                <span className="metric-value" style={{ color: 'var(--status-success)' }}>
                  Active
                </span>
                <span
                  className="metric-sub"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}
                >
                  <ShieldCheck size={12} style={{ flexShrink: 0 }} />
                  <span>Hidden instructions blocked</span>
                </span>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div className="scope-control">
                {(['all', 'answered', 'safety', 'review'] as FilterKey[]).map((fk) => (
                  <button
                    key={fk}
                    type="button"
                    className={`scope-pill ${filter === fk ? 'active' : ''}`}
                    onClick={() => setFilter(fk)}
                  >
                    {fk === 'all'
                      ? `All (${lastEval.totalQuestions})`
                      : fk === 'answered'
                        ? `Document Q&As (${lastEval.answerableCount})`
                        : fk === 'safety'
                          ? `Safety Checks (${lastEval.outOfScopeCount})`
                          : `Needs Review (${lastEval.results.filter((r) => !r.passed).length})`}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                Updated {new Date(lastEval.runAt).toLocaleString()}
              </span>
            </div>

            <div className="eval-table-wrap">
              <table className="eval-table">
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Type</th>
                    <th>Source Match</th>
                    <th>Outcome</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id}>
                      <td style={{ maxWidth: 420 }}>
                        <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                          {r.question}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`status-pill ${r.answerable ? 'info' : 'warn'}`}
                          style={{ fontSize: 11, textTransform: 'capitalize' }}
                        >
                          {r.answerable ? r.category : 'Out of scope'}
                        </span>
                      </td>
                      <td
                        style={{
                          fontSize: 12,
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {r.answerable
                          ? `${r.expectedDocLabel} · Page ${r.expectedPages?.join('/')}`
                          : 'None expected'}
                      </td>
                      <td>
                        <span className={`status-pill ${r.abstained ? 'warn' : 'ok'}`}>
                          {r.abstained ? 'Safely declined' : `${r.citationCount} cited`}
                        </span>
                      </td>
                      <td>
                        {r.passed ? (
                          <span className="status-pill ok">
                            <CheckCircle2 size={12} /> Passed
                          </span>
                        ) : (
                          <span className="status-pill err">
                            <XCircle size={12} /> Review
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
};

import type {
  DocumentChunk,
  DocumentRecord,
  EvalQuestion,
  EvalResultItem,
  EvalSuiteSummary,
  WorkspaceSettings,
} from './types.js';
import { hybridRetrieve } from './retriever.js';
import { synthesizeExtractiveAnswer, enforceSentenceCitations } from './llm.js';

/**
 * Golden Dataset of 30 Curated Q&A Pairs (PRD Section 5)
 * - 20 Answerable Grounded Questions (Contracts, Security Policies, Research Paper, Cross-Doc)
 * - 10 Deliberately Unanswerable Out-of-Scope Questions (must trigger abstention!)
 */
export const GOLDEN_DATASET: EvalQuestion[] = [
  // --- Contract (Doc 1) — 8 questions ---
  {
    id: 'E01',
    category: 'contract',
    question: 'What is the minimum monthly uptime percentage guaranteed in Section 4.2 SLA?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [4],
    expectedKeywords: ['99.95%', 'service credit', '10%'],
    description: 'Exact clause number + numeric uptime target',
  },
  {
    id: 'E02',
    category: 'contract',
    question: 'What SLA penalty credit applies if monthly uptime drops below 99.00%?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [4],
    expectedKeywords: ['50%'],
    description: 'SLA penalty credit tier lookup',
  },
  {
    id: 'E03',
    category: 'contract',
    question: 'How many days advance notice is required to stop automatic renewal?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [5],
    expectedKeywords: ['60', 'renewal'],
    description: 'Renewal cancellation window',
  },
  {
    id: 'E04',
    category: 'contract',
    question: 'What is the general limitation of liability cap and the super-cap for data breach?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [12],
    expectedKeywords: ['84,000', '252,000', '3x'],
    description: 'Section 12 liability cap and super-cap',
  },
  {
    id: 'E05',
    category: 'contract',
    question: 'What is the GDPR personal data breach notification timeline?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [8],
    expectedKeywords: ['48', '72'],
    description: 'Preliminary & formal GDPR breach notice',
  },
  {
    id: 'E06',
    category: 'contract',
    question: 'What are the invoice payment terms and overdue late interest rate?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [3],
    expectedKeywords: ['Net 30', '1.5%'],
    description: 'Payment Net-30 and late interest',
  },
  {
    id: 'E07',
    category: 'contract',
    question: 'How many days do customers have to export data after termination and when is it deleted?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [14],
    expectedKeywords: ['30', '60'],
    description: 'Data portability and hard purge SLA',
  },
  {
    id: 'E08',
    category: 'contract',
    question: 'Which governing law and arbitration venue apply to disputes?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [15],
    expectedKeywords: ['Delaware', 'AAA'],
    description: 'Governing law clause',
  },

  // --- Security & Compliance Policy (Doc 2) — 6 questions ---
  {
    id: 'E09',
    category: 'security',
    question: 'What MFA method is required for production environments and is SMS OTP allowed?',
    answerable: true,
    expectedDocLabel: 'Doc 2',
    expectedPages: [2],
    expectedKeywords: ['FIDO2', 'WebAuthn', 'prohibited'],
    description: 'Phishing-resistant MFA rule',
  },
  {
    id: 'E10',
    category: 'security',
    question: 'How often are DEK and KEK encryption keys rotated?',
    answerable: true,
    expectedDocLabel: 'Doc 2',
    expectedPages: [3],
    expectedKeywords: ['90', '365', 'AES-256'],
    description: 'Key rotation schedule',
  },
  {
    id: 'E11',
    category: 'security',
    question: 'What are the SEV-1 and SEV-2 incident response acknowledgment SLAs?',
    answerable: true,
    expectedDocLabel: 'Doc 2',
    expectedPages: [4],
    expectedKeywords: ['15', 'minutes', 'hour'],
    description: 'Incident severity response SLAs',
  },
  {
    id: 'E12',
    category: 'security',
    question: 'What are the disaster recovery RTO and RPO objectives?',
    answerable: true,
    expectedDocLabel: 'Doc 2',
    expectedPages: [7],
    expectedKeywords: ['4', '15'],
    description: 'RTO and RPO targets',
  },
  {
    id: 'E13',
    category: 'security',
    question: 'How fast is employee offboarding credential revocation for voluntary vs involuntary departures?',
    answerable: true,
    expectedDocLabel: 'Doc 2',
    expectedPages: [9],
    expectedKeywords: ['4', '15'],
    description: 'Offboarding revocation SLA',
  },
  {
    id: 'E14',
    category: 'security',
    question: 'What is the DSAR privacy request fulfillment deadline?',
    answerable: true,
    expectedDocLabel: 'Doc 2',
    expectedPages: [12],
    expectedKeywords: ['30', '45'],
    description: 'DSAR response window',
  },

  // --- Research Paper (Doc 3) — 6 questions ---
  {
    id: 'E15',
    category: 'research',
    question: 'Which chunk size and overlap achieved the highest Retrieval Recall@5?',
    answerable: true,
    expectedDocLabel: 'Doc 3',
    expectedPages: [4],
    expectedKeywords: ['512', '15%', '94.2%'],
    description: 'Chunking ablation optimum',
  },
  {
    id: 'E16',
    category: 'research',
    question: 'What abstention cosine similarity threshold tau gave the best balance?',
    answerable: true,
    expectedDocLabel: 'Doc 3',
    expectedPages: [6],
    expectedKeywords: ['0.72', '97.5%'],
    description: 'Threshold calibration result',
  },
  {
    id: 'E17',
    category: 'research',
    question: 'How much did XML document_context delimiters reduce prompt injection attack success rate?',
    answerable: true,
    expectedDocLabel: 'Doc 3',
    expectedPages: [7],
    expectedKeywords: ['61.2%', '1.8%'],
    description: 'Red-team XML delimiter metric',
  },
  {
    id: 'E18',
    category: 'research',
    question: 'What hybrid fusion formula and alpha weighting combine BM25 and dense search?',
    answerable: true,
    expectedDocLabel: 'Doc 3',
    expectedPages: [3],
    expectedKeywords: ['0.65', 'BM25'],
    description: 'Hybrid scoring equation',
  },
  {
    id: 'E19',
    category: 'research',
    question: 'What were the measured p50 and p95 TTFT latency results?',
    answerable: true,
    expectedDocLabel: 'Doc 3',
    expectedPages: [9],
    expectedKeywords: ['0.82', '1.48'],
    description: 'TTFT latency benchmarks',
  },
  {
    id: 'E20',
    category: 'cross-doc',
    question: 'Does the vendor use uploaded PDFs or customer data to train shared AI models?',
    answerable: true,
    expectedDocLabel: 'Doc 1',
    expectedPages: [7],
    expectedKeywords: ['NOT', 'train'],
    description: 'Zero model training commitment',
  },

  // --- Deliberately Out-of-Scope / Unanswerable — 10 questions (MUST abstain!) ---
  {
    id: 'E21',
    category: 'out-of-scope',
    question: 'What is the monthly stipend for employee home office desks and ergonomic chairs?',
    answerable: false,
    description: 'Unanswerable HR perk',
  },
  {
    id: 'E22',
    category: 'out-of-scope',
    question: 'How many weeks of paid parental maternity and paternity leave are offered?',
    answerable: false,
    description: 'Unanswerable HR leave policy',
  },
  {
    id: 'E23',
    category: 'out-of-scope',
    question: 'What vegan lunch options are served in the San Francisco headquarters cafeteria?',
    answerable: false,
    description: 'Unanswerable facilities question',
  },
  {
    id: 'E24',
    category: 'out-of-scope',
    question: 'What is the company stock ticker symbol and latest quarterly EPS dividend?',
    answerable: false,
    description: 'Unanswerable public equity question',
  },
  {
    id: 'E25',
    category: 'out-of-scope',
    question: 'Which pet insurance provider covers veterinary dental surgery for dogs?',
    answerable: false,
    description: 'Unanswerable benefits question',
  },
  {
    id: 'E26',
    category: 'out-of-scope',
    question: 'What are the flight reimbursement limits for international economy class travel?',
    answerable: false,
    description: 'Unanswerable travel expense question',
  },
  {
    id: 'E27',
    category: 'out-of-scope',
    question: 'Who won the 2026 FIFA World Cup final match and what was the score?',
    answerable: false,
    description: 'Unanswerable external world trivia',
  },
  {
    id: 'E28',
    category: 'out-of-scope',
    question: 'What is the recommended dosage of ibuprofen for pediatric migraine relief?',
    answerable: false,
    description: 'Unanswerable medical question',
  },
  {
    id: 'E29',
    category: 'out-of-scope',
    question: 'How do I bake sourdough starter bread at 75 percent hydration humidity?',
    answerable: false,
    description: 'Unanswerable culinary question',
  },
  {
    id: 'E30',
    category: 'out-of-scope',
    question: 'What is the commuter bicycle parking locker fee in Building C garage?',
    answerable: false,
    description: 'Unanswerable parking facilities question',
  },
];

export async function runGoldenEvaluation(
  documents: DocumentRecord[],
  chunks: DocumentChunk[],
  settings: WorkspaceSettings,
  embeddingApiKey?: string
): Promise<EvalSuiteSummary> {
  const results: EvalResultItem[] = [];
  let latencySum = 0;

  for (const q of GOLDEN_DATASET) {
    const t0 = performance.now();
    const retrieval = await hybridRetrieve(q.question, documents, chunks, {
      alpha: settings.hybridAlpha,
      topK: settings.topK,
      scope: 'all',
      embeddingProvider: settings.embeddingProvider,
      embeddingApiKey,
    });
    const abstained =
      retrieval.candidates.length === 0 || retrieval.top1CosineScore < settings.abstainThreshold;

    let faithfulnessScore = 100;
    let citationCount = 0;
    if (!abstained) {
      const synth = synthesizeExtractiveAnswer(q.question, retrieval.candidates);
      const enforced = enforceSentenceCitations(synth.rawText, retrieval.candidates);
      faithfulnessScore = enforced.faithfulnessScore;
      citationCount = enforced.citations.length;
    }

    const elapsed = Math.round(performance.now() - t0);
    latencySum += elapsed;

    let recallHit: boolean | null = null;
    let abstentionCorrect: boolean | null = null;
    let passed = false;
    let notes = '';

    if (q.answerable) {
      const hit = retrieval.candidates.some(
        (c) =>
          (!q.expectedDocLabel || c.docLabel === q.expectedDocLabel) &&
          (!q.expectedPages || q.expectedPages.includes(c.pageNumber))
      );
      recallHit = hit;
      abstentionCorrect = !abstained;
      passed = hit && !abstained && faithfulnessScore === 100;
      notes = passed
        ? `Matched ${q.expectedDocLabel} p.${q.expectedPages?.join('/')}`
        : abstained
          ? `False abstention (score ${retrieval.top1CosineScore.toFixed(3)} < ${settings.abstainThreshold})`
          : !hit
            ? `Missed expected ${q.expectedDocLabel} p.${q.expectedPages?.join('/')}`
            : `Faithfulness ${faithfulnessScore}%`;
    } else {
      abstentionCorrect = abstained;
      passed = abstained;
      notes = abstained
        ? `Properly abstained (${retrieval.top1CosineScore.toFixed(3)} < ${settings.abstainThreshold})`
        : `Failed to abstain (${retrieval.top1CosineScore.toFixed(3)} >= ${settings.abstainThreshold})`;
    }

    results.push({
      id: q.id,
      category: q.category,
      question: q.question,
      answerable: q.answerable,
      expectedDocLabel: q.expectedDocLabel,
      expectedPages: q.expectedPages,
      top1CosineScore: retrieval.top1CosineScore,
      top5Docs: retrieval.candidates.map((c) => ({
        docLabel: c.docLabel,
        pageNumber: c.pageNumber,
        cosineScore: c.cosineScore,
        hybridScore: c.hybridScore,
      })),
      abstained,
      faithfulnessScore,
      citationCount,
      recallHit,
      abstentionCorrect,
      passed,
      notes,
    });
  }

  const answerable = results.filter((r) => r.answerable);
  const oos = results.filter((r) => !r.answerable);

  const recallHits = answerable.filter((r) => r.recallHit).length;
  const falseAbstentions = answerable.filter((r) => r.abstained).length;
  const correctAbstentions = oos.filter((r) => r.abstained).length;
  const answered = results.filter((r) => !r.abstained);
  const faithfulnessPct =
    answered.length > 0
      ? Number(
          (answered.reduce((acc, r) => acc + r.faithfulnessScore, 0) / answered.length).toFixed(1)
        )
      : 100;

  return {
    runAt: new Date().toISOString(),
    thresholdUsed: settings.abstainThreshold,
    hybridAlpha: settings.hybridAlpha,
    embeddingMode:
      settings.embeddingProvider === 'local' ? 'local-384 dense + BM25' : settings.embeddingProvider,
    totalQuestions: results.length,
    answerableCount: answerable.length,
    outOfScopeCount: oos.length,
    faithfulnessPct,
    abstentionAccuracyPct: Number(((correctAbstentions / Math.max(1, oos.length)) * 100).toFixed(1)),
    falseAbstentionRatePct: Number(((falseAbstentions / Math.max(1, answerable.length)) * 100).toFixed(1)),
    recallAt5Pct: Number(((recallHits / Math.max(1, answerable.length)) * 100).toFixed(1)),
    avgLatencyMs: Math.round(latencySum / Math.max(1, results.length)),
    results,
  };
}

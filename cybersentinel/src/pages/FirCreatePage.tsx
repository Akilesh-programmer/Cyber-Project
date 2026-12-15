import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import { CRIME_CATEGORIES, type AuthUser, type FirRecord, type PageId } from '../types';

interface FirCreatePageProps {
  user: AuthUser;
  onNavigate: (page: PageId, firId?: number) => void;
}

export function FirCreatePage({ user, onNavigate }: FirCreatePageProps) {
  const [nextFirNumber, setNextFirNumber] = useState('FIR-XXXX');
  const [crimeCategory, setCrimeCategory] = useState<string>(CRIME_CATEGORIES[0]);
  const [crimeDescription, setCrimeDescription] = useState('');
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 10));
  const [incidentLocation, setIncidentLocation] = useState('');
  const [victimName, setVictimName] = useState('');
  const [victimPhone, setVictimPhone] = useState('');
  const [suspectDetails, setSuspectDetails] = useState('');
  const [investigationOfficer, setInvestigationOfficer] = useState(user.full_name);
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('HIGH');
  const [status, setStatus] = useState('OPEN');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    fir: FirRecord;
    extracted_count: number;
    newMatchesCount: number;
  } | null>(null);

  useEffect(() => {
    apiFetch<{ next_fir_number: string }>('/api/firs/next-number')
      .then((res) => setNextFirNumber(res.next_fir_number))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const res = await apiFetch<{
        fir: FirRecord;
        extracted_count: number;
        cross_case_matches: { newMatchesCount: number };
      }>('/api/firs', {
        method: 'POST',
        body: JSON.stringify({
          crime_category: crimeCategory,
          crime_description: crimeDescription,
          incident_date: incidentDate,
          incident_location: incidentLocation,
          victim_name: victimName,
          victim_phone: victimPhone,
          suspect_details: suspectDetails,
          investigation_officer: investigationOfficer,
          priority,
          status,
        }),
      });
      setCreatedResult({
        fir: res.fir,
        extracted_count: res.extracted_count,
        newMatchesCount: res.cross_case_matches.newMatchesCount,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register FIR.');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdResult) {
    return (
      <div className="max-w-2xl mx-auto p-6 rounded-xl bg-[#0B1220] border border-emerald-500/30 space-y-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              {createdResult.fir.fir_number} Registered Successfully
            </h2>
            <p className="text-sm text-slate-300 mt-1">
              Hybrid entity extraction detected{' '}
              <span className="font-mono text-emerald-400">{createdResult.extracted_count}</span>{' '}
              forensic entities and generated{' '}
              <span className="font-mono text-cyan-400">{createdResult.newMatchesCount}</span>{' '}
              cross-case link alerts.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('fir-detail', createdResult.fir.id)}
            className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
          >
            Open FIR Dossier & Upload Evidence
          </button>
          <button
            type="button"
            onClick={() => onNavigate('firs')}
            className="px-4 py-2 rounded-lg bg-slate-800 text-slate-200 text-xs font-medium hover:bg-slate-700"
          >
            Back to FIR Registry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('firs')}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to FIR Registry</span>
          </button>
          <h2 className="font-display text-xl font-semibold text-white">
            Register New Cybercrime FIR
          </h2>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-400">Assigned FIR Number</p>
          <p className="font-mono text-base font-semibold text-emerald-400">{nextFirNumber}</p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-6 rounded-xl bg-[#0B1220] border border-slate-800/80 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Crime Category *
            </label>
            <select
              value={crimeCategory}
              onChange={(e) => setCrimeCategory(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              {CRIME_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Case Priority *
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Initial Case Status *
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="OPEN">OPEN</option>
              <option value="UNDER_INVESTIGATION">UNDER INVESTIGATION</option>
              <option value="EVIDENCE_ANALYSIS">EVIDENCE ANALYSIS</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Incident Date *
            </label>
            <input
              type="date"
              required
              value={incidentDate}
              onChange={(e) => setIncidentDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Incident Location / Cyber Unit *
            </label>
            <input
              type="text"
              required
              value={incidentLocation}
              onChange={(e) => setIncidentLocation(e.target.value)}
              placeholder="e.g. Bengaluru Urban Cyber Cell, KA"
              className="w-full px-3 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Victim Name *
            </label>
            <input
              type="text"
              required
              value={victimName}
              onChange={(e) => setVictimName(e.target.value)}
              placeholder="Complainant full name"
              className="w-full px-3 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Victim Phone Number *
            </label>
            <input
              type="text"
              required
              value={victimPhone}
              onChange={(e) => setVictimPhone(e.target.value)}
              placeholder="10-digit mobile number"
              className="w-full px-3 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Investigation Officer *
            </label>
            <input
              type="text"
              required
              value={investigationOfficer}
              onChange={(e) => setInvestigationOfficer(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Crime Description & Incident Narrative *
          </label>
          <textarea
            required
            rows={4}
            value={crimeDescription}
            onChange={(e) => setCrimeDescription(e.target.value)}
            placeholder="Describe the cybercrime incident, including any UPI IDs, phone numbers, phishing URLs, IP addresses, bank accounts, or transaction references reported..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Suspect Details & Known Artifacts
          </label>
          <textarea
            rows={2}
            value={suspectDetails}
            onChange={(e) => setSuspectDetails(e.target.value)}
            placeholder="Alias, caller numbers, beneficiary account, IFSC, or IP artifacts if known..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => onNavigate('firs')}
            className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-60"
          >
            {submitting ? 'Registering & Running NER...' : 'Register FIR & Run Entity Extraction'}
          </button>
        </div>
      </form>
    </div>
  );
}

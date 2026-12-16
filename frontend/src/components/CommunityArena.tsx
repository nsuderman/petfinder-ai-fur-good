import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  Flame,
  Heart,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { fetchDuelPair, formatAge, formatMoney, submitDuelVote } from '../api';
import type {
  CommunityHubResponse,
  Currency,
  DuelPairResponse,
  DuelPet,
  DuelVoteResponse,
} from '../types';
import { SpotlightCard } from './MotionPrimitives';

interface CommunityArenaProps {
  currency: Currency;
  hub: CommunityHubResponse | null;
  onSelectPet: (petId: string, presetAmountMyr?: number | null) => void;
  onVoteRecorded: () => void;
}

function getOrCreateSessionId(): string {
  const key = 'untilhome_duel_session';
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && existing.length >= 6) return existing;
    const generated = `sess-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    window.localStorage.setItem(key, generated);
    return generated;
  } catch {
    return `sess-${Date.now().toString(36)}`;
  }
}

export function CommunityArena({
  currency,
  hub,
  onSelectPet,
  onVoteRecorded,
}: CommunityArenaProps) {
  const [pair, setPair] = useState<DuelPairResponse | null>(null);
  const [duelLoading, setDuelLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [voteResult, setVoteResult] = useState<DuelVoteResponse | null>(null);
  const [duelError, setDuelError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [streak, setStreak] = useState(0);
  const [sessionId] = useState<string>(() => getOrCreateSessionId());
  const [boardTab, setBoardTab] = useState<'donors' | 'squads' | 'feed'>('donors');

  let savedDonorName = '';
  try {
    savedDonorName = window.localStorage.getItem('untilhome_donor_name') ?? '';
  } catch {
    savedDonorName = '';
  }

  useEffect(() => {
    let active = true;
    setDuelLoading(true);
    fetchDuelPair()
      .then((res) => {
        if (active) setPair(res);
      })
      .catch((e) => {
        if (active) setDuelError(e instanceof Error ? e.message : 'Failed to load photo duel');
      })
      .finally(() => {
        if (active) setDuelLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleVote = async (winner: DuelPet, loser: DuelPet) => {
    if (!pair || submitting || voteResult) return;
    setSubmitting(true);
    setDuelError(null);
    try {
      const res = await submitDuelVote({
        winner_pet_id: winner.PetID,
        loser_pet_id: loser.PetID,
        session_id: sessionId,
        issued_at_ms: pair.issued_at_ms,
        honeypot,
      });
      setVoteResult(res);
      setStreak((s) => s + 1);
      onVoteRecorded();
    } catch (e) {
      setDuelError(e instanceof Error ? e.message : 'Could not record vote');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNextFaceOff = async () => {
    if (voteResult?.next_pair) {
      setPair(voteResult.next_pair);
      setVoteResult(null);
      setDuelError(null);
      return;
    }
    setDuelLoading(true);
    setDuelError(null);
    try {
      const next = await fetchDuelPair();
      setPair(next);
      setVoteResult(null);
    } catch (e) {
      setDuelError(e instanceof Error ? e.message : 'Failed to fetch next pair');
    } finally {
      setDuelLoading(false);
    }
  };

  const votesUsed = voteResult?.session_votes_used ?? Math.min(streak, 15);
  const votesCap = voteResult?.session_votes_cap ?? 15;
  const maxSquadMyr = Math.max(100, ...(hub?.squad_standings.map((s) => s.total_myr) ?? [100]));
  const freeMatchLabel = currency === 'USD' ? '$0.25' : 'RM 1.00';
  const freeShortLabel = currency === 'USD' ? '$0.25' : 'RM 1';

  const badgeStyle = (tier: string) => {
    if (tier === 'legend') {
      return {
        backgroundColor: 'var(--brand-soft)',
        color: 'var(--brand)',
        borderColor: 'var(--brand)',
      };
    }
    if (tier === 'guardian') {
      return {
        backgroundColor: 'var(--sage-soft)',
        color: 'var(--sage)',
        borderColor: 'var(--sage)',
      };
    }
    return {
      backgroundColor: 'var(--bg-card)',
      color: 'var(--text-muted)',
      borderColor: 'var(--border)',
    };
  };

  const renderDuelCard = (pet: DuelPet, other: DuelPet, side: 'left' | 'right') => {
    const pct = Math.min(100, Math.round((pet.raised_myr / Math.max(pet.care_budget_myr, 1)) * 100));
    const isWinner = voteResult?.winner_pet_id === pet.PetID;
    const isDimmed = Boolean(voteResult) && !isWinner;

    return (
      <button
        key={`${pet.PetID}-${side}`}
        type="button"
        disabled={submitting || Boolean(voteResult)}
        onClick={() => handleVote(pet, other)}
        className={`group relative flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 ${
          isWinner
            ? 'shadow-md ring-2'
            : isDimmed
              ? 'opacity-65'
              : 'hover:-translate-y-0.5 hover:shadow-lg'
        }`}
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: isWinner ? 'var(--sage)' : 'var(--border)',
        }}
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/10">
          <img
            src={`/api/pet-image/${pet.PetID}`}
            alt={pet.Name}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
          />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
          <div className="absolute left-3 top-3 flex items-center gap-1.5">
            <span className="rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
              {pet.Type} · {formatAge(pet.Age)}
            </span>
          </div>
          {!voteResult && (
            <div
              className="absolute right-3 top-3 rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-xs transition group-hover:scale-105"
              style={{ backgroundColor: 'var(--brand)' }}
            >
              Tap to Unlock +{freeShortLabel}
            </div>
          )}
          {isWinner && (
            <div
              className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm"
              style={{ backgroundColor: 'var(--sage)' }}
            >
              <Zap className="h-3 w-3" /> +{freeMatchLabel} Added
            </div>
          )}
          <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between text-white">
            <div className="min-w-0">
              <div className="truncate font-display text-base font-bold leading-tight">{pet.Name}</div>
              <div className="truncate text-[11px] text-white/80">
                {pet.BreedName} · {pet.StateName}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2 p-3.5">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: 'var(--text-muted)' }}>Care Runway</span>
            <span className="text-sage font-mono-num font-semibold">
              {formatMoney(isWinner && voteResult ? voteResult.pet_raised_myr : pet.raised_myr, currency)} /{' '}
              {formatMoney(pet.care_budget_myr, currency)}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${Math.max(5, pct)}%`, backgroundColor: 'var(--sage)' }}
            />
          </div>
        </div>
      </button>
    );
  };

  return (
    <section id="community-arena" className="scroll-mt-20 grid gap-5 lg:grid-cols-12">
      {/* Left 7 Cols: Interactive Vote-to-Feed Photo Face-Off */}
      <SpotlightCard className="p-5 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
              style={{ backgroundColor: 'var(--sage-soft)', color: 'var(--sage)' }}
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Free Sponsor Match · Anti-Bot Verified
            </div>
            <h2 className="mt-2 font-display text-xl font-bold sm:text-2xl">
              Vote to Feed: Which Photo Catches Your Eye?
            </h2>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Every verified human vote unlocks{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                +{freeMatchLabel}
              </strong>{' '}
              from our Corporate Sponsor Match Pool for that pet&apos;s food bowl and helps shelters
              pick stronger adoption photos—at zero cost to you.
            </p>
          </div>

          <div className="studio-subtle flex items-center gap-2 rounded-xl px-3 py-2 text-xs">
            <Flame className="text-brand h-4 w-4" />
            <div>
              <div className="font-mono-num font-bold leading-none">
                {votesUsed}/{votesCap} Votes
              </div>
              <div className="mt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {streak > 0 ? `${streak} streak` : `${hub?.duel_total_votes ?? 14} community picks`}
              </div>
            </div>
          </div>
        </div>

        {/* Honeypot trap invisible to humans */}
        <input
          type="text"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          className="sr-only"
          name="website_url"
        />

        {duelError && (
          <div
            className="mt-4 rounded-xl border px-4 py-2.5 text-xs font-medium"
            style={{
              borderColor: 'var(--brand)',
              backgroundColor: 'var(--brand-soft)',
              color: 'var(--brand)',
            }}
          >
            {duelError}
          </div>
        )}

        <div className="mt-5">
          {duelLoading || !pair ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-72 animate-pulse rounded-2xl bg-[var(--bg-subtle)]" />
              <div className="h-72 animate-pulse rounded-2xl bg-[var(--bg-subtle)]" />
            </div>
          ) : (
            <div className="relative grid gap-4 sm:grid-cols-2">
              {renderDuelCard(pair.left, pair.right, 'left')}
              {renderDuelCard(pair.right, pair.left, 'right')}
            </div>
          )}
        </div>

        <AnimatePresence>
          {voteResult && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="mt-4 rounded-2xl border p-4"
              style={{
                borderColor: 'var(--sage)',
                backgroundColor: 'var(--sage-soft)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sage flex items-center gap-2 text-xs font-bold">
                    <Sparkles className="h-4 w-4" />
                    {voteResult.sponsor_match_myr > 0
                      ? `You unlocked ${freeMatchLabel} toward ${voteResult.winner_name}'s food bowl!`
                      : `Vote recorded for ${voteResult.winner_name}! (Session free match cap reached)`}
                  </div>
                  <div className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    Our photo AI rated {voteResult.winner_name}{' '}
                    <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                      {Math.round(voteResult.winner_pawpularity)}/100
                    </strong>{' '}
                    vs{' '}
                    <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                      {Math.round(voteResult.loser_pawpularity)}/100
                    </strong>{' '}
                    —{' '}
                    <span className="text-sage font-medium">
                      {voteResult.agreed_with_ai
                        ? 'you agreed with our AI, confirming strong adoption photos for shelters.'
                        : 'you spotted a hidden gem our AI missed—your vote helps shelters pick better adoption photos.'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectPet(voteResult.winner_pet_id, 25)}
                    className="btn-brand inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-xs transition"
                  >
                    <Heart className="h-3.5 w-3.5" /> Sponsor {voteResult.winner_name} ({formatMoney(25, currency)})
                  </button>
                  <button
                    type="button"
                    onClick={handleNextFaceOff}
                    className="btn-ink inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-90"
                  >
                    Vote on Next Pair <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </SpotlightCard>

      {/* Right 5 Cols: Live Donor & Rescue Squad Leaderboard */}
      <SpotlightCard className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-5">
        <div id="leaderboard" className="scroll-mt-24">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-brand inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
                <Trophy className="h-3.5 w-3.5" /> Community Leaderboard
              </div>
              <h2 className="mt-0.5 font-display text-xl font-bold">
                Rescue Champions &amp; Squads
              </h2>
            </div>
            <span className="studio-subtle font-mono-num rounded-full px-2.5 py-1 text-[11px] font-semibold">
              {hub?.top_donors.length ?? 0} Supporters
            </span>
          </div>

          <div
            className="mt-4 grid grid-cols-3 rounded-xl border p-1 text-xs font-semibold"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}
          >
            {(
              [
                { id: 'donors', label: 'Top Donors' },
                { id: 'squads', label: 'Squads' },
                { id: 'feed', label: 'Live Feed' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setBoardTab(t.id)}
                className={`rounded-lg py-1.5 transition ${
                  boardTab === t.id ? 'bg-[var(--bg-card)] shadow-2xs' : 'opacity-65 hover:opacity-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-2">
            {boardTab === 'donors' &&
              (hub?.top_donors ?? []).slice(0, 6).map((d) => {
                const isYou =
                  savedDonorName.trim().length > 0 &&
                  savedDonorName.trim().toLowerCase() === d.donor_name.toLowerCase();
                const rankBg =
                  d.rank === 1
                    ? { backgroundColor: 'var(--brand)', color: '#FFFFFF' }
                    : d.rank <= 3
                      ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-card)' }
                      : { backgroundColor: 'var(--bg-card)', color: 'var(--text-muted)' };

                return (
                  <div
                    key={`${d.donor_name}-${d.rank}`}
                    className="flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: isYou ? 'var(--brand)' : 'var(--border)',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold"
                        style={rankBg}
                      >
                        {d.rank}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold">{d.donor_name}</span>
                          {isYou && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[9px] font-bold text-white"
                              style={{ backgroundColor: 'var(--brand)' }}
                            >
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span style={{ color: 'var(--text-muted)' }}>{d.squad}</span>
                          <span
                            className="inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.25 font-semibold"
                            style={badgeStyle(d.badge.tier)}
                          >
                            <Award className="h-2.5 w-2.5" /> {d.badge.title}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sage font-mono-num font-bold">
                        {formatMoney(d.total_myr, currency)}
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {d.pets_helped} pet{d.pets_helped > 1 ? 's' : ''}
                      </div>
                    </div>
                  </div>
                );
              })}

            {boardTab === 'squads' &&
              (hub?.squad_standings ?? []).map((sq) => {
                const barPct = Math.max(8, Math.round((sq.total_myr / maxSquadMyr) * 100));
                return (
                  <div key={sq.squad} className="studio-subtle rounded-xl px-3.5 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-brand font-mono-num text-[11px] font-bold">
                          #{sq.rank}
                        </span>
                        <div>
                          <div className="font-semibold">{sq.squad}</div>
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {sq.region} · {sq.donor_count} supporter{sq.donor_count === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>
                      <strong className="text-sage font-mono-num">
                        {formatMoney(sq.total_myr, currency)}
                      </strong>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${barPct}%`, backgroundColor: 'var(--brand)' }}
                      />
                    </div>
                  </div>
                );
              })}

            {boardTab === 'feed' &&
              (hub?.recent_activity ?? []).slice(0, 6).map((ev) => (
                <div
                  key={ev.id}
                  className="studio-subtle flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                      style={
                        ev.kind === 'duel_match'
                          ? { backgroundColor: 'var(--sage-soft)', color: 'var(--sage)' }
                          : { backgroundColor: 'var(--brand-soft)', color: 'var(--brand)' }
                      }
                    >
                      {ev.kind === 'duel_match' ? (
                        <Zap className="h-3.5 w-3.5" />
                      ) : (
                        <Users className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate">
                        <span className="font-semibold">{ev.actor}</span>{' '}
                        <span style={{ color: 'var(--text-muted)' }}>
                          {ev.kind === 'duel_match' ? 'unlocked match for' : 'backed'}
                        </span>{' '}
                        <strong className="text-brand">{ev.pet_name}</strong>
                      </div>
                      <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {ev.detail} · {ev.squad}
                      </div>
                    </div>
                  </div>
                  <span className="text-sage font-mono-num shrink-0 font-bold">
                    +{formatMoney(ev.amount_myr, currency)}
                  </span>
                </div>
              ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const topPet = hub?.almost_funded?.[0];
            if (topPet) onSelectPet(topPet.PetID, Math.min(50, Math.max(10, Math.round(topPet.remaining_myr))));
          }}
          className="btn-ink mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition hover:opacity-90"
        >
          <Trophy className="text-brand h-3.5 w-3.5" />
          Claim Your Spot on the Leaderboard
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </SpotlightCard>
    </section>
  );
}

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type Post, type WorkoutType } from './api.ts';
import { Feed } from './components/Feed.tsx';
import { Leaderboard } from './components/Leaderboard.tsx';
import { PostForm } from './components/PostForm.tsx';
import { Settings } from './components/Settings.tsx';
import { SwipeTabs } from './components/SwipeTabs.tsx';
import { Timer } from './components/Timer.tsx';
import { blankDraft, clearDraft, loadDraft, saveDraft, type WorkoutDraft } from './lib/draft.ts';
import type { Draft } from './lib/exercises.ts';
import { KEYS, load, save } from './lib/storage.ts';
import { applyLook, initialLook, type LookId } from './looks.ts';

type Tab = 'feed' | 'rankings' | 'settings';
type Person = { key: string; name: string };
type Gate = 'checking' | 'locked' | 'open';

const todayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export function App() {
  const [gate, setGate] = useState<Gate>('checking');
  const [tab, setTab] = useState<Tab>('feed');
  const [person, setPerson] = useState<Person | null>(null);
  // The workout being logged and not yet posted. It outlives the form and the page.
  const [draft, setDraft] = useState<WorkoutDraft | null>(loadDraft);
  const [formOpen, setFormOpen] = useState(() => draft?.open ?? false);
  const [editing, setEditing] = useState<{ post: Post; onSaved: (post: Post) => void } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [look, setLook] = useState<LookId>(initialLook);
  // Who this device posts as: the name last typed here.
  const [name, setName] = useState(() => load<string>(KEYS.name, ''));

  // A device that has no name yet (just linked, say) takes the one its person posts under.
  const adoptName = useCallback(async () => {
    if (load<string>(KEYS.name, '')) return;
    const me = await api.me().catch(() => null);
    if (!me?.name) return;
    save(KEYS.name, me.name);
    setName(me.name);
  }, []);

  // Old posts are claimed before the feed loads, so it comes back knowing they're yours.
  const enter = useCallback(async () => {
    await api.claimOldPosts().catch(() => {}); // tried again on the next load
    setGate('open');
    void adoptName();
  }, [adoptName]);

  useEffect(() => {
    api
      .config()
      .then(async ({ requiresCode }) => {
        if (!requiresCode) return enter();
        try {
          await api.checkCode();
        } catch {
          return setGate('locked');
        }
        await enter();
      })
      .catch(() => setGate('open')); // let the feed show the connection error
  }, [enter]);

  const closeEdit = useCallback(() => setEditing(null), []);

  if (gate === 'checking') return null;
  if (gate === 'locked') return <TeamCodeGate onUnlock={enter} />;

  const openForm = () => {
    setDraft((d) => d ?? blankDraft());
    setFormOpen(true);
  };

  // The timed workout goes into the form, on top of anything already waiting there.
  const finishTimer = (type: WorkoutType, minutes: number, exercises: Draft[]) => {
    const d = draft ?? blankDraft();
    const next = {
      ...d,
      type,
      minutes: String(Math.min(minutes, 600)),
      exercises: [...d.exercises, ...exercises],
      open: true,
    };
    saveDraft(next);
    setDraft(next);
    setFormOpen(true);
  };

  const showPerson = (p: Person | null) => {
    setPerson(p);
    setTab('feed');
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-32">
      <header className="masthead mb-4">
        <div className="masthead-brand">
          <span className="brand-mark" aria-hidden />
          <h1 className="masthead-title">CUVC</h1>
        </div>
        {name ? (
          <div className="masthead-meta">
            <span className="masthead-date">{todayLong.format(new Date())}</span>
            <span className="masthead-date masthead-hello">Hello, {name}</span>
          </div>
        ) : (
          <span className="masthead-date">{todayLong.format(new Date())}</span>
        )}
      </header>

      <div className="mb-4">
        <Timer
          pending={formOpen ? null : draft}
          onContinue={openForm}
          onDiscard={() => {
            clearDraft();
            setDraft(null);
          }}
          onFinish={finishTimer}
        />
      </div>

      <SwipeTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'feed', label: 'Feed' },
          { value: 'rankings', label: 'Rankings' },
          { value: 'settings', label: 'Settings' },
        ]}
      >
        {tab === 'feed' && (
          <Feed
            refreshKey={refreshKey}
            person={person}
            onPerson={showPerson}
            onEdit={(post, onSaved) => setEditing({ post, onSaved })}
          />
        )}
        {tab === 'rankings' && <Leaderboard refreshKey={refreshKey} onPerson={showPerson} />}
        {tab === 'settings' && (
          <Settings
            look={look}
            onLook={(id) => {
              applyLook(id);
              setLook(id);
            }}
            onLinked={adoptName}
          />
        )}
      </SwipeTabs>

      <div className="dock px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={openForm} className="btn btn-primary btn-lg mx-auto flex w-full max-w-xl">
          Log workout
        </button>
      </div>

      {formOpen && (
        <PostForm
          draft={draft ?? undefined}
          onClose={(kept) => {
            setDraft(kept);
            setFormOpen(false);
          }}
          onPosted={() => {
            setName(load<string>(KEYS.name, ''));
            setDraft(null);
            setFormOpen(false);
            setPerson(null);
            setTab('feed');
            setRefreshKey((k) => k + 1);
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {/* Out here, not in the feed, so swiping on the form doesn't switch tabs. */}
      {editing && (
        <PostForm
          edit={editing.post}
          onClose={closeEdit}
          onPosted={(post) => {
            editing.onSaved(post);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function TeamCodeGate({ onUnlock }: { onUnlock: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const previous = load<string>(KEYS.teamCode, '');
    save(KEYS.teamCode, code.trim());
    try {
      await api.checkCode();
      onUnlock();
    } catch (err) {
      save(KEYS.teamCode, previous || null);
      setError(err instanceof ApiError && err.status === 401 ? 'That code is not right.' : (err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4">
      <form onSubmit={submit} className="space-y-4">
        <header className="masthead">
          <div className="masthead-brand">
            <span className="brand-mark" aria-hidden />
            <h1 className="masthead-title">CUVC</h1>
          </div>
        </header>
        <label className="block">
          <span className="field-label">Team code</span>
          <input
            className="field"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            autoCapitalize="none"
            autoCorrect="off"
          />
        </label>
        {error && <p className="error text-sm">{error}</p>}
        <button type="submit" className="btn btn-primary w-full" disabled={busy || !code.trim()}>
          {busy ? 'Checking…' : 'Join'}
        </button>
      </form>
    </div>
  );
}

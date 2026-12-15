import { Fragment, useCallback, useEffect, useState, type CSSProperties } from 'react';
import { api, type Exercise, type Post } from '../api.ts';
import { dayParts, formatDay, formatMinutes, formatPace } from '../lib/dates.ts';
import { figureRows } from '../lib/exercises.ts';
import { initials, State, TYPE_LABEL } from './ui.tsx';

function timeAgo(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// The one number a post leads with, in looks that show a big figure:
// distance for runs that have one, minutes for everything else.
function heroFigure(post: Post): { value: string; unit: string; stat: 'time' | 'distance' } {
  if (post.type === 'run' && post.distanceKm) return { value: String(post.distanceKm), unit: 'km', stat: 'distance' };
  return { value: String(post.durationMin), unit: 'min', stat: 'time' };
}

function PostCard({
  post,
  sameDay,
  onEdit,
  onDeleted,
  onPerson,
}: {
  post: Post;
  sameDay: boolean;
  onEdit: () => void;
  onDeleted: () => void;
  onPerson: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const mine = api.isMine(post.id);
  const day = dayParts(post.date);
  const hero = heroFigure(post);

  const remove = async () => {
    if (!confirm('Delete this workout?')) return;
    setDeleting(true);
    try {
      await api.deletePost(post.id);
      onDeleted();
    } catch (e) {
      alert((e as Error).message);
      setDeleting(false);
    }
  };

  // .post-day and .post-hero are hidden unless a look uses them.
  return (
    <article className={sameDay ? 'post post-same-day' : 'post'}>
      <div className="post-day" aria-hidden>
        <span className="post-day-w">{day.weekday}</span>
        <span className="post-day-n">{day.day}</span>
      </div>

      <div className="post-body">
        <header className="post-head">
          <span className="avatar" aria-hidden>
            {initials(post.name)}
          </span>
          <div className="post-who">
            <button type="button" onClick={onPerson} className="post-name">
              {post.name}
            </button>
            <div className="post-meta">
              <span className="post-when">{formatDay(post.date)}</span>
              <span className="sep"> · </span>
              <span className="post-ago">posted {timeAgo(post.createdAt)}</span>
            </div>
          </div>
          <span className="tag">{TYPE_LABEL[post.type]}</span>
        </header>

        <div className="post-hero">
          <span className="post-hero-n">{hero.value}</span>
          <span className="post-hero-u">{hero.unit}</span>
        </div>

        <dl className="post-stats">
          <Stat label="Time" value={formatMinutes(post.durationMin)} hero={hero.stat === 'time'} />
          {post.distanceKm != null && (
            <Stat label="Distance" value={String(post.distanceKm)} unit="km" hero={hero.stat === 'distance'} />
          )}
          {post.distanceKm != null && post.distanceKm > 0 && (
            <Stat label="Pace" value={formatPace(post.durationMin, post.distanceKm)} unit="/km" />
          )}
        </dl>

        {post.exercises.length > 0 && (
          <ul className="post-exercises">
            {post.exercises.map((e, i) => (
              <ExerciseItem key={i} exercise={e} />
            ))}
          </ul>
        )}

        {post.note && <p className="post-note">{post.note}</p>}

        {post.photoUrl && (
          <a href={post.photoUrl} target="_blank" rel="noreferrer" className="post-photo">
            <img src={post.photoUrl} alt={`${post.name}'s workout`} loading="lazy" className="photo" />
          </a>
        )}

        {mine && (
          <div className="post-actions">
            <button type="button" className="btn btn-ghost text-xs" onClick={onEdit} disabled={deleting}>
              Edit
            </button>
            <button type="button" className="btn btn-ghost text-xs" onClick={remove} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/**
 * name ······ 3 × 5 · 80 kg, with a row for each line of the exercise. The cells
 * sit in the columns of the whole list, so sets, reps and amounts line up.
 */
function ExerciseItem({ exercise }: { exercise: Exercise }) {
  const rows = figureRows(exercise);
  const name = <span className="post-ex-name">{exercise.name}</span>;
  if (!rows.length) return <li className="post-ex post-ex-bare">{name}</li>;
  return (
    <li className="post-ex">
      {/* Beside all of its rows, so a name that wraps doesn't push them apart. */}
      <span className="post-ex-label" style={{ '--rows': rows.length } as CSSProperties}>
        {name}
        <span className="post-ex-lead" aria-hidden />
      </span>
      {rows.map((r, i) => (
        <Fragment key={i}>
          {r.count ? (
            <span className="post-ex-count num">{r.count}</span>
          ) : (
            <>
              <span className="post-ex-sets num">{r.sets && `${r.sets} ×`}</span>
              <span className="post-ex-reps num">{r.reps}</span>
            </>
          )}
          <span className="post-ex-dot">{(r.reps || r.count) && r.amount ? '·' : ''}</span>
          <span className="post-ex-amount num">{r.amount}</span>
          <span className="post-ex-unit num">{r.unit}</span>
        </Fragment>
      ))}
    </li>
  );
}

function Stat({ label, value, unit, hero = false }: { label: string; value: string; unit?: string; hero?: boolean }) {
  return (
    <div className="stat" data-hero={hero || undefined}>
      <dt className="label">{label}</dt>
      <dd className="stat-value">
        {value}
        {unit && <span className="stat-unit"> {unit}</span>}
      </dd>
    </div>
  );
}

export function Feed({
  refreshKey,
  person,
  onPerson,
  onEdit,
}: {
  refreshKey: number;
  person: { key: string; name: string } | null;
  onPerson: (p: { key: string; name: string } | null) => void;
  /** Opens the edit form; `onSaved` puts the changed post back in place. */
  onEdit: (post: Post, onSaved: (post: Post) => void) => void;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [failedPage, setFailedPage] = useState<string | null>(null);

  const loadPage = useCallback(
    async (before: string | null) => {
      setLoading(true);
      setError('');
      try {
        const r = await api.posts({ before, name: person?.key });
        setPosts((prev) => (before ? [...prev, ...r.posts] : r.posts));
        setNext(r.nextBefore);
      } catch (e) {
        setError((e as Error).message);
        setFailedPage(before);
      } finally {
        setLoading(false);
      }
    },
    [person?.key],
  );

  useEffect(() => {
    loadPage(null);
  }, [loadPage, refreshKey]);

  return (
    <section aria-label="Workout feed" className="feed">
      {person && (
        <div className="notice mt-3 flex items-center justify-between px-3 py-2 text-sm">
          <span>
            Workouts by <strong>{person.name}</strong>
          </span>
          <button type="button" className="font-semibold underline underline-offset-2" onClick={() => onPerson(null)}>
            Show everyone
          </button>
        </div>
      )}

      {posts.map((p, i) => (
        <PostCard
          key={p.id}
          post={p}
          sameDay={i > 0 && posts[i - 1]!.date === p.date}
          onEdit={() => onEdit(p, (saved) => setPosts((all) => all.map((x) => (x.id === saved.id ? saved : x))))}
          onDeleted={() => setPosts((all) => all.filter((x) => x.id !== p.id))}
          onPerson={() => onPerson({ key: p.nameKey, name: p.name })}
        />
      ))}

      {error && (
        <State
          kind="error"
          title={posts.length ? "Couldn't load older workouts." : "Couldn't load the feed."}
          onRetry={() => loadPage(failedPage)}
        >
          {error}
        </State>
      )}

      {!loading && !error && posts.length === 0 && (
        <State kind="empty" title={person ? `${person.name} hasn't posted anything yet.` : 'No workouts yet.'} />
      )}

      {loading && <State kind="loading" title={posts.length ? 'Loading older workouts…' : 'Loading workouts…'} />}

      {!loading && !error && next && (
        <button type="button" className="btn btn-outline load-more" onClick={() => loadPage(next)}>
          Load more
        </button>
      )}
    </section>
  );
}

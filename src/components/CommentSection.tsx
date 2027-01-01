import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquare, ThumbsUp, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { ErrorState } from '@/components/States';

interface CommentItem {
  id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  like_count: number;
  created_at: string;
  author: {
    display_name: string;
    avatar_url: string | null;
  };
  replies: CommentItem[];
}

export function CommentSection({
  videoId,
  initialCount,
}: {
  videoId: string;
  initialCount: number;
}) {
  const { profile, getIdToken } = useAuth();
  const [sort, setSort] = useState<'newest' | 'top'>('newest');
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [posting, setPosting] = useState(false);

  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');

  const loadComments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/comments?sort=${sort}`);
      if (!res.ok) throw new Error('Failed to load comments');
      const data = (await res.json()) as { comments: CommentItem[] };
      setComments(data.comments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load comments');
    } finally {
      setLoading(false);
    }
  }, [videoId, sort]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const submitComment = async (text: string, parentId: string | null) => {
    if (!text.trim() || !profile) return;
    setPosting(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(`/api/videos/${videoId}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ body: text.trim(), parent_id: parentId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to post comment');
      }
      setBody('');
      setReplyBody('');
      setReplyingTo(null);
      await loadComments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment');
    } finally {
      setPosting(false);
    }
  };

  const toggleLike = async (commentId: string) => {
    if (!profile) return;
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/comments/${commentId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      await loadComments();
    }
  };

  const deleteComment = async (commentId: string) => {
    if (!profile) return;
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/comments/${commentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      await loadComments();
    }
  };

  return (
    <section aria-label="Comments" className="space-y-4 pt-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          {initialCount} Comments
        </h2>

        <div className="flex gap-1 text-xs">
          {(['newest', 'top'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSort(s)}
              className={`rounded-lg px-3 py-1 font-medium capitalize ${
                sort === s
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                  : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {profile ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitComment(body, null);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            placeholder="Add a comment..."
            aria-label="Add a comment"
            className="flex-1 rounded-xl border border-zinc-300 bg-transparent px-3.5 py-2 text-sm dark:border-zinc-700"
          />
          <button
            type="submit"
            disabled={posting || !body.trim()}
            className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            Comment
          </button>
        </form>
      ) : (
        <p className="text-xs text-zinc-500">Sign in to post a comment or reply.</p>
      )}

      {error ? <ErrorState message={error} onRetry={() => void loadComments()} /> : null}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-14 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-14 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        </div>
      ) : comments.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">No comments yet. Be the first!</p>
      ) : (
        <ul className="space-y-4">
          {comments.map((c) => (
            <li key={c.id} className="space-y-2 rounded-xl border border-zinc-200 p-3.5 dark:border-zinc-800">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {c.author.display_name}
                </span>
                <span>{new Date(c.created_at).toLocaleDateString()}</span>
              </div>
              <p className="text-sm whitespace-pre-line">{c.body}</p>
              <div className="flex items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                <button
                  type="button"
                  onClick={() => void toggleLike(c.id)}
                  className="inline-flex items-center gap-1 hover:text-brand-600"
                >
                  <ThumbsUp className="h-3.5 w-3.5" /> {c.like_count}
                </button>
                {profile ? (
                  <button
                    type="button"
                    onClick={() => setReplyingTo(replyingTo === c.id ? null : c.id)}
                    className="hover:text-zinc-900 dark:hover:text-white"
                  >
                    Reply
                  </button>
                ) : null}
                {profile?.id === c.user_id ? (
                  <button
                    type="button"
                    onClick={() => void deleteComment(c.id)}
                    className="inline-flex items-center gap-1 text-red-600 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                ) : null}
              </div>

              {replyingTo === c.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitComment(replyBody, c.id);
                  }}
                  className="mt-2 flex gap-2 pl-4"
                >
                  <input
                    type="text"
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a reply..."
                    className="flex-1 rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-xs dark:border-zinc-700"
                  />
                  <button
                    type="submit"
                    disabled={posting || !replyBody.trim()}
                    className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Reply
                  </button>
                </form>
              ) : null}

              {c.replies.length > 0 ? (
                <ul className="mt-2 space-y-2 border-l-2 border-zinc-200 pl-4 dark:border-zinc-800">
                  {c.replies.map((r) => (
                    <li key={r.id} className="space-y-1 text-xs">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {r.author.display_name}
                      </span>
                      <p className="text-sm text-zinc-700 dark:text-zinc-300">{r.body}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

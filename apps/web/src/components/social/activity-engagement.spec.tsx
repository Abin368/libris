import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ActivityCard } from '@/components/social/activity-card';
import { FriendFeed } from '@/components/social/friend-feed';
import { ApiError } from '@/lib/api-client';
import type { ActivityComment, ActivityItem } from '@/lib/social';

const apiMock = vi.hoisted(() => ({
  listFriendFeed: vi.fn(),
  likeActivity: vi.fn(),
  unlikeActivity: vi.fn(),
  listActivityComments: vi.fn(),
  addActivityComment: vi.fn(),
  editActivityComment: vi.fn(),
  deleteActivityComment: vi.fn(),
}));

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  api: apiMock,
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: 'token' }),
}));

const item: ActivityItem = {
  id: 'a1',
  activityType: 'READING_PROGRESS_UPDATED',
  occurredAt: '2026-12-01T00:00:00.000Z',
  actor: { id: 'u2', displayName: 'Ada Reader', avatarUrl: null, librisId: 'LB-7K3M9QX2' },
  book: { id: 'b1', title: 'Dune', authors: ['Frank Herbert'], coverImageUrl: null },
  metadata: { currentPage: 120, totalPagesSnapshot: 400 },
  reviewId: null,
  libraryEntryId: 'e1',
  engagement: { likeCount: 0, commentCount: 2, likedByViewer: false, canInteract: true },
};

const ownComment: ActivityComment = {
  id: 'c1',
  activityId: 'a1',
  author: { id: 'u1', displayName: 'Me Myself', avatarUrl: null },
  body: 'Loving this one',
  createdAt: '2026-12-01T01:00:00.000Z',
  editedAt: null,
  canEdit: true,
  canDelete: true,
};

const otherComment: ActivityComment = {
  ...ownComment,
  id: 'c2',
  author: { id: 'u3', displayName: 'Other Person', avatarUrl: null },
  body: 'Same here',
  canEdit: false,
  canDelete: false,
};

function renderWithClient(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

beforeEach(() => {
  Object.values(apiMock).forEach((fn) => fn.mockReset());
});

afterEach(() => {
  cleanup();
});

describe('ActivityCard engagement', () => {
  it('shows Libris ID, a progress bar and a detail link', () => {
    renderWithClient(<ActivityCard item={item} />);

    expect(screen.getByText('LB-7K3M9QX2')).toBeTruthy();
    expect(
      screen.getByRole('progressbar', { name: 'Reading progress' }).getAttribute(
        'aria-valuenow',
      ),
    ).toBe('30');
    expect(
      screen.getByRole('link', { name: /2026|Dec/ }).getAttribute('href'),
    ).toBe('/activity/a1');
  });

  it('hides like and comment controls when engagement is unavailable', () => {
    renderWithClient(<ActivityCard item={{ ...item, engagement: null }} />);

    expect(screen.queryByRole('button', { name: /like activity/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /comments?/i })).toBeNull();
  });

  it('sends a like request for an unliked activity', async () => {
    const user = userEvent.setup();
    apiMock.likeActivity.mockResolvedValue({ activityId: 'a1', liked: true, likeCount: 1 });
    renderWithClient(<ActivityCard item={item} />);

    const like = screen.getByRole('button', { name: 'Like activity' });
    expect(like.getAttribute('aria-pressed')).toBe('false');
    await user.click(like);

    expect(apiMock.likeActivity).toHaveBeenCalledWith('a1');
    expect(apiMock.unlikeActivity).not.toHaveBeenCalled();
  });

  it('shows read-only counts to viewers who cannot interact', async () => {
    const user = userEvent.setup();
    apiMock.listActivityComments.mockResolvedValue({
      items: [otherComment],
      total: 1,
      nextCursor: null,
    });
    renderWithClient(
      <ActivityCard
        item={{ ...item, engagement: { ...item.engagement!, canInteract: false } }}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Like activity' })).toBeNull();
    expect(screen.getByText('0 likes')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '2 comments' }));
    await screen.findByText('Same here');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('loads comments and only offers edit/delete on permitted comments', async () => {
    const user = userEvent.setup();
    apiMock.listActivityComments.mockResolvedValue({
      items: [ownComment, otherComment],
      total: 2,
      nextCursor: null,
    });
    apiMock.deleteActivityComment.mockResolvedValue(null);
    renderWithClient(<ActivityCard item={item} />);

    const toggle = screen.getByRole('button', { name: '2 comments' });
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await screen.findByText('Loving this one');

    expect(screen.getByRole('button', { name: 'Edit comment by Me Myself' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit comment by Other Person' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete comment by Other Person' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Delete comment by Me Myself' }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(apiMock.deleteActivityComment).toHaveBeenCalledWith('a1', 'c1');
    await waitFor(() => expect(screen.queryByText('Loving this one')).toBeNull());
    expect(screen.getByText('Same here')).toBeTruthy();
  });

  it('posts a trimmed comment and surfaces server errors', async () => {
    const user = userEvent.setup();
    apiMock.listActivityComments.mockResolvedValue({ items: [], total: 0, nextCursor: null });
    apiMock.addActivityComment
      .mockRejectedValueOnce(new ApiError(429, 'Too many', null))
      .mockResolvedValueOnce({ ...ownComment, id: 'c9', body: 'Hello there' });
    renderWithClient(<ActivityCard item={{ ...item, engagement: { ...item.engagement!, commentCount: 0 } }} />);

    await user.click(screen.getByRole('button', { name: '0 comments' }));
    await screen.findByText('No comments yet.');
    const box = screen.getByRole('textbox', { name: 'Write a comment' });
    const post = screen.getByRole('button', { name: 'Post' });
    expect((post as HTMLButtonElement).disabled).toBe(true);

    await user.type(box, '  Hello there  ');
    await user.click(post);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(apiMock.addActivityComment).toHaveBeenLastCalledWith('a1', 'Hello there');
    expect((box as HTMLTextAreaElement).value).toBe('  Hello there  ');

    await user.click(post);
    await screen.findByText('Hello there');
    expect((box as HTMLTextAreaElement).value).toBe('');
  });
});

describe('FriendFeed', () => {
  it('shows an empty state linking to friends', async () => {
    apiMock.listFriendFeed.mockResolvedValue({ items: [], nextCursor: null });
    renderWithClient(<FriendFeed />);

    expect(await screen.findByText(/No friend activity yet/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Find friends' }).getAttribute('href')).toBe(
      '/friends',
    );
  });

  it('shows an error state with retry', async () => {
    const user = userEvent.setup();
    apiMock.listFriendFeed
      .mockRejectedValueOnce(new ApiError(500, 'boom', null))
      .mockResolvedValueOnce({ items: [item], nextCursor: null });
    renderWithClient(<FriendFeed />);

    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Dune' })).toBeTruthy();
  });

  it('loads further pages by cursor without duplicating items', async () => {
    const user = userEvent.setup();
    apiMock.listFriendFeed
      .mockResolvedValueOnce({ items: [item], nextCursor: 'cur-1' })
      .mockResolvedValueOnce({
        items: [item, { ...item, id: 'a2', book: { ...item.book!, id: 'b2', title: 'Emma' } }],
        nextCursor: null,
      });
    renderWithClient(<FriendFeed />);

    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    await screen.findByRole('link', { name: 'Emma' });

    expect(apiMock.listFriendFeed).toHaveBeenLastCalledWith({ limit: 12, cursor: 'cur-1' });
    expect(screen.getAllByRole('link', { name: 'Dune' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });
});

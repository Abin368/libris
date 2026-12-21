import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api-client';
import {
  formatLibrisId,
  friendshipErrorMessage,
  looksLikeLibrisId,
  normaliseDiscoveryQuery,
  relationshipAfterSend,
} from '@/lib/friends';

describe('friends helpers', () => {
  it('recognises Libris IDs with or without the LB- prefix', () => {
    expect(looksLikeLibrisId('LB-7K3M9QX2')).toBe(true);
    expect(looksLikeLibrisId(' lb-7k3m9qx2 ')).toBe(true);
    expect(looksLikeLibrisId('7K3M9QX2')).toBe(true);
    expect(looksLikeLibrisId('LB-7K3M9QXU')).toBe(false);
    expect(looksLikeLibrisId('Ada')).toBe(false);
  });

  it('requires at least two characters for discovery', () => {
    expect(normaliseDiscoveryQuery(' a ')).toBeNull();
    expect(normaliseDiscoveryQuery(' ad ')).toBe('ad');
    expect(normaliseDiscoveryQuery('x'.repeat(150))).toHaveLength(100);
  });

  it('formats Libris IDs consistently', () => {
    expect(formatLibrisId('7K3M9QX2')).toBe('LB-7K3M9QX2');
    expect(formatLibrisId('LB-7K3M9QX2')).toBe('LB-7K3M9QX2');
    expect(formatLibrisId(null)).toBeNull();
  });

  it('derives the relationship after sending a request', () => {
    expect(relationshipAfterSend('created')).toBe('outgoing_pending');
    expect(relationshipAfterSend('already_pending')).toBe('outgoing_pending');
    expect(relationshipAfterSend('auto_accepted')).toBe('friends');
    expect(relationshipAfterSend('already_friends')).toBe('friends');
  });

  it('maps backend failures to neutral copy', () => {
    expect(
      friendshipErrorMessage(new ApiError(404, 'User not found', null), 'x'),
    ).toBe('This reader is no longer available.');
    expect(friendshipErrorMessage(new ApiError(409, 'gone', null), 'x')).toBe(
      'This request is no longer pending.',
    );
    expect(friendshipErrorMessage(new ApiError(429, 'slow', null), 'x')).toMatch(
      /Too many attempts/,
    );
    expect(
      friendshipErrorMessage(
        new ApiError(400, 'Cannot send a friend request to yourself', null),
        'x',
      ),
    ).toBe('Cannot send a friend request to yourself');
    expect(friendshipErrorMessage(new ApiError(500, 'boom', null), 'Fallback')).toBe(
      'Fallback',
    );
    expect(friendshipErrorMessage(new Error('network'), 'Fallback')).toBe('Fallback');
  });
});

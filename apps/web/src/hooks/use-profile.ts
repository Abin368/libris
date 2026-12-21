'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { socialKeys } from '@/hooks/use-social';
import { api, ApiError } from '@/lib/api-client';
import type { UpdateProfileInput } from '@/lib/recommendations';
import type { ProfileResponse } from '@/lib/types';
import { useAuthStore } from '@/stores/auth-store';

export const profileKeys = {
  me: () => ['profile', 'me'] as const,
};

export function useMyProfile() {
  const enabled = useAuthStore((state) => Boolean(state.accessToken));
  return useQuery<ProfileResponse, ApiError>({
    queryKey: profileKeys.me(),
    queryFn: () => api.getProfile(),
    enabled,
    staleTime: 60_000,
  });
}

export function useUpdateMyProfile() {
  const queryClient = useQueryClient();
  return useMutation<ProfileResponse, ApiError, UpdateProfileInput>({
    mutationFn: (changes) => api.updateProfile(changes),
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKeys.me(), profile);
      return queryClient.invalidateQueries({
        queryKey: socialKeys.profile(profile.id),
      });
    },
  });
}

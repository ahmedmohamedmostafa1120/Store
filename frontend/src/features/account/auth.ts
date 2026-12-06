import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api, session } from '@/lib/api';
import { qk } from '@/lib/queries';

export const useSession = () => useQuery({ queryKey: qk.session, queryFn: () => api.restoreSession(), staleTime: Infinity, retry: false });

function useAfterAuth() {
  const qc = useQueryClient();
  return async () => {
    qc.invalidateQueries({ queryKey: qk.orders });
    // Fold the guest cart (signed guest_session_id cookie) into the account and show the result.
    try {
      qc.setQueryData(qk.cart, await api.mergeCart());
    } catch {
      qc.invalidateQueries({ queryKey: qk.cart });
    }
  };
}

/**
 * Keeps the cached session in step with the API client: a refused silent refresh signs the
 * shopper out, and a login or logout in another tab is mirrored here.
 */
export function useSessionSync() {
  const qc = useQueryClient();
  useEffect(
    () =>
      session.subscribe((e) => {
        if (e.type === 'expired' || e.type === 'logout') {
          qc.setQueryData(qk.session, null);
          qc.removeQueries({ queryKey: qk.orders });
          qc.invalidateQueries({ queryKey: qk.cart });
        } else if (e.type === 'token' && !qc.getQueryData(qk.session)) {
          qc.setQueryData(qk.session, session.user());
          qc.invalidateQueries({ queryKey: qk.cart });
        }
      }),
    [qc],
  );
}

export function useLogin() {
  const qc = useQueryClient();
  const after = useAfterAuth();
  return useMutation({
    mutationFn: (v: { email: string; password: string }) => api.login(v.email, v.password),
    onSuccess: async (r) => {
      qc.setQueryData(qk.session, r.user);
      await after();
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  const after = useAfterAuth();
  return useMutation({
    mutationFn: (v: { email: string; password: string }) => api.register(v.email, v.password),
    onSuccess: async (r) => {
      qc.setQueryData(qk.session, r.user);
      await after();
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.logout(),
    onSettled: () => {
      qc.setQueryData(qk.session, null);
      qc.removeQueries({ queryKey: qk.orders });
      qc.invalidateQueries({ queryKey: qk.cart });
    },
  });
}

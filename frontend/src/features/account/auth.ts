import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { qk } from '@/lib/queries';

export const useSession = () => useQuery({ queryKey: qk.session, queryFn: () => api.restoreSession(), staleTime: Infinity, retry: false });

function useAfterAuth() {
  const qc = useQueryClient();
  return () => {
    // The backend merges a guest cart into the account on login/register.
    qc.invalidateQueries({ queryKey: qk.cart });
    qc.invalidateQueries({ queryKey: qk.orders });
  };
}

export function useLogin() {
  const qc = useQueryClient();
  const after = useAfterAuth();
  return useMutation({
    mutationFn: (v: { email: string; password: string }) => api.login(v.email, v.password),
    onSuccess: (r) => {
      qc.setQueryData(qk.session, r.user);
      after();
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  const after = useAfterAuth();
  return useMutation({
    mutationFn: (v: { email: string; password: string }) => api.register(v.email, v.password),
    onSuccess: (r) => {
      qc.setQueryData(qk.session, r.user);
      after();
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
